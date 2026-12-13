package server

import (
	"encoding/json"
	"testing"

	"aurago/internal/findit"
)

func TestFindItWorkbenchAccess(t *testing.T) {
	s, call := findItHTTPFixture(t)
	create := func(entity string, input map[string]any, dst any) {
		t.Helper()
		r := call("POST", "/command", map[string]any{"operation": "create", "entity": entity, "request_id": "new-" + entity, "data": input})
		if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), dst) != nil {
			t.Fatalf("create %s: %d %s", entity, r.Code, r.Body)
		}
	}
	var item findit.Item
	var loc findit.Location
	create("items", map[string]any{"name": "Sample", "category": "electronic_component", "unit": "piece"}, &item)
	create("locations", map[string]any{"name": "Shelf", "kind": "shelf"}, &loc)
	star := map[string]any{"operation": "set_favorite", "entity": "items", "id": item.ID, "expected_version": item.Version, "data": map[string]any{"favorite": true}, "request_id": "star"}
	if saved := call("POST", "/command", star); saved.Code != 200 {
		t.Fatal(saved.Body)
	}
	for _, desktop := range []bool{false, true} {
		s.Cfg.VirtualDesktop.ReadOnly = desktop
		s.Cfg.FindIt.ReadOnly = !desktop
		if got := call("POST", "/command", star); got.Code != 403 {
			t.Fatalf("favorite write should be blocked: %d", got.Code)
		}
		var result findit.SearchResult
		got := call("POST", "/query", map[string]any{"operation": "search", "entity": "items", "favorites_only": true})
		if got.Code != 200 || json.Unmarshal(got.Body.Bytes(), &result) != nil || result.Total != 1 {
			t.Fatalf("favorite list: %d %s", got.Code, got.Body)
		}
		got = call("POST", "/query", map[string]any{"operation": "location_contents", "entity": "locations", "id": loc.ID})
		if got.Code != 200 {
			t.Fatalf("location contents: %d %s", got.Code, got.Body)
		}
	}
}
