package flows

import (
	"context"
	"errors"
	"slices"
	"testing"
)

func TestOperationStoreOutcomes(t *testing.T) {
	denied := NewNodeError("FLOW_TOOL_DENIED", "action disabled")
	reply := func(data map[string]any) map[string]any { return map[string]any{"status": "ok", "data": data} }
	if err := storeOutcome("node_red", "trigger", reply(map[string]any{"uncertain": true}), denied); err != denied {
		t.Fatal("lost explicit denial")
	}
	if err := storeOutcome("olivetin", "execute", reply(map[string]any{"status": "failed"}), nil); err == nil {
		t.Fatal("failed execution reported as successful")
	}
	out := reply(map[string]any{"executionFinished": true, "exitCode": float64(2)})
	if err := storeOutcome("olivetin", "get_execution", out, nil); err != nil || out["outcome"] != "failed" {
		t.Fatalf("cannot branch on failed job: %+v %v", out, err)
	}
}

func TestOperationSideEffects(t *testing.T) {
	for _, c := range []struct {
		tool, op string
		effect   Effect
	}{
		{"wasbas", "save", EffectWritesFiles}, {"filebrowser", "read", EffectWritesFiles},
		{"virtual_computer_ui", "click", EffectControlsDevices}, {"virtual_computer_ui", "launch", EffectSystemChange},
		{"gog_gmail", "send", EffectSendsMessage}, {"gog_gmail", "send_draft", EffectSendsMessage},
		{"storymaker", "render", EffectWritesFiles}, {"tubewatch", "summarize_video", EffectSystemChange},
	} {
		got := genericEffects(c.tool, "files", c.op)
		if !slices.Contains(got, c.effect) || !slices.Contains(genericWorstEffects(c.tool, "", nil), c.effect) {
			t.Errorf("%s.%s effects %v", c.tool, c.op, got)
		}
	}
	for _, op := range []string{"freebusy", "events"} {
		if e := genericEffects("gog_calendar", "files", op); len(e) != 0 {
			t.Errorf("%s effects %v", op, e)
		}
	}
}

func TestOperationExplicitCost(t *testing.T) {
	for _, grant := range []any{nil, false, "{{trigger.data.allow}}", true} {
		in := ExecInput{Node: &Node{Params: map[string]any{"allow_external_cost": grant}}}
		err := prepareOperation("tubewatch", "summarize_video", map[string]any{"video": "example"}, in)
		if (err == nil) != (grant == true) {
			t.Errorf("grant=%v err=%v", grant, err)
		}
	}
	if !singleAttempt("tool.node_red", map[string]any{"operation": " TRIGGER "}) {
		t.Fatal("retry after normalization")
	}
	if singleAttempt("tool.node_red", map[string]any{"operation": "list_flows"}) {
		t.Fatal("reads must remain retryable")
	}
}

func TestOperationSimulationUsesNoLiveHooks(t *testing.T) {
	s, _ := newServiceFixture(t, nil)
	ctx := context.Background()
	RefreshGenericTools(s.reg, []GenericTool{{Name: "beszel", Schema: map[string]any{"properties": map[string]any{"operation": map[string]any{"type": "string", "enum": []string{"list_systems"}}}}}}, nil)
	b := newFlow("Read systems")
	start := b.node("start", TypeTriggerManual, nil)
	id := b.node("systems", "tool.beszel", map[string]any{"operation": "list_systems"})
	b.edge(start, PortOut, id)
	rec, err := s.CreateFlow(ctx, CreateRequest{Import: b.build()})
	if err != nil {
		t.Fatal(err)
	}
	spy := &fakeTools{}
	s.services.Tools = spy
	req := SimulationRequest{BaseRevision: rec.DraftRevision, Fixtures: map[string]SimulationFixture{id: {Output: map[string]any{"status": "ok", "systems": []any{}}}}}
	got, err := s.Simulate(ctx, rec.ID, req)
	if err != nil || got.Status != RunSuccess || spy.count() != 0 {
		t.Fatalf("simulation %+v %v", got, err)
	}
	req.Fixtures[id] = SimulationFixture{Output: map[string]any{"systems": "wrong"}}
	if _, err := s.Simulate(ctx, rec.ID, req); !errors.Is(err, ErrInvalidSimulationFixture) {
		t.Fatalf("invalid fixture: %v", err)
	}
}

func TestHomeAssistantListOperations(t *testing.T) {
	for op, key := range map[string]string{"get_states": "states", "list_services": "services"} {
		_, res, err := homeRunWith(t, TypeHomeAssistant, map[string]any{"operation": op, "domain": "light"}, homeReply(`{"status":"success","`+key+`":[{}]}`))
		if err != nil || res.ItemCount != 1 {
			t.Errorf("%s: %+v %v", op, res, err)
		}
	}
	if _, err := emailFiles("", []any{""}); err == nil {
		t.Fatal("empty attachment")
	}
}
