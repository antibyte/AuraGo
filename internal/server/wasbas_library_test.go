package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/gamemaker"
	openai "github.com/sashabaranov/go-openai"
)

func wasbasWithLibrary(t *testing.T, s *Server) *wasbasLibrary {
	t.Helper()
	dir := t.TempDir()
	gm, err := gamemaker.NewService(gamemaker.Options{DBPath: filepath.Join(dir, "gm.db"), WorkspacePath: filepath.Join(dir, "workspace"), Enabled: true, ReadOnly: true})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { gm.Close() })
	s.Cfg.GameMaker.Enabled = true
	s.GameMaker = gm
	return &wasbasLibrary{server: s}
}

func wasbasLibraryPost(s *Server, path, body string) *httptest.ResponseRecorder {
	return serveWasBas(s, "POST", "/api/wasbas/"+path, body, map[string]string{"Origin": "http://example.com"})
}

// wasbasCheckStrip compares every pose of an action strip with the cell its
// metadata names on the source page.
func wasbasCheckStrip(t *testing.T, s *Server, a *wasbasAsset) image.Image {
	t.Helper()
	data, _, err := a.read(s.GameMaker, false)
	if err != nil {
		t.Fatal(a.Name, err)
	}
	strip, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(a.Name, err)
	}
	if size := strip.Bounds().Size(); size.X != len(a.rects)*a.Width || size.Y != a.Height {
		t.Fatalf("%s: wrong strip size %v", a.Name, size)
	}
	pages := make(map[string]image.Image)
	for i, f := range a.rects {
		file := f.Atlas
		if file == "" {
			file = a.file
		}
		page := pages[file]
		if page == nil {
			raw, err := s.GameMaker.AssetPackFile(a.packID, file)
			if err != nil {
				t.Fatal(a.Name, err)
			}
			page, err = png.Decode(bytes.NewReader(raw))
			if err != nil {
				t.Fatal(a.Name, err)
			}
			pages[file] = page
		}
		for y := 0; y < a.Height; y++ {
			for x := 0; x < a.Width; x++ {
				// Opaque pages decode as RGBA, the strip as NRGBA: compare values.
				if color.NRGBAModel.Convert(strip.At(i*a.Width+x, y)) != color.NRGBAModel.Convert(page.At(f.X+x, f.Y+y)) {
					t.Fatalf("%s: pose %d does not show its source cell", a.Name, i)
				}
			}
		}
	}
	return strip
}

func TestWasBasLibrary(t *testing.T) {
	s := wasbasGeneratorServer(t, nil)
	l := wasbasWithLibrary(t, s)
	idx, err := l.catalog()
	if err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{}
	for _, a := range idx.items {
		counts[a.Kind]++
	}
	t.Logf("available catalog entries: %v", counts)
	for _, test := range []struct{ kind, query, loader string }{
		{"2d", "explosion", "LoadImage"}, {"2d", "isometric bird", "LoadImage"},
		{"2d", "animals-boar-hit-up-right", "LoadImage"},
		{"3d", "airliner", "LoadMesh"}, {"sound", "forest-day", "LoadSound"},
	} {
		t.Run(test.query, func(t *testing.T) {
			q := wasbasAssetQuery{test.kind, test.query}
			matches, n := idx.find(q, 0, 12)
			if n < 1 || matches[0].Loader != test.loader {
				t.Fatalf("%+v: %d", q, n)
			}
			a := matches[0]
			t.Logf("asset %s (%s)", a.Path, a.Pack)
			data, mime, err := a.read(s.GameMaker, true)
			if err != nil || len(data) == 0 || mime == "" {
				t.Fatalf("preview %s: %v", a.Name, err)
			}
			files, err := l.files([]*wasbasAsset{a, a})
			if err != nil || len(files) != 2 || len(files[a.Path]) == 0 || len(files[a.notice]) == 0 {
				t.Fatalf("copy %s: %v", a.Name, err)
			}
			if test.kind == "2d" {
				conf, err := png.DecodeConfig(bytes.NewReader(files[a.Path]))
				if err != nil || conf.Width != a.Frames*a.Width || conf.Height != a.Height {
					t.Fatal("wrong sprite dimensions")
				}
				if test.query == "animals-boar-hit-up-right" && (a.Frames != 6 || a.FPS != 13) {
					t.Fatal("missing action frames")
				}
				if test.query == "explosion" && a.Frames < 2 {
					t.Fatal("animation flattened")
				}
			}
		})
	}
	t.Run("strip across atlas pages", func(t *testing.T) {
		// Artwork updates move the page breaks. Find a clip by its layout: it
		// leaves the first page and ends on its opening pose again.
		i := slices.IndexFunc(idx.items, func(a *wasbasAsset) bool {
			n := len(a.rects)
			return n > 2 && a.rects[0] == a.rects[n-1] && a.rects[0].Atlas != a.rects[n/2].Atlas
		})
		if i < 0 {
			t.Fatal("no clip spans several atlas pages")
		}
		a := idx.items[i]
		t.Logf("asset %s (%s)", a.Path, a.Pack)
		strip := wasbasCheckStrip(t, s, a)
		last, mid := (len(a.rects)-1)*a.Width, len(a.rects)/2*a.Width
		var changed bool
		for y := 0; y < a.Height; y++ {
			for x := 0; x < a.Width; x++ {
				if strip.At(x, y) != strip.At(last+x, y) {
					t.Fatal("out of order clip")
				}
				if strip.At(x, y) != strip.At(mid+x, y) {
					changed = true
				}
			}
		}
		if !changed {
			t.Fatal("missing pose from second page")
		}
	})
	r := wasbasLibraryPost(s, "library/search", `{"kind":"2d","query":"interceptor"}`)
	if r.Code != 200 || !strings.Contains(r.Body.String(), "LoadImage") {
		t.Fatalf("search: %d %.150s", r.Code, r.Body.String())
	}
	for _, body := range []string{`{"path":"../config.yaml"}`, `{"path":"runtime/aurago-effects-3d-1.js"}`, `{"path":"assets/gm-not-a-result.wav"}`} {
		wantWasBasError(t, wasbasLibraryPost(s, "library/file", body), 404, "not_found")
	}
	s.Cfg.GameMaker.Enabled = false
	if _, err := l.catalog(); err == nil {
		t.Fatal("cached catalog bypassed policy")
	}
	wantWasBasError(t, wasbasLibraryPost(s, "library/search", `{"kind":"3d"}`), 503, "library_unavailable")
}

func TestWasBasGenerateModelSelection(t *testing.T) {
	var seen []string
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v1/chat/completions" {
			http.NotFound(w, r)
			return
		}
		var req openai.ChatCompletionRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			t.Error(err)
		}
		seen = append(seen, req.Model)
		code := "Print missingValue"
		if len(seen) == 2 {
			code = "Print 42"
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"choices":[{"index":0,"message":{"role":"assistant","content":%q},"finish_reason":"stop"}]}`, code)
	}))
	defer provider.Close()
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		t.Fatal("pinned model fell through to default")
		return "", nil
	})
	s.Cfg.Providers = []config.ProviderEntry{{ID: "testchat", Type: "openai", Model: "default-chat", Name: "Studio", BaseURL: provider.URL + "/v1", APIKey: "private-fixture-key"}, {ID: "reserved", Type: "openai", Model: "reserved-model", Usage: config.ProviderUsageDecisions}}
	opts := wasbasLibraryPost(s, "generate/options", "{}")
	if opts.Code != 200 || !strings.Contains(opts.Body.String(), "testchat") || strings.Contains(opts.Body.String(), "reserved-model") || strings.Contains(opts.Body.String(), "private-fixture") || strings.Contains(opts.Body.String(), provider.URL) {
		t.Fatalf("bad provider options %d", opts.Code)
	}
	for _, body := range []string{`{"prompt":"x","provider_id":"reserved"}`, `{"prompt":"x","provider_id":"unknown"}`, `{"prompt":"x","provider_id":"testchat","model":"../../bad"}`} {
		wantWasBasError(t, generateWasBas(s, body), 400, "invalid_model")
	}
	rr := generateWasBas(s, `{"prompt":"print","provider_id":"testchat","model":"selected-chat"}`)
	if rr.Code != 200 || strings.Join(seen, ",") != "selected-chat,selected-chat" || s.Cfg.LLM.Model != "test" || s.Cfg.Providers[0].Model != "default-chat" {
		t.Fatalf("route: %d %v %.90s", rr.Code, seen, rr.Body.String())
	}
}

func TestWasBasGenerateModelPolicy(t *testing.T) {
	s := wasbasGeneratorServer(t, nil)
	s.Cfg.Providers = []config.ProviderEntry{
		{ID: "chat", Type: "openai", Model: "my-deployment"},
		{ID: "masked", Type: "openai", Model: "unusable", APIKey: strings.Repeat("•", 8)},
		{ID: "offline", Type: "openai", Model: "unusable", AuthType: "oauth2"},
		{ID: "mixed", Type: "agnes", Model: "agnes-chat"},
	}
	for _, tc := range []struct {
		name        string
		enabled     bool
		disabled    []string
		suggestions bool
	}{
		{"enabled", true, nil, true},
		{"disabled", false, nil, false},
		{"excluded", true, []string{"OpenAI"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s.Cfg.ModelCatalog.Enabled = tc.enabled
			s.Cfg.ModelCatalog.DisabledProviders = tc.disabled
			rr := wasbasLibraryPost(s, "generate/options", "{}")
			var out wasbasGenerationOptions
			decodeWasBasBody(t, rr, &out)
			if len(out.Providers) != 2 || out.Providers[0].ID != "chat" || out.Providers[1].ID != "mixed" {
				t.Fatal("wrong provider list")
			}
			if row := out.Providers[0]; row.Model != "my-deployment" || (len(row.Models) > 1) != tc.suggestions {
				t.Fatalf("unexpected model suggestions for %s: %d", tc.name, len(row.Models))
			}
		})
	}
	for _, id := range []string{"agnes-image-1", "agnes/agnes-video-test"} {
		if view, _ := wasbasModelRoute(s, s.Cfg, "mixed", id); view != nil {
			t.Fatalf("accepted media override %s", id)
		}
	}
	if view, _ := wasbasModelRoute(s, s.Cfg, "chat", "custom-id"); view == nil || view.LLM.Model != "custom-id" || s.Cfg.Providers[0].Model != "my-deployment" {
		t.Fatal("catalog settings affected custom model routing")
	}
}

func TestWasBasGenerateAssetTool(t *testing.T) {
	var calls int
	var image, mesh, sound string
	s := wasbasGeneratorServer(t, func(_ context.Context, req openai.ChatCompletionRequest) (string, error) {
		calls++
		if len(req.Tools) > 0 || len(req.Messages) != 2 {
			t.Fatal("expected scoped request")
		}
		if calls == 1 {
			if !strings.Contains(req.Messages[0].Content, "wasbas_search_assets") {
				t.Fatal("missing asset tool")
			}
			return `{"wasbas_search_assets":[{"kind":"2d","query":"interceptor"},{"kind":"3d","query":"airliner"},{"kind":"sound","query":"forest-day"}]}`, nil
		}
		for _, path := range []string{image, mesh, sound} {
			if !strings.Contains(req.Messages[1].Content, path) {
				t.Fatalf("missing catalog result %s", path)
			}
		}
		return fmt.Sprintf("Dim spriteID As Integer = LoadImage(%q)\nDim meshID As Integer = LoadMesh(%q)\nDim soundID As Integer = LoadSound(%q)", image, mesh, sound), nil
	})
	l := wasbasWithLibrary(t, s)
	idx, err := l.catalog()
	if err != nil {
		t.Fatal(err)
	}
	for i, q := range []wasbasAssetQuery{{"2d", "interceptor"}, {"3d", "airliner"}, {"sound", "forest-day"}} {
		a, n := idx.find(q, 0, 1)
		if n == 0 {
			t.Fatal("empty result", q)
		}
		*([]*string{&image, &mesh, &sound}[i]) = a[0].Path
	}
	rr := generateWasBas(s, wasbasGeneratorBody)
	if rr.Code != 200 {
		t.Fatalf("generation %d %.150s", rr.Code, rr.Body.String())
	}
	var reply wasbasDraft
	decodeWasBasBody(t, rr, &reply)
	if calls != 2 || len(reply.Assets) != 6 || len(reply.Assets[image]) == 0 || len(reply.Assets[mesh]) == 0 || len(reply.Assets[sound]) == 0 {
		t.Fatalf("wrong selection or retry count: %d calls %d files", calls, len(reply.Assets))
	}
}

func TestWasBasGenerateAssetScope(t *testing.T) {
	const call = `{"wasbas_search_assets":[{"kind":"2d","query":"explosion"}]}`
	if wasbasSearchRequest("```json\n"+call+"\n```") != call || wasbasSearchRequest("Print 42\n"+call) != "" {
		t.Fatal("ambiguous search boundary")
	}
	s := wasbasGeneratorServer(t, func(_ context.Context, req openai.ChatCompletionRequest) (string, error) {
		if strings.Contains(req.Messages[0].Content, "wasbas_search_assets") {
			t.Error("search tool enabled after opt-out")
		}
		return "Print 42", nil
	})
	l := wasbasWithLibrary(t, s)
	if rr := generateWasBas(s, `{"prompt":"Draw the sunset","use_assets":false}`); rr.Code != 200 {
		t.Fatalf("opt out %d", rr.Code)
	}
	tool := wasbasAssetTool{library: l}
	if _, err := tool.search(`{"wasbas_search_assets":[{"kind":"workspace","query":"file"}]}`); err == nil {
		t.Fatal("accepted out-of-scope search")
	}
	if _, err := tool.search(call); err != nil {
		t.Fatal(err)
	}
	if _, err := tool.collect(`Dim meshID As Integer = LoadMesh("assets/gm-not-a-result.glb")`); err == nil {
		t.Fatal("accepted guessed catalog path")
	}
	// Examples in comments or inside an escaped string are not file requests.
	for _, example := range []string{
		`' LoadImage("assets/gm-not-a-result.png")`,
		`Rem LoadMesh("assets/gm-not-a-result.glb")`,
		"/'\nLoadSound(\"assets/gm-not-a-result.wav\")\n'/",
		`Print "Example: ""assets/gm-not-a-result.png"""`,
	} {
		if files, err := tool.collect(example); err != nil || len(files) != 0 {
			t.Errorf("treated inert text as a catalog file: %q", example)
		}
	}
	if files, err := tool.collect("Print 42"); err != nil || len(files) != 0 {
		t.Fatal("unused results leaked into draft")
	}
}
