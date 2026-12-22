package dbmigrate

import (
	"context"
	"encoding/base64"
	"strings"
	"testing"
)

// Audit S-021 : le mot de passe du rôle du serveur part en empreinte SCRAM, calculée comme PostgreSQL la calcule.
// Vecteur produit par PostgreSQL 16 (CREATE ROLE … PASSWORD 'colec-essai-1', puis pg_authid.rolpassword).
func TestScramVerifierMatchesPostgres(t *testing.T) {
	const want = "SCRAM-SHA-256$4096:k4SDK1CXKJjl056AUH8icg==$rIkLtK/tx+W83nDByQgMftjZNwKH7LCPZXPvJLKXn+4=:G/K/BSXILqu5+W4bJ3Md/KLN3fYICzhwAvZ0CKa33DA="
	salt, err := base64.StdEncoding.DecodeString("k4SDK1CXKJjl056AUH8icg==")
	if err != nil {
		t.Fatal(err)
	}
	got, err := scramVerifier("colec-essai-1", salt)
	if err != nil || got != want {
		t.Errorf("verifier:\n got %s (%v)\nwant %s", got, err, want)
	}
	// Sans sel donné, un sel neuf à chaque fois, de 16 octets.
	a, errA := scramVerifier("colec-essai-1", nil)
	b, errB := scramVerifier("colec-essai-1", nil)
	if errA != nil || errB != nil || a == b || !strings.HasPrefix(a, "SCRAM-SHA-256$4096:") || strings.ContainsAny(a, "' ") {
		t.Errorf("random salt: %q %q (%v %v)", a, b, errA, errB)
	}
}

func TestEnableAppRoleRefusesABadPassword(t *testing.T) {
	for _, pw := range []string{"", "avec espace", "accentué", "tab\there"} {
		// Refusé avant toute connexion : l'adresse de la base n'est jamais lue.
		if err := EnableAppRole(context.Background(), "postgres://nulle-part.invalid/colec", pw); err == nil ||
			strings.Contains(err.Error(), "nulle-part") {
			t.Errorf("%q: %v, want a refusal of the password", pw, err)
		}
	}
	if err := checkAppPassword("4f0c1e9a7b2d"); err != nil {
		t.Errorf("hexadecimal password refused: %v", err)
	}
	// Une base injoignable : l'erreur de connexion remonte.
	if err := EnableAppRole(context.Background(), "postgres://127.0.0.1:1/colec?connect_timeout=1", "4f0c1e9a7b2d"); err == nil {
		t.Error("unreachable database: no error")
	}
}
