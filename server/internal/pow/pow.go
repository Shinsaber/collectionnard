// Package pow is a proof of work against robots, with no third party (Phase 8,
// lot 4): the server hands out a challenge — a salt, and the SHA-256 of the salt
// followed by a secret number below Max — signed with an HMAC; the browser finds
// the number by trying them all, a second or so; the server checks the
// signature, the expiry and the hash, and accepts a challenge once only. A robot
// pays the same price for each submission, and the server keeps nothing but the
// challenges already used.
package pow

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"math/big"
	"strconv"
	"sync"
	"time"
)

// Challenge is what the browser receives (GET /notices/challenge).
type Challenge struct {
	Salt      string `json:"salt"`
	Hash      string `json:"hash"`
	Max       int    `json:"max"`
	Expires   int64  `json:"expires"`
	Signature string `json:"signature"`
}

// Solution is the challenge sent back with the number found.
type Solution struct {
	Salt      string `json:"salt"`
	Hash      string `json:"hash"`
	Expires   int64  `json:"expires"`
	Signature string `json:"signature"`
	Number    int    `json:"number"`
}

// Issuer hands out and checks challenges.
type Issuer struct {
	key []byte
	max int
	ttl time.Duration
	now func() time.Time
	// started: the challenges issued before are refused, the list of those used
	// having been lost with the previous process (audit S-024).
	started time.Time

	mu   sync.Mutex
	used map[string]time.Time // salt → expiry
}

// NewIssuer returns an issuer whose challenges are signed with key, ask for a
// number below max and expire after ttl.
func NewIssuer(key []byte, max int, ttl time.Duration) *Issuer {
	return &Issuer{key: key, max: max, ttl: ttl, now: time.Now, started: time.Now().Truncate(time.Second),
		used: map[string]time.Time{}}
}

// Hash is the hex SHA-256 of the salt followed by the number in decimal.
func Hash(salt string, number int) string {
	sum := sha256.Sum256([]byte(salt + strconv.Itoa(number)))
	return hex.EncodeToString(sum[:])
}

func (i *Issuer) sign(salt, hash string, expires int64) string {
	mac := hmac.New(sha256.New, i.key)
	mac.Write([]byte(salt + "|" + hash + "|" + strconv.FormatInt(expires, 10)))
	return hex.EncodeToString(mac.Sum(nil))
}

// New returns a fresh challenge.
func (i *Issuer) New() (Challenge, error) {
	raw := make([]byte, 12)
	if _, err := rand.Read(raw); err != nil {
		return Challenge{}, err
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(i.max)))
	if err != nil {
		return Challenge{}, err
	}
	salt := hex.EncodeToString(raw)
	hash := Hash(salt, int(n.Int64()))
	expires := i.now().Add(i.ttl).Unix()
	return Challenge{Salt: salt, Hash: hash, Max: i.max, Expires: expires, Signature: i.sign(salt, hash, expires)}, nil
}

// Verify tells whether s solves a challenge of this issuer, not expired and
// not used before; a solution accepted once is refused afterwards. The list of
// the solutions used lives in memory: a challenge issued before this issuer
// started is refused, or a restart would let a solution be used again until it
// expires; the browser asks for another (audit S-024).
func (i *Issuer) Verify(s Solution) bool {
	now := i.now()
	issued := time.Unix(s.Expires, 0).Add(-i.ttl)
	if s.Expires <= now.Unix() || issued.Before(i.started) || s.Number < 0 || s.Number >= i.max {
		return false
	}
	if !hmac.Equal([]byte(i.sign(s.Salt, s.Hash, s.Expires)), []byte(s.Signature)) || Hash(s.Salt, s.Number) != s.Hash {
		return false
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	for salt, exp := range i.used {
		if !exp.After(now) {
			delete(i.used, salt)
		}
	}
	if _, seen := i.used[s.Salt]; seen {
		return false
	}
	i.used[s.Salt] = time.Unix(s.Expires, 0)
	return true
}
