package dbmigrate

import (
	"context"
	"crypto/hmac"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// AppRole is the PostgreSQL role of the server (audit S-021, migration 041): neither superuser nor owner of the
// tables, it reads and writes their rows, adds to the moderation log without deleting from it, and touches no schema.
// The migration creates it without login; EnableAppRole opens it.
const AppRole = "colec_app"

// scramIterations is the iteration count of PostgreSQL's own SCRAM-SHA-256 verifiers (scram_iterations).
const scramIterations = 4096

// EnableAppRole lets AppRole log in with password (`colec-server migrate`, POSTGRES_APP_PASSWORD). The password
// travels as its SCRAM-SHA-256 verifier, computed here: neither the statement nor a log of the database holds it. It
// stays printable ASCII, as in DATABASE_URL (PostgreSQL would normalise anything else before hashing it).
func EnableAppRole(ctx context.Context, databaseURL, password string) error {
	if err := checkAppPassword(password); err != nil {
		return err
	}
	verifier, err := scramVerifier(password, nil)
	if err != nil {
		return err
	}
	conn, err := pgx.Connect(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close(ctx) }()
	// A verifier holds only base64, digits, '$' and ':': quoted as is.
	_, err = conn.Exec(ctx, "ALTER ROLE "+AppRole+" WITH LOGIN PASSWORD '"+verifier+"'")
	return err
}

// checkAppPassword refuses an empty password, and one outside printable ASCII.
func checkAppPassword(password string) error {
	if password == "" {
		return errors.New("empty password")
	}
	for _, r := range password {
		if r < '!' || r > '~' {
			return errors.New("the password must be printable ASCII without spaces (openssl rand -hex 24)")
		}
	}
	return nil
}

// scramVerifier returns the SCRAM-SHA-256 verifier PostgreSQL keeps for password (RFC 5802 and 7677):
// SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>. A nil salt draws one of 16 random bytes.
func scramVerifier(password string, salt []byte) (string, error) {
	if salt == nil {
		salt = make([]byte, 16)
		if _, err := rand.Read(salt); err != nil {
			return "", err
		}
	}
	salted, err := pbkdf2.Key(sha256.New, password, salt, scramIterations, sha256.Size)
	if err != nil {
		return "", err
	}
	mac := func(key []byte, msg string) []byte {
		h := hmac.New(sha256.New, key)
		h.Write([]byte(msg))
		return h.Sum(nil)
	}
	stored := sha256.Sum256(mac(salted, "Client Key"))
	b64 := base64.StdEncoding.EncodeToString
	return fmt.Sprintf("SCRAM-SHA-256$%d:%s$%s:%s", scramIterations, b64(salt), b64(stored[:]),
		b64(mac(salted, "Server Key"))), nil
}
