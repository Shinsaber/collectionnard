package config

import (
	"strings"
	"testing"
	"time"
)

func setBaseEnv(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://u:p@localhost:5432/db")
	t.Setenv("JWT_SECRET", strings.Repeat("x", MinJWTSecretLen))
}

func TestLoad_Defaults(t *testing.T) {
	setBaseEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.AccessTokenTTL != 15*time.Minute {
		t.Errorf("expected 15m access TTL, got %s", cfg.AccessTokenTTL)
	}
	if cfg.RefreshTokenTTL != 30*24*time.Hour {
		t.Errorf("expected 720h refresh TTL, got %s", cfg.RefreshTokenTTL)
	}
	if cfg.LoginRateLimit != 10 {
		t.Errorf("expected rate limit 10, got %d", cfg.LoginRateLimit)
	}
}

func TestLoad_MissingSecret(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://u:p@localhost:5432/db")
	t.Setenv("JWT_SECRET", "")
	if _, err := Load(); err == nil {
		t.Fatal("expected error for missing JWT_SECRET")
	}
}

func TestLoad_ShortSecret(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://u:p@localhost:5432/db")
	t.Setenv("JWT_SECRET", "too-short")
	if _, err := Load(); err == nil {
		t.Fatal("expected error for short JWT_SECRET")
	}
}

func TestLoad_MissingDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("JWT_SECRET", strings.Repeat("x", MinJWTSecretLen))
	if _, err := Load(); err == nil {
		t.Fatal("expected error for missing DATABASE_URL")
	}
}

func TestLoad_InvalidTTL(t *testing.T) {
	setBaseEnv(t)
	t.Setenv("ACCESS_TOKEN_TTL", "soon")
	if _, err := Load(); err == nil {
		t.Fatal("expected error for invalid ACCESS_TOKEN_TTL")
	}
}

func TestLoad_TrustedProxy(t *testing.T) {
	setBaseEnv(t)
	t.Setenv("TRUSTED_PROXY", "true")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !cfg.TrustedProxy {
		t.Error("expected TrustedProxy = true")
	}
	t.Setenv("TRUSTED_PROXY", "maybe")
	if _, err := Load(); err == nil {
		t.Fatal("expected error for invalid TRUSTED_PROXY")
	}
}

func TestLoad_ExternalUserAgent(t *testing.T) {
	setBaseEnv(t)
	cfg, err := Load()
	if err != nil || cfg.ExternalUserAgent != DefaultExternalUserAgent {
		t.Fatalf("default: %q, %v", cfg.ExternalUserAgent, err)
	}
	t.Setenv("EXTERNAL_USER_AGENT", "MyCollection/2.0 (me@example.org)")
	if cfg, _ = Load(); cfg.ExternalUserAgent != "MyCollection/2.0 (me@example.org)" {
		t.Errorf("override: %q", cfg.ExternalUserAgent)
	}
}

func TestLoad_UploadGuards(t *testing.T) {
	setBaseEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.UploadRateLimit != 60 || cfg.UploadRateBytes != 300<<20 || cfg.UploadPurgeInterval != 24*time.Hour ||
		cfg.UploadStorageQuota != 1<<30 {
		t.Errorf("defaults: %d files, %d bytes, purge %s, storage %d", cfg.UploadRateLimit, cfg.UploadRateBytes,
			cfg.UploadPurgeInterval, cfg.UploadStorageQuota)
	}
	t.Setenv("UPLOAD_RATE_LIMIT", "5")
	t.Setenv("UPLOAD_RATE_BYTES", "1048576")
	t.Setenv("UPLOAD_PURGE_INTERVAL", "0")
	t.Setenv("UPLOAD_STORAGE_QUOTA", "2048")
	cfg, err = Load()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.UploadRateLimit != 5 || cfg.UploadRateBytes != 1<<20 || cfg.UploadPurgeInterval != 0 || cfg.UploadStorageQuota != 2048 {
		t.Errorf("custom: %d files, %d bytes, purge %s", cfg.UploadRateLimit, cfg.UploadRateBytes, cfg.UploadPurgeInterval)
	}
	for name, bad := range map[string]string{"UPLOAD_RATE_LIMIT": "0", "UPLOAD_RATE_BYTES": "lots", "UPLOAD_PURGE_INTERVAL": "-1h",
		"UPLOAD_STORAGE_QUOTA": "-1"} {
		setBaseEnv(t)
		t.Setenv(name, bad)
		if _, err := Load(); err == nil {
			t.Errorf("%s=%q: expected an error", name, bad)
		}
		t.Setenv(name, "")
	}
}

// Phase 8, lot 1b: the licence of the catalogue, written in its export, is an instance setting.
func TestLoad_CatalogLicense(t *testing.T) {
	setBaseEnv(t)
	cfg, err := Load()
	if err != nil || cfg.CatalogLicense != "" {
		t.Fatalf("the default states none: %v %+v", err, cfg)
	}
	t.Setenv("CATALOG_LICENSE", "CC-BY-SA-4.0")
	if cfg, err = Load(); err != nil || cfg.CatalogLicense != "CC-BY-SA-4.0" {
		t.Errorf("set: %v %+v", err, cfg)
	}
	t.Setenv("CATALOG_LICENSE", "MIT")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "CATALOG_LICENSE") {
		t.Errorf("MIT is not a licence of the catalogue: %v", err)
	}
}

// Phase 8, lot 3: the log of the server goes to daily files of LOG_DIR, kept LOG_RETENTION_DAYS.
func TestLoad_Logs(t *testing.T) {
	setBaseEnv(t)
	cfg, err := Load()
	if err != nil || cfg.LogDir != "" || cfg.LogRetention != 183*24*time.Hour {
		t.Fatalf("defaults: %v %+v", err, cfg)
	}
	t.Setenv("LOG_DIR", "/var/log/colec")
	t.Setenv("LOG_RETENTION_DAYS", "30")
	if cfg, err = Load(); err != nil || cfg.LogDir != "/var/log/colec" || cfg.LogRetention != 30*24*time.Hour {
		t.Errorf("set: %v %+v", err, cfg)
	}
	for _, v := range []string{"0", "six mois"} {
		t.Setenv("LOG_RETENTION_DAYS", v)
		if _, err := Load(); err == nil || !strings.Contains(err.Error(), "LOG_RETENTION_DAYS") {
			t.Errorf("LOG_RETENTION_DAYS=%q must be refused, got %v", v, err)
		}
	}
}
