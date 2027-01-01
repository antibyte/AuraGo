package tools

import (
	"database/sql"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

const studioPublishHTML = `<!doctype html>
<!-- AuraGo Builder v1 -->
<html lang="de"><head><title>Seite</title></head><body><main><p>Hallo</p></main><template id="aurago-page">{"v":1}</template>
</body></html>`

const studioPublishUUID = "de72f4aa-9516-4d05-9068-8ba84397a1c9"

func studioPublishFixture(t *testing.T) (HomepageConfig, *sql.DB, HomepageStudioPublishRequest) {
	t.Helper()
	db, err := InitHomepageRegistryDB(filepath.Join(t.TempDir(), "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	cfg := HomepageConfig{Context: t.Context(), WorkspacePath: filepath.Join(t.TempDir(), "workspace")}
	req := HomepageStudioPublishRequest{Confirmed: true, Versions: map[string]string{}, Provider: "netlify", Create: true, Target: "atelier-test"}
	for _, name := range []string{"index.html", "team.html"} {
		page, err := SaveHomepageStudioPage(cfg, db, HomepageStudioPage{SiteID: req.SiteID, Page: name, HTML: strings.Replace(studioPublishHTML, "Hallo", name, 1)}, slogDiscard())
		if err != nil {
			t.Fatal(err)
		}
		req.SiteID, req.Versions[name] = page.SiteID, page.Version
	}
	dir, err := studioPageProject(cfg, db, req.SiteID)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"private.txt", "package.json", "netlify.toml"} {
		if err := os.WriteFile(filepath.Join(cfg.WorkspacePath, dir, name), []byte("private"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	return cfg, db, req
}

func TestHomepageStudioPublishNetlify(t *testing.T) {
	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "true")
	prepareNetlifyDeployTest(t)
	cfg, db, req := studioPublishFixture(t)
	var created, listed, posts atomic.Int32
	uploaded := make(chan []byte, 3)
	const site = `{"id":"` + studioPublishUUID + `","name":"atelier-test"}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.Method + " " + r.URL.Path {
		case "POST /sites":
			var input struct{ Name string }
			if json.NewDecoder(r.Body).Decode(&input) != nil || input.Name != "atelier-test" {
				t.Error("unexpected site name")
			}
			if created.Add(1) > 1 {
				w.WriteHeader(http.StatusConflict)
				return
			}
			w.WriteHeader(http.StatusCreated)
			_, _ = io.WriteString(w, site)
		case "GET /sites":
			listed.Add(1)
			_, _ = io.WriteString(w, "["+site+"]")
		case "POST /sites/" + studioPublishUUID + "/deploys":
			n := posts.Add(1)
			if (r.URL.Query().Get("draft") == "true") != (n > 1) {
				t.Error("incorrect environment")
			}
			body, err := io.ReadAll(r.Body)
			if err != nil {
				t.Error(err)
			}
			uploaded <- body
			_, _ = io.WriteString(w, `{"id":"deploy-123","site_id":"`+studioPublishUUID+`","state":"uploaded"}`)
		case "GET /deploys/deploy-123":
			_, _ = io.WriteString(w, `{"id":"deploy-123","state":"ready","url":"http://`+r.Host+`/live","deploy_url":"http://`+r.Host+`/permalink"}`)
		case "GET /permalink":
			if posts.Load() == 3 {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, strings.Replace(studioPublishHTML, "Hallo", "index.html", 1))
		default:
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	useNetlifyTestBase(t, server.URL)
	p := HomepageStudioPublisher{Netlify: NetlifyConfig{Token: "test", AllowDeploy: true, AllowSiteManagement: true}}
	publish := func(want string) {
		t.Helper()
		got := PublishHomepageStudioSite(cfg, db, req, func() (HomepageStudioPublisher, bool) { return p, true }, slogDiscard())
		if got.State != want {
			t.Fatalf("want %s, got %+v (create %d, list %d, deploy %d)", want, got, created.Load(), listed.Load(), posts.Load())
		}
		if want == "changed" || want == "failed" {
			if got.URL != "" {
				t.Fatal("unsuccessful request returned a link")
			}
			return
		}
		if got.Target != studioPublishUUID || got.URL != server.URL+"/permalink" {
			t.Fatalf("missing publication link: %+v", got)
		}
		entries := readNetlifyZipEntries(t, <-uploaded)
		for file := range req.Versions {
			if entries[file] != strings.Replace(studioPublishHTML, "Hallo", file, 1) {
				t.Fatalf("wrong page %s", file)
			}
			delete(entries, file)
		}
		for file := range entries {
			if file != "_headers" && file != "_redirects" {
				t.Errorf("unexpected file %s", file)
			}
		}
	}
	publish("published")
	publish("failed") // A name collision must not update the existing site.
	p.Netlify.AllowSiteManagement = false
	req.Create, req.Preview, req.Target = false, true, studioPublishUUID
	publish("preview")
	publish("draft")
	allowed := true
	got := PublishHomepageStudioSite(cfg, db, req, func() (HomepageStudioPublisher, bool) {
		ok := allowed
		allowed = false
		return p, ok
	}, slogDiscard())
	if got.State != "changed" {
		t.Fatal("missed permission change while listing sites")
	}
	req.Target = "de72f4aa-9516-4d05-9068-8ba84397a1c8"
	publish("changed")
	if created.Load() != 2 || listed.Load() != 4 || posts.Load() != 3 {
		t.Fatal("unexpected provider mutation or missing account check")
	}
	var records int
	if err := db.QueryRow(`SELECT COUNT(*) FROM homepage_deployments WHERE project_id=? AND provider='netlify' AND length(artifact_hash)=64 AND revision_id>0`, req.SiteID).Scan(&records); err != nil || records != 1 {
		t.Fatalf("expected one recorded publication, got %d: %v", records, err)
	}
}

func TestHomepageStudioPublishCaddy(t *testing.T) {
	cfg, db, req := studioPublishFixture(t)
	req.Provider, req.Target, req.Create = "local", "", false
	var mounted atomic.Value
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		dir, _ := mounted.Load().(string)
		if dir == "" || r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(dir, "index.html"))
	}))
	defer web.Close()
	docker := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if parts := strings.SplitN(strings.TrimPrefix(p, "/"), "/", 2); len(parts) == 2 && strings.HasPrefix(parts[0], "v1.") {
			p = "/" + parts[1]
		}
		switch {
		case p == "/version":
			_, _ = io.WriteString(w, `{"ApiVersion":"1.44","Version":"fixture"}`)
		case p == "/_ping":
			w.WriteHeader(200)
		case strings.HasPrefix(p, "/images/"), strings.HasPrefix(p, "/networks"):
			_, _ = io.WriteString(w, `{}`)
		case p == "/containers/"+homepageWebContainer+"/json":
			w.WriteHeader(404)
		case p == "/containers/create":
			var data struct{ HostConfig struct{ Binds []string } }
			if err := json.NewDecoder(r.Body).Decode(&data); err != nil {
				t.Error(err)
			}
			for _, bind := range data.HostConfig.Binds {
				if dir, ok := strings.CutSuffix(bind, ":/srv:ro"); ok {
					mounted.Store(dir)
				}
			}
			w.WriteHeader(201)
			_, _ = io.WriteString(w, `{"Id":"studio"}`)
		case strings.HasSuffix(p, "/start"):
			w.WriteHeader(204)
		default:
			t.Errorf("unexpected Docker request %s %s", r.Method, p)
			w.WriteHeader(400)
		}
	}))
	defer docker.Close()
	cfg.DockerHost = strings.Replace(docker.URL, "http://", "tcp://", 1)
	cfg.WebServerPort = web.Listener.Addr().(*net.TCPAddr).Port
	cfg.WebServerInternalOnly = true
	outcome := PublishHomepageStudioSite(cfg, db, req, func() (HomepageStudioPublisher, bool) { return HomepageStudioPublisher{Local: true}, true }, slogDiscard())
	if outcome.State != "published" || !strings.HasPrefix(outcome.URL, "http://localhost:") {
		t.Fatalf("Caddy result %+v", outcome)
	}
	path := mounted.Load().(string)
	rel, err := filepath.Rel(testHomepagePublicationDir(t, cfg.WorkspacePath), path)
	if err != nil || !filepath.IsLocal(rel) {
		t.Fatalf("unexpected publication path: %q", rel)
	}
	entries, err := os.ReadDir(path)
	if err != nil || len(entries) != 2 || entries[0].Name() != "index.html" || entries[1].Name() != "team.html" {
		t.Fatalf("unreviewed or missing files: %v %v", entries, err)
	}
}

func TestHomepageStudioPublishVercel(t *testing.T) {
	cfg, db, req := studioPublishFixture(t)
	req.Provider, req.Preview = "vercel", true
	var created atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/version":
			_, _ = io.WriteString(w, `{"ApiVersion":"1.44","Version":"fixture"}`)
		case strings.HasSuffix(r.URL.Path, "/_ping"):
			w.WriteHeader(200)
		case strings.HasSuffix(r.URL.Path, "/images/json"):
			_, _ = io.WriteString(w, `[{}]`)
		case strings.HasSuffix(r.URL.Path, "/containers/"+homepageContainerName+"/json"):
			_, _ = io.WriteString(w, `{"State":{"Running":true},"HostConfig":{"Init":true}}`)
		case r.URL.Path == "/v2/user" && r.Method == http.MethodGet:
			_, _ = io.WriteString(w, `{"user":{"id":"user_fixture","defaultTeamId":null}}`)
		case r.URL.Path == "/v11/projects" && r.Method == "POST":
			created.Add(1)
			var data struct{ Name string }
			if json.NewDecoder(r.Body).Decode(&data) != nil || data.Name != req.Target {
				t.Error("wrong project selection")
			}
			_, _ = io.WriteString(w, `{"id":"prj_studio","name":"atelier-test","accountId":"user_fixture"}`)
		default:
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
			w.WriteHeader(400)
		}
	}))
	defer server.Close()
	cfg.DockerHost = strings.Replace(server.URL, "http://", "tcp://", 1)
	prevURL, prevClient := vercelBaseURL, vercelHTTPClient
	prevExec, prevInternal := homepageDockerExecFunc, homepageDockerExecInternalFunc
	defer func() {
		vercelBaseURL, vercelHTTPClient = prevURL, prevClient
		homepageDockerExecFunc, homepageDockerExecInternalFunc = prevExec, prevInternal
	}()
	vercelBaseURL, vercelHTTPClient = server.URL, server.Client()
	const ok = `{"status":"ok","exit_code":0,"output":""}`
	homepageDockerExecFunc = func(DockerConfig, string, string, string) string { return ok }
	var uploadDir string
	attempts := 0
	homepageDockerExecInternalFunc = func(_ DockerConfig, _ string, cmd string, _ string, env []string) string {
		if !strings.Contains(cmd, "vercel deploy") {
			return ok
		}
		attempts++
		if !strings.Contains(cmd, "--target='preview'") || !strings.Contains(strings.Join(env, "\n"), "VERCEL_PROJECT_ID=prj_studio") {
			t.Error("wrong CLI environment")
		}
		subdir, _, _ := strings.Cut(strings.TrimPrefix(cmd, "cd /workspace/"), " &&")
		if !strings.HasPrefix(subdir, ".aurago/published/") || !filepath.IsLocal(subdir) {
			t.Fatalf("invalid CLI source %q", subdir)
		}
		uploadDir = filepath.Join(cfg.WorkspacePath, subdir)
		files, err := os.ReadDir(uploadDir)
		if err != nil || len(files) != 2 || files[0].Name() != "index.html" || files[1].Name() != "team.html" {
			t.Error("unexpected CLI files")
		}
		// A missing deployment URL must not trigger another project or upload.
		return ok
	}
	p := HomepageStudioPublisher{Vercel: VercelConfig{Token: "studio-vercel-fixture", AllowDeploy: true, AllowProjectManagement: true}}
	got := PublishHomepageStudioSite(cfg, db, req, func() (HomepageStudioPublisher, bool) { return p, true }, slogDiscard())
	if got.State != "unconfirmed" || got.URL != "" || created.Load() != 1 || attempts != 1 {
		t.Fatalf("result %+v, created %d uploaded %d", got, created.Load(), attempts)
	}
	if _, err := os.Stat(uploadDir); !os.IsNotExist(err) {
		t.Error("temporary CLI output retained")
	}
}

func TestHomepageStudioPublishReceipts(t *testing.T) {
	req := HomepageStudioPublishRequest{Provider: "here_now", Target: "atelier"}
	const raw = `{"status":"ok","slug":"atelier","current_version_id":"v1","account":"team","verified":true,"verified_url":"https://atelier.here.now"}`
	rec := HomepageDeploymentRecord{Provider: req.Provider, Metadata: map[string]interface{}{}}
	got := studioProviderResult(req, rec, raw)
	if got.result.State != "published" || got.record.ProviderDeployID != "v1" || got.record.Metadata["account"] != "team" {
		t.Fatalf("unexpected receipt: %+v", got)
	}
	for _, bad := range []string{strings.Replace(raw, "atelier", "other", 1), strings.Replace(raw, "true", "false", 1), strings.Replace(raw, "here.now", "here.now/?ref=test", 1)} {
		if got := studioProviderResult(req, rec, bad); got.result.State != "unconfirmed" || got.result.URL != "" {
			t.Fatal("unconfirmed site presented as published")
		}
	}
	req.Provider, req.Target, req.Preview = "vercel", "prj_test", true
	got = studioProviderResult(req, HomepageDeploymentRecord{Provider: req.Provider}, `{"status":"ok","project_id":"prj_test","deployment_id":"dpl_test","verified":true,"verified_url":"https://atelier.vercel.app"}`)
	if got.result.State != "preview" || got.result.Target != "prj_test" || got.record.ProviderDeployID != "dpl_test" {
		t.Fatalf("unexpected Vercel receipt: %+v", got)
	}
}

func TestHomepageStudioPublishRechecksPagesAndPolicy(t *testing.T) {
	cfg, db, req := studioPublishFixture(t)
	checks := 0
	run := func(want string) {
		t.Helper()
		got := PublishHomepageStudioSite(cfg, db, req, func() (HomepageStudioPublisher, bool) { checks++; return HomepageStudioPublisher{}, false }, slogDiscard())
		if got.State != want {
			t.Fatalf("want %q got %q", want, got.State)
		}
	}
	req.Confirmed = false
	run("failed")
	req.Confirmed = true
	run("changed")
	original := req.Versions["team.html"]
	delete(req.Versions, "team.html")
	run("conflict")
	req.Versions["team.html"] = original
	req.Versions["../private.txt"] = original
	run("conflict")
	delete(req.Versions, "../private.txt")
	if _, err := SaveHomepageStudioPage(cfg, db, HomepageStudioPage{SiteID: req.SiteID, Page: "team.html", Version: original, HTML: studioPublishHTML}, slogDiscard()); err != nil {
		t.Fatal(err)
	}
	run("conflict")
	if checks != 1 {
		t.Fatalf("unexpected provider access: %d", checks)
	}
}

func TestHomepageStudioPublishDestinations(t *testing.T) {
	p := HomepageStudioPublisher{
		Netlify: NetlifyConfig{Token: "test", AllowDeploy: true},
		Vercel:  VercelConfig{Token: "test", AllowDeploy: true, DefaultProjectID: "prj_fixed", AllowProjectManagement: true},
		HereNow: HereNowConfig{APIKey: "test", AllowPublish: true},
		Remote:  HomepageDeployConfig{Host: "host", User: "user", Key: "test", Path: "/site"}, Local: true,
	}
	for _, tc := range []struct {
		provider, target      string
		create, preview, want bool
	}{
		{"local", "", false, false, true}, {"remote", "", false, false, true}, {"remote", "/other", false, false, false},
		{"local", "", false, true, false}, {"netlify", "new", true, false, false}, {"netlify", studioPublishUUID, false, true, true},
		{"netlify", "name", false, false, false}, {"vercel", "prj_fixed", false, true, true}, {"vercel", "prj_other", false, false, false},
		{"vercel", "new", true, false, false}, {"here_now", "slate", true, false, true}, {"here_now", "slate", false, false, true},
		{"here_now", "slate", false, true, false}, {"here_now", "../site", false, false, false}, {"other", "", false, false, false},
	} {
		if got := p.Accepts(HomepageStudioPublishRequest{Provider: tc.provider, Target: tc.target, Create: tc.create, Preview: tc.preview}); got != tc.want {
			t.Errorf("acceptance mismatch: %+v", tc)
		}
	}
	p.Vercel.DefaultProjectID = ""
	if !p.Accepts(HomepageStudioPublishRequest{Provider: "vercel", Target: "new", Create: true}) {
		t.Error("could not create unbound project")
	}
}
