package tools

import (
	"context"
	"errors"
	"fmt"
	"testing"
)

func TestHomepagePromptInventoryRanksAndBoundsDetails(t *testing.T) {
	db := newHomepageLedgerTestDB(t)
	db.SetMaxOpenConns(1)
	cfg := HomepageConfig{WorkspacePath: t.TempDir()}
	var ids []int64
	for i := 0; i < 12; i++ {
		name := fmt.Sprintf("Project %d", i)
		if i == 1 {
			name = "MÜNCHEN"
		}
		site, err := EnsureHomepageProjectForDir(db, cfg, fmt.Sprintf("site-%02d", i), name, "html")
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, site.ID)
	}
	if _, err := db.Exec("UPDATE homepage_projects SET updated_at='2026-01-01 00:00:00'"); err != nil {
		t.Fatal(err)
	}
	// Both the active site and a Unicode intent match would be outside the
	// preview if selection simply applied LIMIT to the latest projects.
	for _, i := range []int{0, 1} {
		for j := 0; j < 4; j++ {
			provider := fmt.Sprintf("provider-%d-%d", i, j)
			if _, err := db.Exec(`INSERT INTO homepage_deploy_targets(project_id, provider, target_key, metadata_json, updated_at)
				VALUES (?, ?, 'test', '{"environment":"preview"}', '2026-01-01 00:00:00')`, ids[i], provider); err != nil {
				t.Fatal(err)
			}
			if _, err := db.Exec(`INSERT INTO homepage_remote_observations(project_id, provider, status, observed_at)
				VALUES (?, ?, 'ok', '2026-01-02 00:00:00')`, ids[i], provider); err != nil {
				t.Fatal(err)
			}
		}
	}
	if _, err := RecordHomepageEvent(db, ids[0], "edited", "test", "Edit", map[string]any{"session_id": "active", "reason": "old"}); err != nil {
		t.Fatal(err)
	}
	version, err := RecordHomepageEvent(db, ids[0], "updated", "test", "Update", map[string]any{"session_id": "other", "outcome": "unknown", "reason": "latest"})
	if err != nil {
		t.Fatal(err)
	}
	inv, err := ReadHomepagePromptInventory(t.Context(), db, "active", "münchen and SITE-02")
	if err != nil {
		t.Fatal(err)
	}
	if inv.Total != 12 || inv.Version != version || len(inv.Sites) != 8 {
		t.Fatalf("total=%d version=%d preview=%d", inv.Total, inv.Version, len(inv.Sites))
	}
	for pos, index := range []int{0, 2, 1, 11, 10, 9, 8, 7} {
		site := inv.Sites[pos]
		if site.ID != ids[index] {
			t.Fatalf("position %d = %d, want %d", pos, site.ID, ids[index])
		}
		if index > 1 {
			if len(site.DeployTargets) != 0 || len(site.RemoteObservations) != 0 {
				t.Fatal("details leaked across sites")
			}
			continue
		}
		full, err := GetHomepageManagedSite(db, ids[index])
		if err != nil {
			t.Fatal(err)
		}
		if len(site.DeployTargets) != 2 || site.ExtraTargets != 2 || len(site.RemoteObservations) != 1 ||
			site.LocalStatus != full.LocalStatus || site.RemoteObservations[0].ObservedAt != full.RemoteObservations[0].ObservedAt ||
			site.RemoteObservations[0].Provider != full.RemoteObservations[0].Provider {
			t.Fatalf("incorrect details for %d: %+v", site.ID, site)
		}
		for j, target := range site.DeployTargets {
			if target.Provider != full.DeployTargets[j].Provider || target.Environment != "preview" {
				t.Fatalf("incorrect target %d: %+v", j, target)
			}
		}
	}
	if events := inv.Sites[0].Events; len(events) != 1 || events[0].Reason != "latest" || events[0].Outcome != "unknown" {
		t.Fatalf("unexpected events: %+v", events)
	}
	// Nullable fields on a single deployment must not hide unrelated sites.
	if _, err := db.Exec(`UPDATE homepage_deploy_targets SET provider_target_id=NULL, url=NULL,
		remote_path=NULL, metadata_json=NULL WHERE project_id=?`, ids[0]); err != nil {
		t.Fatal(err)
	}
	partial, err := ReadHomepagePromptInventory(t.Context(), db, "active", "münchen and SITE-02")
	if err != nil || len(partial.Sites) != 8 || len(partial.Sites[0].DeployTargets) != 2 ||
		partial.Sites[0].DeployTargets[0].Environment != "" || partial.Sites[2].ID != ids[1] {
		t.Fatalf("incomplete deployment hid part of the preview: %v", err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := ReadHomepagePromptInventory(ctx, db, "active", ""); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation, got %v", err)
	}
}
