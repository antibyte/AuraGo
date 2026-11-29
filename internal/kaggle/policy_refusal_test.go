package kaggle

import (
	"context"
	"errors"
	"testing"
)

// A grant refusal of Execute is a *PolicyRefusal with the unchanged text, so a caller can tell it from a transient error.
func TestKaggleExecuteGrantRefusalIsPolicyRefusal(t *testing.T) {
	s := newTestService(t)
	snap := s.current()
	snap.Config.ReadOnly = true
	s.current = func() Snapshot { return snap }
	_, err := s.Execute(context.Background(), Request{Domain: "datasets", Operation: "create_dataset",
		Parameters: []byte(`{"ownerSlug":"owner","slug":"x","title":"x","licenseName":"unknown"}`)}, Access{Network: true, Write: true})
	var refusal *PolicyRefusal
	if err == nil || !errors.As(err, &refusal) || err.Error() != "Kaggle is read-only" {
		t.Fatalf("err = %v (%T)", err, err)
	}
}
