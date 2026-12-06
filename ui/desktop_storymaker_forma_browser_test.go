package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/forma"
	"aurago/internal/storymaker"

	"github.com/go-rod/rod/lib/launcher"
)

func TestStorymakerFormaPropBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	fixture := newStorymakerFixture(t)
	engine, err := forma.NewEngine(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close(t.Context())
	build, err := engine.Build(t.Context(), "base = box(2,1,1) | color(1,0,0)\ntop = sphere(0.55) | move(0,0,1) | color(0,0,1)")
	if err != nil {
		t.Fatal(err)
	}
	var imported, delivered atomic.Bool
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/api/desktop/storymaker/")
		parts := strings.Split(path, "/")
		if path == "status" {
			rec := httptest.NewRecorder()
			fixture.ServeHTTP(rec, r)
			var status map[string]any
			_ = json.Unmarshal(rec.Body.Bytes(), &status)
			status["forma_models"] = true
			_ = json.NewEncoder(w).Encode(status)
			return
		}
		if len(parts) >= 3 && parts[0] == "projects" && parts[2] == "forma" {
			id := parts[1]
			switch {
			case r.Method == "POST":
				var input struct {
					ModelID  string `json:"model_id"`
					Revision int    `json:"revision"`
				}
				if json.NewDecoder(r.Body).Decode(&input) != nil || input.ModelID != "roadster" || input.Revision != 3 {
					http.Error(w, "revision", 400)
					return
				}
				m, err := fixture.projects.SaveFormaModel(r.Context(), id, "Roadster", input.ModelID, input.Revision, build)
				if err != nil {
					http.Error(w, err.Error(), 500)
					return
				}
				imported.Store(true)
				_ = json.NewEncoder(w).Encode(m)
			case len(parts) == 4:
				_, data, err := fixture.projects.LoadFormaModel(r.Context(), id, parts[3])
				if err != nil {
					http.Error(w, err.Error(), 404)
					return
				}
				w.Header().Set("Content-Type", "model/gltf-binary")
				delivered.Store(true)
				_, _ = w.Write(data)
			default:
				models, err := fixture.projects.FormaModels(r.Context(), id)
				if err != nil {
					http.Error(w, err.Error(), 500)
					return
				}
				_ = json.NewEncoder(w).Encode(map[string]any{"models": models})
			}
			return
		}
		fixture.ServeHTTP(w, r)
	})
	page := desktopAuditBrowserWith(t, map[string]http.Handler{
		"/api/desktop/storymaker/": api,
		"/api/forma/models": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprint(w, `{"models":[{"id":"roadster","name":"Roadster","revision":3}]}`)
		}),
		"/api/forma/models/roadster/artifacts/png": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(build.PNG)
		}),
	}, func(l *launcher.Launcher) {
		l.Delete("disable-gpu").Set("use-angle", "swiftshader").Set("enable-unsafe-swiftshader")
	}).CancelTimeout().Timeout(2 * time.Minute)
	page.MustEval(`words=>Object.assign(fixtureWords, words)`, storymakerWords(t, "de"))
	page.MustEval(`()=>auditTest.openApp('storymaker')`)
	page.MustElement(`[data-stm="new-title"]`).MustInput("Forma")
	page.MustElement(`[data-stm="create-project"]`).MustClick()
	const thumb = `document.querySelector('canvas[data-scene="s1"]')`
	storymakerWait(t, page, `()=>`+thumb+`?.dataset.drawn==='true'`)
	page.MustEval(`()=>{window.initialStoryThumb=` + thumb + `.toDataURL()}`)
	storymakerClick(t, page, `[data-stm="side-tab"][data-tab="library"]`)
	storymakerClick(t, page, `[data-stm="library-tab"][data-kind="forma"]`)
	storymakerClick(t, page, `[data-stm="library-card"][data-id="roadster"]`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="scene-items"]')?.textContent.includes('Roadster') && `+thumb+`?.dataset.drawn==='true' && `+thumb+`.toDataURL()!==window.initialStoryThumb`)
	if !imported.Load() || !delivered.Load() {
		t.Fatal("Forma model was not loaded from the project")
	}
	ids := fixture.projectIDs()
	if len(ids) != 1 {
		t.Fatal(ids)
	}
	data, _, err := fixture.projects.LoadStory(t.Context(), ids[0])
	if err != nil {
		t.Fatal(err)
	}
	story, _, err := storymaker.DecodeStory(data, storymaker.DefaultLimits())
	if err != nil || len(storymaker.FormaItems(&story)) != 1 {
		t.Fatalf("prop not saved: %v", err)
	}
	storymakerNoErrors(t, page)
}
