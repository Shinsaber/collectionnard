package store

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

// Audit Q-029 : une règle de conservation en échec ne retient pas les suivantes ; le
// passage rend ce qu'elles ont purgé et l'erreur nomme la règle qui a échoué.
func TestPurgeRulesGoOnAfterAFailingRule(t *testing.T) {
	rules := []retentionRule{
		{name: "first", keep: time.Hour},
		{name: "broken", keep: time.Hour},
		{name: "last", keep: 2 * time.Hour},
	}
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	var ran []string
	run := func(_ context.Context, r retentionRule, before time.Time) (int64, error) {
		ran = append(ran, r.name)
		if want := now.Add(-r.keep); !before.Equal(want) {
			t.Errorf("%s: before %v, want %v", r.name, before, want)
		}
		if r.name == "broken" {
			return 0, errors.New("relation does not exist")
		}
		return 3, nil
	}

	out, err := purgeRules(context.Background(), rules, now, run)
	if strings.Join(ran, ",") != "first,broken,last" {
		t.Errorf("rules run: %v, want all three", ran)
	}
	if out["first"] != 3 || out["last"] != 3 || len(out) != 2 {
		t.Errorf("purged: %v, want first and last", out)
	}
	if err == nil || !strings.Contains(err.Error(), "broken") || !strings.Contains(err.Error(), "relation does not exist") {
		t.Errorf("err = %v, want the failing rule named with its cause", err)
	}
}

// Un arrêt du serveur coupe le passage : les règles suivantes n'échoueraient que pour
// la même raison.
func TestPurgeRulesStopWhenTheContextEnds(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	var ran int
	run := func(_ context.Context, r retentionRule, _ time.Time) (int64, error) {
		ran++
		cancel()
		return 0, context.Canceled
	}
	rules := []retentionRule{{name: "a"}, {name: "b"}}
	if _, err := purgeRules(ctx, rules, time.Now(), run); !errors.Is(err, context.Canceled) || ran != 1 {
		t.Errorf("err = %v after %d rules, want context.Canceled after one", err, ran)
	}
}
