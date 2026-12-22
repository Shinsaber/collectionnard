// Package config reads the server configuration from the environment: DATABASE_URL
// and JWT_SECRET are required, everything else has a safe default (see Load and the
// variables table of the README).
package config

import (
	"fmt"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
)

// MinJWTSecretLen is the minimum length (in bytes) accepted for JWT_SECRET.
// HS256 is only as strong as its key: 32 bytes matches the hash output size.
const MinJWTSecretLen = 32

// PublicJWTSecrets are the JWT_SECRET values written in the repository (development shell and README, Playwright
// stack): anyone can read them, so a server behind the production proxy (TRUSTED_PROXY=true) refuses to sign with
// one (audit S-029). TestPublicSecretsListTheRepository keeps the list in step with the files.
var PublicJWTSecrets = []string{
	"dev-secret-dev-secret-dev-secret-0000",
	"e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e-0",
}

// DefaultExternalUserAgent is sent to the external sources when EXTERNAL_USER_AGENT is unset.
const DefaultExternalUserAgent = "Collectionnard/1.0 (+https://github.com/Shinsaber/collectionnard)"

type Config struct {
	Port            int
	DatabaseURL     string
	JWTSecret       string
	AccessTokenTTL  time.Duration // lifetime of the JWT access token
	RefreshTokenTTL time.Duration // lifetime of a refresh token (rotated on use)
	LoginRateLimit  int           // max calls per minute and per IP on /auth/*
	TrustedProxy    bool          // trust X-Real-IP set by a reverse proxy (nginx)
	MemberInvites   bool          // members (not only admins) may create invitations (MEMBER_INVITES)
	ProposalQuota   int           // proposals a member may have waiting, +1 per accepted one (PROPOSAL_QUOTA, P4-3b)
	GraphMaxNodes   int           // max nodes returned by GET /items/{id}/graph
	UploadDir       string
	MaxUploadSize   int64 // bytes
	MaxImportSize   int64 // bytes, body of POST /import
	// Hourly upload quota of one account, admins excepted (UPLOAD_RATE_LIMIT files,
	// UPLOAD_RATE_BYTES bytes): a member must not be able to fill the volume.
	UploadRateLimit int
	UploadRateBytes int64
	// UploadStorageQuota bounds the bytes an account stores in all (UPLOAD_STORAGE_QUOTA, Phase 8 lot 5), admins
	// excepted.
	UploadStorageQuota int64
	// UploadPurgeInterval is the period of the automatic purge of the uploads
	// nothing references (UPLOAD_PURGE_INTERVAL); 0 leaves only the admin button.
	UploadPurgeInterval time.Duration
	// ExternalUserAgent identifies the server to the external sources (Wikidata, BnF):
	// their policies ask for a name and a contact (URL or e-mail).
	ExternalUserAgent string
	// CatalogLicense is the SPDX identifier of the licence of the contributions to the
	// shared catalogue (CATALOG_LICENSE, Phase 8), written in the catalogue export; ""
	// states none. The pages say it in the « Sources et licences » text, written by an admin.
	CatalogLicense string
	// LogDir, when set, receives the log of the server as one file a day (LOG_DIR, Phase 8);
	// unset, the log goes to the standard output. The retention task deletes the .log
	// files of LogDir older than LogRetention (LOG_RETENTION_DAYS, 183 by default).
	LogDir       string
	LogRetention time.Duration
}

// CatalogLicenses are the licences CATALOG_LICENSE accepts: open ones, compatible with
// the data of the external sources (CC0 for Wikidata and MusicBrainz, CC BY-SA for TVmaze).
var CatalogLicenses = []string{"CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"}

// Load reads the configuration from the environment. DATABASE_URL and
// JWT_SECRET have no default: a misconfigured deployment must fail to start
// rather than run with guessable credentials.
func Load() (*Config, error) {
	port := 8080
	if v := os.Getenv("PORT"); v != "" {
		p, err := strconv.Atoi(v)
		if err != nil {
			return nil, fmt.Errorf("invalid PORT: %w", err)
		}
		port = p
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}

	jwtSecret := os.Getenv("JWT_SECRET")
	if len(jwtSecret) < MinJWTSecretLen {
		return nil, fmt.Errorf("JWT_SECRET is required and must be at least %d characters (got %d)", MinJWTSecretLen, len(jwtSecret))
	}

	accessTTL, err := durationEnv("ACCESS_TOKEN_TTL", 15*time.Minute)
	if err != nil {
		return nil, err
	}
	refreshTTL, err := durationEnv("REFRESH_TOKEN_TTL", 30*24*time.Hour)
	if err != nil {
		return nil, err
	}

	loginRateLimit := 10
	if v := os.Getenv("LOGIN_RATE_LIMIT"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return nil, fmt.Errorf("invalid LOGIN_RATE_LIMIT: %q (positive integer expected)", v)
		}
		loginRateLimit = n
	}

	graphMaxNodes := 500
	if v := os.Getenv("GRAPH_MAX_NODES"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return nil, fmt.Errorf("invalid GRAPH_MAX_NODES: %q (positive integer expected)", v)
		}
		graphMaxNodes = n
	}

	proposalQuota := 5
	if v := os.Getenv("PROPOSAL_QUOTA"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return nil, fmt.Errorf("invalid PROPOSAL_QUOTA: %q (positive integer expected)", v)
		}
		proposalQuota = n
	}

	trustedProxy := false
	if v := os.Getenv("TRUSTED_PROXY"); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			return nil, fmt.Errorf("invalid TRUSTED_PROXY: %q (true/false expected)", v)
		}
		trustedProxy = b
	}
	if trustedProxy && slices.Contains(PublicJWTSecrets, jwtSecret) {
		return nil, fmt.Errorf("JWT_SECRET is a secret published in the repository (development shell, README, Playwright stack): set a random one, TRUSTED_PROXY=true means a deployment")
	}

	memberInvites := false
	if v := os.Getenv("MEMBER_INVITES"); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			return nil, fmt.Errorf("invalid MEMBER_INVITES: %q (true/false expected)", v)
		}
		memberInvites = b
	}

	uploadDir := os.Getenv("UPLOAD_DIR")
	if uploadDir == "" {
		uploadDir = "uploads"
	}

	maxUploadSize := int64(10 << 20) // 10 MB default
	if v := os.Getenv("MAX_UPLOAD_SIZE"); v != "" {
		s, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			return nil, fmt.Errorf("invalid MAX_UPLOAD_SIZE: %w", err)
		}
		maxUploadSize = s
	}

	maxImportSize := int64(20 << 20) // 20 MiB default
	if v := os.Getenv("MAX_IMPORT_SIZE"); v != "" {
		s, err := strconv.ParseInt(v, 10, 64)
		if err != nil || s <= 0 {
			return nil, fmt.Errorf("invalid MAX_IMPORT_SIZE: %q", v)
		}
		maxImportSize = s
	}

	uploadRateLimit := 60
	if v := os.Getenv("UPLOAD_RATE_LIMIT"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return nil, fmt.Errorf("invalid UPLOAD_RATE_LIMIT: %q (positive integer expected)", v)
		}
		uploadRateLimit = n
	}

	uploadRateBytes := int64(300 << 20) // 300 MiB per hour and per account
	if v := os.Getenv("UPLOAD_RATE_BYTES"); v != "" {
		s, err := strconv.ParseInt(v, 10, 64)
		if err != nil || s <= 0 {
			return nil, fmt.Errorf("invalid UPLOAD_RATE_BYTES: %q (positive integer expected)", v)
		}
		uploadRateBytes = s
	}

	uploadStorageQuota := int64(1 << 30) // 1 GiB per account (decision of 2026-11-21)
	if v := os.Getenv("UPLOAD_STORAGE_QUOTA"); v != "" {
		s, err := strconv.ParseInt(v, 10, 64)
		if err != nil || s <= 0 {
			return nil, fmt.Errorf("invalid UPLOAD_STORAGE_QUOTA: %q (positive integer expected)", v)
		}
		uploadStorageQuota = s
	}

	uploadPurgeInterval := 24 * time.Hour
	if v := os.Getenv("UPLOAD_PURGE_INTERVAL"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil || d < 0 {
			return nil, fmt.Errorf("invalid UPLOAD_PURGE_INTERVAL: %q (Go duration expected, e.g. 24h ; 0 disables)", v)
		}
		uploadPurgeInterval = d
	}

	externalUA := os.Getenv("EXTERNAL_USER_AGENT")
	if externalUA == "" {
		externalUA = DefaultExternalUserAgent
	}

	logRetentionDays := 183
	if v := os.Getenv("LOG_RETENTION_DAYS"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return nil, fmt.Errorf("invalid LOG_RETENTION_DAYS: %q (positive number of days expected)", v)
		}
		logRetentionDays = n
	}

	catalogLicense := os.Getenv("CATALOG_LICENSE")
	if catalogLicense != "" && !slices.Contains(CatalogLicenses, catalogLicense) {
		return nil, fmt.Errorf("invalid CATALOG_LICENSE: %q (one of %s, or empty)", catalogLicense, strings.Join(CatalogLicenses, ", "))
	}

	return &Config{
		Port:              port,
		DatabaseURL:       dbURL,
		JWTSecret:         jwtSecret,
		AccessTokenTTL:    accessTTL,
		RefreshTokenTTL:   refreshTTL,
		LoginRateLimit:    loginRateLimit,
		TrustedProxy:      trustedProxy,
		MemberInvites:     memberInvites,
		GraphMaxNodes:     graphMaxNodes,
		ProposalQuota:     proposalQuota,
		UploadDir:         uploadDir,
		MaxUploadSize:     maxUploadSize,
		MaxImportSize:     maxImportSize,
		ExternalUserAgent: externalUA,

		UploadRateLimit:     uploadRateLimit,
		UploadRateBytes:     uploadRateBytes,
		UploadStorageQuota:  uploadStorageQuota,
		UploadPurgeInterval: uploadPurgeInterval,
		CatalogLicense:      catalogLicense,
		LogDir:              os.Getenv("LOG_DIR"),
		LogRetention:        time.Duration(logRetentionDays) * 24 * time.Hour,
	}, nil
}

func durationEnv(name string, def time.Duration) (time.Duration, error) {
	v := os.Getenv(name)
	if v == "" {
		return def, nil
	}
	d, err := time.ParseDuration(v)
	if err != nil || d <= 0 {
		return 0, fmt.Errorf("invalid %s: %q (positive Go duration expected, e.g. 15m, 24h)", name, v)
	}
	return d, nil
}
