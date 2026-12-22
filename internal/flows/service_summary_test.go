package flows

import (
	"context"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestScheduleBriefKeepsOnlyKnownValues(t *testing.T) {
	cases := []struct {
		name   string
		params map[string]any
		want   *ScheduleBrief
	}{
		{"defaults", map[string]any{}, &ScheduleBrief{Mode: "daily", Time: "07:00"}},
		{"weekdays", map[string]any{"mode": "weekdays", "time": "6:30"}, &ScheduleBrief{Mode: "weekdays", Time: "6:30"}},
		{"weekly in week order", map[string]any{"mode": "weekly", "time": "08:00", "weekdays": []any{"fri", "mon", "nope"}},
			&ScheduleBrief{Mode: "weekly", Time: "08:00", Weekdays: []string{"mon", "fri"}}},
		{"monthly", map[string]any{"mode": "monthly", "time": "09:00", "day": float64(3)}, &ScheduleBrief{Mode: "monthly", Time: "09:00", Day: 3}},
		{"interval", map[string]any{"mode": "interval_minutes", "minutes": float64(10), "time": "07:00"}, &ScheduleBrief{Mode: "interval_minutes", Minutes: 10}},
		{"cron leaves the expression out", map[string]any{"mode": "cron", "cron": "0 7 * * *"}, &ScheduleBrief{Mode: "cron"}},
		{"free text never leaves", map[string]any{"mode": "daily", "time": "{{secret.token}}"}, &ScheduleBrief{Mode: "daily"}},
		{"unknown mode", map[string]any{"mode": "sk-live-123"}, nil},
	}
	for _, c := range cases {
		if got := scheduleBrief(c.params); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s: scheduleBrief = %+v, want %+v", c.name, got, c.want)
		}
	}
}

// The card of a failed flow names the step that failed: the draft's label, else the stored
// key when the step is gone from the draft.
func TestServiceListFlowsNamesTheFailedStepAndSchedule(t *testing.T) {
	fx := newSvcFixture(t)
	ctx := context.Background()
	rec, err := fx.s.CreateFlow(ctx, CreateRequest{Name: "Briefing"})
	if err != nil {
		t.Fatal(err)
	}
	doc := simpleFlow("Briefing")
	doc.ID = rec.ID
	doc.Nodes[1].Label = strings.Repeat("ä", 100)
	doc.Nodes = append(doc.Nodes, Node{ID: testNodeID(40), Key: "when", Type: TypeTriggerSchedule, TypeVersion: 1,
		Label: "Zeitplan", Params: map[string]any{"mode": "weekdays", "time": "07:00"}})
	if _, err := fx.s.Store().SaveDraft(ctx, rec.ID, doc, rec.DraftRevision, fx.clock.Now()); err != nil {
		t.Fatal(err)
	}
	fail := func(runID, nodeID, key string, at time.Time) {
		t.Helper()
		run := RunRecord{ID: runID, FlowID: rec.ID, Mode: ModeLive, Status: RunRunning, StartedAt: at}
		if err := fx.s.Store().CreateRun(ctx, run, nil); err != nil {
			t.Fatal(err)
		}
		if err := fx.s.Store().SaveStep(ctx, runID, 1, StepRecord{NodeID: nodeID, NodeKey: key, Attempt: 1, Status: StepError, StartedAt: at}); err != nil {
			t.Fatal(err)
		}
		if err := fx.s.Store().FinishRun(ctx, runID, RunResult{Status: RunError, FinishedAt: at}); err != nil {
			t.Fatal(err)
		}
	}
	name := func() (string, *ScheduleBrief) {
		t.Helper()
		list, err := fx.s.ListFlows(ctx)
		if err != nil || len(list) != 1 {
			t.Fatalf("ListFlows = %d, %v", len(list), err)
		}
		return list[0].LastRunFailedStep, list[0].Schedule
	}
	if step, _ := name(); step != "" {
		t.Fatalf("a flow without a run names no step, got %q", step)
	}
	fail("run_one", doc.Nodes[1].ID, doc.Nodes[1].Key, fx.clock.Now())
	step, schedule := name()
	if step != strings.Repeat("ä", 79)+"…" {
		t.Fatalf("failed step = %q", step)
	}
	if !reflect.DeepEqual(schedule, &ScheduleBrief{Mode: "weekdays", Time: "07:00"}) {
		t.Fatalf("schedule = %+v", schedule)
	}
	fail("run_two", testNodeID(99), "removed_step", fx.clock.Now().Add(time.Minute))
	if step, _ := name(); step != "removed_step" {
		t.Fatalf("a step gone from the draft keeps its key, got %q", step)
	}
}

func TestDescribeTemplatesCarriesTheStepsAndLinks(t *testing.T) {
	for _, info := range DescribeTemplates(catalogRegistry(t, fullEnv())) {
		if len(info.Steps) < 2 || len(info.Links) == 0 {
			t.Errorf("%s: %d steps, %d links", info.ID, len(info.Steps), len(info.Links))
		}
		for _, link := range info.Links {
			if link.From < 0 || link.From >= len(info.Steps) || link.To < 0 || link.To >= len(info.Steps) || link.From == link.To || link.Port == "" {
				t.Errorf("%s: bad link %+v", info.ID, link)
			}
		}
	}
}
