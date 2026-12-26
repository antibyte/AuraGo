package flows

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestRadarTargetsPublishedEntryAndPreservesManualInput(t *testing.T) {
	ctx := context.Background()
	s, _ := newServiceFixture(t, nil)
	unrelated, _ := publishedSimpleFlow(t, s)
	b := newFlow("NAS")
	add := func(key, typ string, params map[string]any) string {
		n := b.node(key, typ, params)
		out := b.node(key+"_out", TypeSet, map[string]any{"fields": []any{map[string]any{"name": "greeting", "value": "Hallo {{trigger.data.name}}"}}})
		b.edge(n, PortOut, out)
		return n
	}
	add("first", TypeTriggerManual, map[string]any{"data": map[string]any{"name": "first"}})
	second := add("second", TypeTriggerManual, map[string]any{"data": map[string]any{"name": "published"}})
	down := add("down", TypeTriggerAppEvent, map[string]any{"event": "radar_down", "resource": "nas", "min_interval_seconds": 30.0})
	up := add("up", TypeTriggerAppEvent, map[string]any{"event": "radar_recovered"})
	doc := b.build()
	rec, err := s.CreateFlow(ctx, CreateRequest{Name: "NAS"})
	if err != nil {
		t.Fatal(err)
	}
	rev, _, err := s.SaveDraft(ctx, rec.ID, doc, rec.DraftRevision)
	if err != nil {
		t.Fatal(err)
	}
	_, _, err = s.Publish(ctx, rec.ID, rev)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.SetEnabled(ctx, rec.ID, true); err != nil {
		t.Fatal(err)
	}
	doc.NodeByID(second).Params["data"] = map[string]any{"name": "draft"}
	rev, _, err = s.SaveDraft(ctx, rec.ID, doc, rev)
	if err != nil {
		t.Fatal(err)
	}
	entries, err := s.RadarEntries(ctx)
	if err != nil || len(entries) != 5 {
		t.Fatalf("entries %+v, %v", entries, err)
	}
	// Every start needs its own map: the run keeps it and reads it in the background.
	eventData := func(event, resource string) map[string]any {
		return map[string]any{"event": event, "name": "external", "resource_id": resource, "outage_id": "case-1"}
	}
	result, err := s.StartRadar(ctx, rec.ID, second, "manual", eventData("radar_down", "nas"), nil)
	if err != nil {
		t.Fatal(err)
	}
	checkRun := func(id string) (any, map[string]any) {
		t.Helper()
		if run := waitRun(t, s, id); run.Status != RunSuccess {
			t.Fatal(run.Status)
		}
		detail, err := s.Run(ctx, id, false)
		if err != nil {
			t.Fatal(err)
		}
		for _, step := range detail.Steps {
			if text, ok := step.Output["greeting"]; ok {
				return text, detail.Run.TriggerData
			}
		}
		t.Fatal("selected output did not run")
		return nil, nil
	}
	if got, d := checkRun(result.RunID); got != "Hallo published" || d["event"] != nil {
		t.Fatal(got, d)
	}
	if run, err := s.RunHeader(ctx, result.RunID); err != nil || run.TriggerType != "radar" {
		t.Fatal(run, err)
	}
	accept := func(d time.Duration) bool { return d == 30*time.Second }
	if res, err := s.StartRadar(ctx, rec.ID, down, "radar", eventData("radar_down", "nas"), func(time.Duration) bool { return false }); err != nil || res.Status != StartSkipped || res.RunID != "" {
		t.Fatal(res, err)
	}
	for _, test := range []struct{ id, event string }{{down, "radar_down"}, {up, "radar_recovered"}} {
		res, err := s.StartRadar(ctx, rec.ID, test.id, "radar", eventData(test.event, "nas"), accept)
		if err != nil || res.RunID == "" {
			t.Fatal(res, err)
		}
		_, got := checkRun(res.RunID)
		if got["event"] != test.event || got["outage_id"] != "case-1" {
			t.Fatal(got)
		}
		if sample := TriggerSample(doc.NodeByID(test.id)); sample["event"] != test.event || sample["device_name"] != "NAS" {
			t.Fatal(sample)
		}
	}
	reject := func(node, event, resource string) {
		t.Helper()
		if _, err := s.StartRadar(ctx, rec.ID, node, "radar", eventData(event, resource), accept); !errors.Is(err, ErrNoTrigger) {
			t.Fatalf("wanted ErrNoTrigger, got %v", err)
		}
	}
	reject(down, "radar_recovered", "nas")
	reject(down, "radar_down", "someone_else")
	reject(second, "radar_down", "someone_else")
	if err := s.SetEnabled(ctx, rec.ID, false); err != nil {
		t.Fatal(err)
	}
	if _, err := s.StartRadar(ctx, rec.ID, second, "manual", eventData("radar_down", "someone_else"), accept); err == nil {
		t.Fatal("disabled mission started")
	}
	entries, err = s.RadarEntries(ctx)
	if err != nil || len(entries) != 1 || entries[0].FlowID != unrelated.ID {
		t.Fatal(entries, err)
	}
	rev, _, err = s.SaveDraft(ctx, rec.ID, simpleFlow("NAS"), rev)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = s.Publish(ctx, rec.ID, rev); err != nil {
		t.Fatal(err)
	}
	if err := s.SetEnabled(ctx, rec.ID, true); err != nil {
		t.Fatal(err)
	}
	reject(up, "radar_recovered", "nas")
}
