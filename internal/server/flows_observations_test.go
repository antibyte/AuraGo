package server

import (
	"context"
	"encoding/json"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"aurago/internal/findit"
	"aurago/internal/flows"
	"aurago/internal/infra"
	"aurago/internal/storymaker"
	"aurago/internal/storymaker/render"
)

func TestFlowStockObservations(t *testing.T) {
	store, err := findit.Open(filepath.Join(t.TempDir(), "stock.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	execute := func(op, entity, request string, data map[string]string) any {
		raw, err := json.Marshal(data)
		if err != nil {
			t.Fatal(err)
		}
		result, err := store.Execute(t.Context(), findit.CommandRequest{Operation: op, Entity: entity, RequestID: request, Data: raw})
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	loc := execute("create", "locations", "", map[string]string{"name": "Drawer", "kind": "bin"}).(findit.Location)
	var events []string
	var o flowObservations
	check := func() {
		o.observeStock(t.Context(), store, func(kind, resource, id string, count int, data map[string]string) {
			if resource == "" || resource != data["item_id"] || id == "" {
				t.Errorf("wrong stock data %v", data)
			}
			events = append(events, kind)
		})
	}
	check()
	item := execute("create", "items", "", map[string]string{"name": "Switch", "template_id": "generic", "unit": "piece", "minimum_stock": "3"}).(findit.Item)
	check()
	check()
	o = flowObservations{} // An existing shortage must not fire after restart.
	check()
	execute("stock", "", "restock-component", map[string]string{"kind": "receive", "quantity": "4", "item_id": item.ID, "location_id": loc.ID})
	check()
	check()
	if !slices.Equal(events, []string{"stock_low", "stock_recovered"}) {
		t.Errorf("events %v", events)
	}
}

func TestFlowInfraConsecutiveObservations(t *testing.T) {
	var o flowObservations
	var events []string
	for i, state := range []string{infra.LiveLive, infra.LiveLive, infra.LiveOffline, "", infra.LiveOffline, infra.LiveOffline, infra.LiveOffline, infra.LiveLive, infra.LiveLive} {
		o.observeNodes([]infra.Node{{ID: "router", Live: state}}, time.Unix(int64(i), 0), func(kind, resource, id string, count int, data map[string]string) {
			if count == 2 {
				if i != 5 && i != 8 || resource != "router" || data["node_id"] != resource {
					t.Errorf("unexpected event at %d: %s", i, kind)
				}
				events = append(events, kind)
			}
		})
	}
	if !slices.Equal(events, []string{"infra_down", "infra_recovered"}) {
		t.Fatalf("events %v", events)
	}
}

type flowRenderFixture struct {
	storymaker.AgentFacade
	state storymaker.AgentStatus
}

func (f *flowRenderFixture) List(context.Context) ([]storymaker.AgentProjectRow, error) {
	return []storymaker.AgentProjectRow{{ProjectID: "film"}}, nil
}
func (f *flowRenderFixture) Status(context.Context, string) (storymaker.AgentStatus, error) {
	return f.state, nil
}

func TestFlowRenderObservations(t *testing.T) {
	var o flowObservations
	var events []string
	f := &flowRenderFixture{}
	check := func(id, state string, stale bool) {
		f.state = storymaker.AgentStatus{RenderJobID: id, RenderState: state, RenderStale: stale, OutputPath: "Shared/movie.mp4", RenderRevision: "r2"}
		o.observeRenders(t.Context(), f, func(kind, resource, job string, _ int, data map[string]string) {
			if (data["output_path"] != "") != (kind == "storymaker_ready") || resource != "film" || data["job_id"] != job {
				t.Errorf("wrong event data %v", data)
			}
			events = append(events, kind+"."+job)
		})
	}
	check("old", render.StatusSucceeded, false)
	check("wrong", render.StatusSucceeded, true)
	check("new", "running", false)
	check("new", render.StatusSucceeded, false)
	check("new", render.StatusSucceeded, false)
	check("last", render.StatusFailed, false)
	if !slices.Equal(events, []string{"storymaker_ready.new", "storymaker_failed.last"}) {
		t.Fatalf("events %v", events)
	}
}

func TestFlowProposalReadAllowlist(t *testing.T) {
	for _, tc := range []struct {
		tool, op string
		allow    bool
	}{
		{"node_red", "list_flows", true}, {"node_red", "trigger", false}, {"olivetin", "execute", false},
		{"beszel", "list_systems", true}, {"storymaker", "render", false}, {"storymaker", "{{trigger.data.op}}", false}, {"unknown", "list", false},
	} {
		n := flows.Node{Type: "tool." + tc.tool, Params: map[string]any{"operation": tc.op}}
		if flowProposalReadAllowed(n) != tc.allow {
			t.Errorf("%s.%s", tc.tool, tc.op)
		}
		n.Params["extra"] = "hidden"
		if flowProposalReadAllowed(n) {
			t.Fatalf("accepted extra arguments %+v", n)
		}
	}
}
