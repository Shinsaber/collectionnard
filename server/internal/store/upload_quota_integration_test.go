//go:build integration

package store_test

import (
	"fmt"
	"sync"
	"testing"

	"github.com/shinsaber/colec/internal/model"
)

// Audit Q-030 : des envois simultanés d'un même compte ne dépassent pas ensemble son plafond cumulé. Chacun lisait
// les octets du compte d'avant les autres : tous passaient.
func TestRecordUploadKeepsTheQuotaUnderConcurrency(t *testing.T) {
	st := freshStore(t, "colec_test_upload_quota")
	u := member(t, st, "uq", model.RoleUser)
	const limit, size, senders = 1000, 300, 12

	start := make(chan struct{})
	var wg sync.WaitGroup
	var mu sync.Mutex
	var accepted []string
	for i := range senders {
		wg.Go(func() {
			<-start
			name := fmt.Sprintf("%02d.png", i)
			fits, err := st.RecordUpload(ctx, u.ID, name, size, limit)
			if err != nil {
				t.Error(err)
				return
			}
			if fits {
				mu.Lock()
				accepted = append(accepted, name)
				mu.Unlock()
			}
		})
	}
	close(start)
	wg.Wait()
	if len(accepted) != limit/size {
		t.Errorf("%d uploads accepted %v, want %d", len(accepted), accepted, limit/size)
	}
	if used, err := st.UploadUsage(ctx, u.ID); err != nil || used > limit {
		t.Errorf("usage %d (%v), beyond the limit %d", used, err, limit)
	}

	// Un nom déjà compté ne coûte rien de plus, même au plafond ; un nouveau est refusé et rien n'est compté.
	if len(accepted) > 0 {
		if fits, err := st.RecordUpload(ctx, u.ID, accepted[0], size, limit); err != nil || !fits {
			t.Errorf("a name already recorded: %v %v", fits, err)
		}
	}
	if fits, err := st.RecordUpload(ctx, u.ID, "late.png", size, limit); err != nil || fits {
		t.Errorf("beyond the limit: %v %v", fits, err)
	}
	if used, _ := st.UploadUsage(ctx, u.ID); used != int64(len(accepted))*size {
		t.Errorf("usage %d, want %d", used, int64(len(accepted))*size)
	}
}
