package model

import "testing"

func TestIsLegalKind(t *testing.T) {
	for _, kind := range []string{"legal_notice", "terms", "privacy", "sources"} {
		if !IsLegalKind(kind) {
			t.Errorf("%s: expected a legal kind", kind)
		}
	}
	for _, kind := range []string{"", "Terms", "cookies"} {
		if IsLegalKind(kind) {
			t.Errorf("%q: not a legal kind", kind)
		}
	}
}
