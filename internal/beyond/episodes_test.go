package beyond

import (
	"errors"
	"testing"
)

func TestOracleStopAndSaveBoundary(t *testing.T) {
	for _, step := range []string{"beforeStart", "beforeSave", "saveError", "afterSave"} {
		t.Run(step, func(t *testing.T) {
			r := NewRun("oracle", KindOracle, nil, nil, nil)
			if step == "beforeStart" {
				r.Stop()
				if r.StartEpisode() {
					t.Fatal("overrode a stop")
				}
				return
			}
			if !r.StartEpisode() {
				t.Fatal("could not start")
			}
			if step == "beforeSave" {
				r.Stop()
			}
			writes := 0
			fail := errors.New("storage unavailable")
			err := r.CompleteDay(func() (map[string]any, map[string]any, error) {
				writes++
				if step == "saveError" {
					return nil, nil, fail
				}
				return map[string]any{"turn": 16}, map[string]any{"saved": true}, nil
			})
			got := r.Poll(0)
			switch step {
			case "beforeSave":
				if err != nil || writes != 0 || got.Status != StatusStopping {
					t.Fatal("a stopped day was saved")
				}
			case "saveError":
				if !errors.Is(err, fail) || got.Snapshot != nil || got.Status == StatusFinished {
					t.Fatal("failed commit appeared successful")
				}
			case "afterSave":
				if err != nil || writes != 1 || r.Stop() || got.Status != StatusFinished || got.Snapshot["saved"] != true || len(got.Events) != 3 || got.Events[1].Type != "frame" {
					t.Fatalf("inconsistent completed poll %+v", got)
				}
			}
		})
	}
}
