package handler

import (
	"context"
	"sync"

	"github.com/google/uuid"
)

// accountGate bounds what one account runs at once: the requests to the
// external sources (audit S-033), the import of a collection (audit S-034).
// Admins included: the limit protects the instance, not the catalogue.
type accountGate struct {
	max int

	mu    sync.Mutex
	slots map[uuid.UUID]*accountSlots
}

type accountSlots struct {
	taken chan struct{}
	users int // running or waiting: the entry goes with the last one
}

func (g *accountGate) join(user uuid.UUID) *accountSlots {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.slots == nil {
		g.slots = map[uuid.UUID]*accountSlots{}
	}
	s := g.slots[user]
	if s == nil {
		s = &accountSlots{taken: make(chan struct{}, g.max)}
		g.slots[user] = s
	}
	s.users++
	return s
}

func (g *accountGate) leave(user uuid.UUID, s *accountSlots) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if s.users--; s.users == 0 {
		delete(g.slots, user)
	}
}

// wait takes a slot of the account, waiting for one until ctx ends; the function returned frees it.
func (g *accountGate) wait(ctx context.Context, user uuid.UUID) (func(), error) {
	s := g.join(user)
	select {
	case s.taken <- struct{}{}:
		return func() { <-s.taken; g.leave(user, s) }, nil
	case <-ctx.Done():
		g.leave(user, s)
		return nil, ctx.Err()
	}
}

// try takes a slot of the account if one is free; the function returned frees it.
func (g *accountGate) try(user uuid.UUID) (func(), bool) {
	s := g.join(user)
	select {
	case s.taken <- struct{}{}:
		return func() { <-s.taken; g.leave(user, s) }, true
	default:
		g.leave(user, s)
		return nil, false
	}
}
