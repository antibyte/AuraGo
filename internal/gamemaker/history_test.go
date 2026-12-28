package gamemaker

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestStudioHistoryMigrationAndPaging(t *testing.T) {
	s := newTestService(t)
	p := createTestProject(t, s, "2d")
	q := createTestProject(t, s, "3d")
	ctx := t.Context()
	for i := 0; i < 103; i++ {
		if _, err := s.appendMessage(ctx, p.ID, "", "user", ContinuationPrompt); err != nil {
			t.Fatal(err)
		}
		if _, err := s.appendMessage(ctx, q.ID, "", "assistant", "other"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.db.Exec("DROP INDEX gm_messages_project_idx; DROP INDEX gm_events_job_type_idx; DROP INDEX gm_events_project_type_idx"); err != nil {
		t.Fatal(err)
	}
	path := s.opts.DBPath
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	db, err := openDatabase(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := migrate(db); err != nil {
		t.Fatal(err)
	}
	files, _ := filepath.Glob(path + ".before-studio-history-*.bak")
	if len(files) != 1 {
		t.Fatalf("expected one backup, got %v", files)
	}
	var n int
	if err := db.QueryRow("SELECT count(*) FROM sqlite_master WHERE type='index' AND name IN ('gm_messages_project_idx','gm_events_job_type_idx','gm_events_project_type_idx')").Scan(&n); err != nil || n != 3 {
		t.Fatal(n, err)
	}
	reopened := &Service{db: db}
	page, err := reopened.MessagesBefore(ctx, p.ID, 0)
	if err != nil || len(page.Messages) != 100 || !page.HasOlder {
		t.Fatal(err, len(page.Messages), page.HasOlder)
	}
	older, err := reopened.MessagesBefore(ctx, p.ID, page.Messages[0].ID)
	if err != nil || len(older.Messages) != 3 || older.HasOlder {
		t.Fatal(err, len(older.Messages))
	}
	var last int64
	for _, m := range append(older.Messages, page.Messages...) {
		if m.ID <= last || m.ProjectID != p.ID || !m.Continuation {
			t.Fatalf("unexpected message %+v", m)
		}
		last = m.ID
	}
}

func TestStudioProgressRetention(t *testing.T) {
	s := newTestService(t)
	p := createTestProject(t, s, "2d")
	ctx := t.Context()
	for _, status := range []string{"ready", "building"} {
		if _, err := s.db.Exec("INSERT INTO gm_jobs(id,project_id,kind,prompt,status,phase,created_at) VALUES(?,?,'create','demo',?,?,?)", status, p.ID, status, status, time.Now()); err != nil {
			t.Fatal(err)
		}
	}
	for _, kind := range []string{"prompt_usage", "plan_summary", "job_status", "revision", "diagnostic", "model_progress"} {
		if _, err := s.emit(ctx, p.ID, "ready", kind, map[string]any{"calls": 1}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.emit(ctx, p.ID, "building", "model_progress", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<501)
 INSERT INTO gm_events(project_id,job_id,event_type,created_at) SELECT ?,'ready','tool_call',? FROM n`, p.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	cursor, err := s.EventCursor(ctx, p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.compactProgress(ctx, p.ID); err != nil {
		t.Fatal(err)
	}
	if now, err := s.EventCursor(ctx, p.ID); err != nil || now != cursor {
		t.Fatal(now, err)
	}
	var kept, progress int
	if err = s.db.QueryRow("SELECT count(*),sum(event_type='tool_call') FROM gm_events WHERE project_id=? AND job_id<>''", p.ID).Scan(&kept, &progress); err != nil || kept != 506 || progress != 500 {
		t.Fatal(kept, progress, err)
	}
}

func TestStudioSubscriberLimits(t *testing.T) {
	svc := newTestService(t)
	var closeAll []func()
	for _, id := range []string{"a", "b", "c", "d"} {
		for i := 0; i < 16; i++ {
			_, off, err := svc.Subscribe(id)
			if err != nil {
				t.Fatal(err)
			}
			closeAll = append(closeAll, off)
		}
		if _, _, err := svc.Subscribe(id); !errors.Is(err, ErrStreamLimit) {
			t.Fatal(err)
		}
	}
	if _, _, err := svc.Subscribe("e"); !errors.Is(err, ErrStreamLimit) {
		t.Fatal(err)
	}
	for _, off := range closeAll {
		off()
		off()
	}
	_, off, err := svc.Subscribe("e")
	if err != nil {
		t.Fatal(err)
	}
	off()
	if len(svc.subscribers) != 0 {
		t.Fatal("leaked subscriptions")
	}
	if err := svc.EmitAgentEvent(context.Background(), "p", "j", "text_delta", nil); err == nil {
		t.Fatal("model text accepted")
	}
	p := createTestProject(t, svc, "2d")
	if _, err := svc.emit(t.Context(), p.ID, "j", "text_delta", nil); err != nil {
		t.Fatal(err)
	}
	events, err := svc.EventsAfter(t.Context(), p.ID, 0, 500)
	if err != nil || len(events) != 1 || events[0].Type != "project_created" {
		t.Fatalf("unexpected replay of legacy model text: %v %v", events, err)
	}
}

func TestStudioAssetIndex(t *testing.T) {
	s := newTestService(t)
	raw, err := s.StudioAssetIndex()
	if err != nil {
		t.Fatal(err)
	}
	var index struct {
		Packs []StudioPack `json:"packs"`
	}
	if err := json.Unmarshal([]byte(raw), &index); err != nil {
		t.Fatal(err)
	}
	cards := 0
	for _, p := range index.Packs {
		if p.Kind == "sprite2d" && p.ManifestSchema != 2 {
			cards++
			continue
		}
		manifest, err := s.AssetPackFile(p.ID, "manifest.json")
		if err != nil {
			t.Fatal(err)
		}
		var expected struct{ Assets []struct{ ID string } }
		if err := json.Unmarshal(manifest, &expected); err != nil || len(p.Assets) == 0 || len(expected.Assets) != len(p.Assets) {
			t.Fatalf("missing entries in %s: %v", p.ID, err)
		}
		if preview := p.Assets[0].Preview; preview != "" {
			got, err := s.AssetPackFile(p.ID, preview)
			want, originalErr := bundledAssetPackFile(p.ID, preview)
			if err != nil || originalErr != nil || len(got) == 0 || !bytes.Equal(got, want) {
				t.Fatalf("preview mismatch: %s/%s", p.ID, preview)
			}
		}
		for i, a := range p.Assets {
			if a.ID != expected.Assets[i].ID || a.Name == "" || ((p.Kind == "model3d" || p.Kind == "sprite2d") && a.Preview == "") {
				t.Fatalf("incomplete card: %s/%s", p.ID, a.ID)
			}
			cards++
		}
	}
	cached, err := studioIndex()
	if err != nil || len(cached.previews) != 820 {
		t.Fatalf("unexpected thumbnail count: %d (%v)", len(cached.previews), err)
	}
	if _, err := s.AssetPackFile("aurago-low-poly", "previews/../manifest.json"); !errors.Is(err, ErrNotFound) {
		t.Fatal("non-catalog preview allowed")
	}
	t.Logf("%d packs, %d cards, %d bytes", len(index.Packs), cards, len(raw))
	if len(index.Packs) != 29 || cards != 984 || len(raw) > 1<<20 || strings.Contains(raw, `"animations":`) || strings.Contains(raw, `"frames":`) {
		t.Fatal("unexpected catalog size or detail data")
	}
	s.UpdatePolicy(Policy{})
	if body, err := s.StudioAssetIndex(); !errors.Is(err, ErrDisabled) || body != "" {
		t.Fatalf("disabled cached catalog: %v", err)
	}
}
