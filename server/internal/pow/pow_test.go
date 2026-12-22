package pow

import (
	"testing"
	"time"
)

// solve tries every number, as the browser does.
func solve(t *testing.T, c Challenge) Solution {
	t.Helper()
	for n := range c.Max {
		if Hash(c.Salt, n) == c.Hash {
			return Solution{Salt: c.Salt, Hash: c.Hash, Expires: c.Expires, Signature: c.Signature, Number: n}
		}
	}
	t.Fatal("no number solves the challenge")
	return Solution{}
}

func TestChallengeSolvedOnce(t *testing.T) {
	iss := NewIssuer([]byte("clé"), 1000, time.Minute)
	c, err := iss.New()
	if err != nil {
		t.Fatal(err)
	}
	if c.Max != 1000 || len(c.Salt) != 24 || c.Expires <= time.Now().Unix() {
		t.Fatalf("challenge: %+v", c)
	}
	s := solve(t, c)
	if !iss.Verify(s) {
		t.Fatal("the solution must be accepted")
	}
	if iss.Verify(s) {
		t.Error("a solution is accepted once only")
	}
}

func TestVerifyRefusesForgeries(t *testing.T) {
	iss := NewIssuer([]byte("clé"), 1000, time.Minute)
	c, _ := iss.New()
	good := solve(t, c)
	for name, s := range map[string]Solution{
		"mauvais nombre":     {Salt: good.Salt, Hash: good.Hash, Expires: good.Expires, Signature: good.Signature, Number: (good.Number + 1) % 1000},
		"nombre hors borne":  {Salt: good.Salt, Hash: good.Hash, Expires: good.Expires, Signature: good.Signature, Number: 5000},
		"empreinte inventée": {Salt: good.Salt, Hash: Hash(good.Salt, 1), Expires: good.Expires, Signature: good.Signature, Number: 1},
		"délai repoussé":     {Salt: good.Salt, Hash: good.Hash, Expires: good.Expires + 3600, Signature: good.Signature, Number: good.Number},
		"autre clé":          {Salt: good.Salt, Hash: good.Hash, Expires: good.Expires, Signature: NewIssuer([]byte("autre"), 1000, time.Minute).sign(good.Salt, good.Hash, good.Expires), Number: good.Number},
	} {
		if iss.Verify(s) {
			t.Errorf("%s: accepted", name)
		}
	}
	if !iss.Verify(good) {
		t.Error("the forgeries must not use up the real solution")
	}
}

func TestVerifyRefusesExpiredAndForgetsThem(t *testing.T) {
	iss := NewIssuer([]byte("clé"), 100, time.Minute)
	clock := time.Now()
	iss.now = func() time.Time { return clock }
	c, _ := iss.New()
	s := solve(t, c)
	if !iss.Verify(s) {
		t.Fatal("fresh solution refused")
	}
	clock = clock.Add(2 * time.Minute)
	c2, _ := iss.New()
	if !iss.Verify(solve(t, c2)) {
		t.Fatal("second challenge refused")
	}
	if _, kept := iss.used[c.Salt]; kept {
		t.Error("an expired challenge must be forgotten")
	}
	if iss.Verify(s) {
		t.Error("an expired solution must be refused")
	}
}

// Audit S-024: the list of the solutions used lives in memory. A challenge
// issued before a restart is refused by the new process, or its solution would
// be used again until it expires; a challenge of the new process is accepted.
func TestVerifyRefusesChallengesFromBeforeTheStart(t *testing.T) {
	before := NewIssuer([]byte("clé"), 100, time.Minute)
	clock := time.Now()
	before.now = func() time.Time { return clock }
	c, _ := before.New()
	s := solve(t, c)
	if !before.Verify(s) {
		t.Fatal("fresh solution refused")
	}

	// The server restarts a second later, with the same key.
	restart := clock.Add(time.Second)
	after := NewIssuer([]byte("clé"), 100, time.Minute)
	after.started = restart.Truncate(time.Second)
	after.now = func() time.Time { return restart }
	if after.Verify(s) {
		t.Error("a solution used before the restart is accepted again")
	}
	c2, _ := after.New()
	if !after.Verify(solve(t, c2)) {
		t.Error("a challenge of the new process must be accepted")
	}
}
