package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/gamemaker"
)

func TestGameMakerStrictRequest(t *testing.T) {
	for _, tc := range []struct {
		body   string
		status int
	}{
		{"{} \n\t", 200}, {"{}{}", 400}, {"{}null", 400}, {"{} trailing", 400}, {"null", 400},
		{"{\"extra\":1}", 400}, {"", 400}, {"{}" + strings.Repeat(" ", 65), 413},
	} {
		r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(tc.body))
		w := httptest.NewRecorder()
		err := decodeGameMakerJSONLimit(w, r, &struct{}{}, 64)
		if (err == nil) != (tc.status == 200) || w.Code != tc.status {
			t.Errorf("%q: %v / %d", tc.body, err, w.Code)
		}
	}
}

func TestGameMakerStudioProjectPages(t *testing.T) {
	root := t.TempDir()
	svc, err := gamemaker.NewService(gamemaker.Options{DBPath: filepath.Join(root, "gm.db"), WorkspacePath: filepath.Join(root, "workspace"), Enabled: true, AllowCreate: true})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	s := &Server{Cfg: &config.Config{}, GameMaker: svc}
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.GameMaker.Enabled = true
	p, err := svc.CreateProject(t.Context(), gamemaker.CreateProjectRequest{Name: "Game", Description: "Game", Dimension: "2d"})
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 101; i++ {
		if err := svc.RecordAgentMessage(t.Context(), p.ID, "", "message"); err != nil {
			t.Fatal(err)
		}
	}
	get := func(suffix string, status int) []byte {
		t.Helper()
		w := httptest.NewRecorder()
		handleGameMakerProjectPath(s)(w, httptest.NewRequest("GET", "/api/game-maker/projects/"+p.ID+suffix, nil))
		if w.Code != status {
			t.Fatalf("%s: %d", suffix, w.Code)
		}
		return w.Body.Bytes()
	}
	var snapshot struct {
		gamemaker.MessagePage
		Cursor int64 `json:"event_cursor"`
	}
	if err := json.Unmarshal(get("", 200), &snapshot); err != nil || !snapshot.HasOlder || len(snapshot.Messages) != 100 || snapshot.Cursor <= 0 {
		t.Fatalf("snapshot: %d %d %v", len(snapshot.Messages), snapshot.Cursor, err)
	}
	var older gamemaker.MessagePage
	before := snapshot.Messages[0].ID
	if err := json.Unmarshal(get("/messages?before="+strconv.FormatInt(before, 10), 200), &older); err != nil || older.HasOlder || len(older.Messages) != 1 || older.Messages[0].ID >= before {
		t.Fatalf("older messages: %v %v", older, err)
	}
	for _, suffix := range []string{"", "0", "-1", "bad"} {
		get("/messages?before="+suffix, 400)
	}
}

func TestGameMakerPublicErrors(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{errors.New("open /private/home/player/db: denied"), 500, "internal"},
		{errors.Join(gamemaker.ErrInvalidPath, errors.New("/private/home")), 400, "invalid_path"},
		{gamemaker.ErrBusy, 409, "busy"}, {gamemaker.ErrReadOnly, 403, "readonly"}, {gamemaker.ErrNotFound, 404, "not_found"},
	} {
		w := httptest.NewRecorder()
		handleGameMakerError(w, tc.err)
		var body map[string]string
		if json.Unmarshal(w.Body.Bytes(), &body) != nil || strings.Contains(w.Body.String(), "/private") || w.Code != tc.status || body["code"] != tc.code || body["error"] == "" {
			t.Errorf("%d: %s", w.Code, w.Body.String())
		}
	}
}

func TestGameMakerStreamRechecksAndAdmission(t *testing.T) {
	root := t.TempDir()
	svc, err := gamemaker.NewService(gamemaker.Options{DBPath: filepath.Join(root, "gm.db"), WorkspacePath: filepath.Join(root, "workspace"), Enabled: true, AllowCreate: true})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.GameMaker.Enabled = true
	s := &Server{Cfg: cfg, GameMaker: svc}
	p, err := svc.CreateProject(t.Context(), gamemaker.CreateProjectRequest{Name: "Game", Description: "Game", Dimension: "2d"})
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 16; i++ {
		_, off, err := svc.Subscribe(p.ID)
		if err != nil {
			t.Fatal(err)
		}
		defer off()
	}
	w := httptest.NewRecorder()
	handleGameMakerEvents(w, httptest.NewRequest("GET", "/", nil), s, p.ID)
	if w.Code != 429 || w.Header().Get("Retry-After") == "" {
		t.Fatalf("overflow: %d", w.Code)
	}
	p, err = svc.CreateProject(t.Context(), gamemaker.CreateProjectRequest{Name: "Other", Description: "Other", Dimension: "2d"})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
	defer cancel()
	req := httptest.NewRequestWithContext(ctx, "GET", "/", nil)
	sink := &gameMakerStreamRecorder{ResponseRecorder: httptest.NewRecorder(), ready: make(chan struct{}, 1)}
	done := make(chan struct{})
	go func() { defer close(done); serveGameMakerEvents(sink, req, s, p.ID, 10*time.Millisecond) }()
	select {
	case <-sink.ready:
	case <-ctx.Done():
		t.Fatal("no stream_ready")
	}
	s.CfgMu.Lock()
	cfg.Auth.Enabled = true
	s.CfgMu.Unlock()
	select {
	case <-done:
	case <-ctx.Done():
		t.Fatal("stream stayed open after revocation")
	}
	if !strings.Contains(sink.Body.String(), "event: stream_ready") || strings.Contains(sink.Body.String(), "unauthorized") {
		t.Fatal(sink.Body.String())
	}
}

type gameMakerStreamRecorder struct {
	*httptest.ResponseRecorder
	ready chan struct{}
}

func (w *gameMakerStreamRecorder) Flush() {
	w.ResponseRecorder.Flush()
	if strings.Contains(w.Body.String(), "event: stream_ready") {
		select {
		case w.ready <- struct{}{}:
		default:
		}
	}
}
