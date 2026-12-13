package server

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/security"
	"aurago/internal/tools"
)

func TestHomepageStudioPublishSFTP(t *testing.T) {
	fixture := startCodeStudioSSHFixture(t)
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	keys, err := os.ReadFile(fixture.knownHostsFile(t))
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(filepath.Join(home, ".ssh"), 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(home, ".ssh", "known_hosts"), keys, 0600); err != nil {
		t.Fatal(err)
	}
	db, err := tools.InitHomepageRegistryDB(filepath.Join(home, "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	vault, err := security.NewVault(strings.Repeat("12", 32), filepath.Join(home, "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if err = vault.WriteSecret("homepage_deploy_password", fixture.password); err != nil {
		t.Fatal(err)
	}
	c := &config.Config{}
	c.VirtualDesktop.Enabled = true
	h := &c.Homepage
	h.Enabled, h.AllowDeploy = true, true
	h.WorkspacePath = filepath.Join(home, "workspace")
	h.DeployHost, h.DeployPort, h.DeployUser, h.DeployPath = fixture.host, fixture.port, fixture.user, "/public"
	s := &Server{Cfg: c, HomepageRegistryDB: db, Vault: vault, Logger: slog.Default()}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/homepage/studio-publish", handleHomepageStudioPublish(s))
	mux.HandleFunc("/api/homepage/studio-page", handleHomepageStudioPage(s))
	handler := desktopIntegrationHandler(s, mux)
	call := func(method, path string, payload, output any) {
		t.Helper()
		body, err := json.Marshal(payload)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(method, "/api/desktop/integrations/homepage/studio-"+path, bytes.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		rr := httptest.NewRecorder()
		handler.ServeHTTP(rr, r)
		if rr.Code != 200 || json.Unmarshal(rr.Body.Bytes(), output) != nil || strings.Contains(rr.Body.String(), fixture.password) {
			t.Fatalf("%s %s returned invalid response (%d)", method, path, rr.Code)
		}
	}
	var list struct{ Destinations []studioDestination }
	call("GET", "publish", nil, &list)
	req := tools.HomepageStudioPublishRequest{Provider: "remote", Confirmed: true, Versions: map[string]string{}}
	for _, dest := range list.Destinations {
		if dest.Provider == "remote" {
			req.Binding = dest.Binding
		}
	}
	const html = `<!doctype html>
<!-- AuraGo Builder v1 -->
<html lang="de"><head><title>Seite</title></head><body><main><p>Hallo</p></main><template id="aurago-page">{"v":1}</template>
</body></html>`
	for _, file := range []string{"index.html", "atelier.html"} {
		var saved tools.HomepageStudioPage
		call("POST", "page", tools.HomepageStudioPage{Page: file, HTML: html, SiteID: req.SiteID}, &saved)
		req.SiteID, req.Versions[file] = saved.SiteID, saved.Version
	}
	var outcome tools.HomepageStudioPublishResult
	call("POST", "publish", req, &outcome)
	if outcome.State != "uploaded" || outcome.URL != "" {
		t.Fatalf("SFTP result %+v", outcome)
	}
	client := fixture.adminSFTP(t)
	for file := range req.Versions {
		src, err := client.Open("/public/" + file)
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(src)
		_ = src.Close()
		if err != nil || string(data) != html {
			t.Fatalf("incorrect SFTP content for %s", file)
		}
	}
}

func TestHomepageStudioPublishRoute(t *testing.T) {
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	vault, err := security.NewVault(strings.Repeat("12", 32), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	secret := rand.Text()
	if err = vault.WriteSecret("netlify_token", secret); err != nil {
		t.Fatal(err)
	}
	c := &config.Config{}
	c.VirtualDesktop.Enabled = true
	c.Homepage.Enabled = true
	c.Homepage.WorkspacePath = t.TempDir()
	c.Netlify.Enabled, c.Netlify.AllowDeploy = true, true
	c.Vercel.Enabled, c.Vercel.AllowDeploy = true, true
	c.HereNow.Enabled = true
	c.Homepage.AllowDeploy = true
	s := &Server{Cfg: c, HomepageRegistryDB: db, Vault: vault, Logger: slog.Default()}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/homepage/studio-publish", handleHomepageStudioPublish(s))
	handler := desktopIntegrationHandler(s, mux)
	call := func(method, path string, payload any, want int) map[string]studioDestination {
		t.Helper()
		b, err := json.Marshal(payload)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(method, "/api/desktop/integrations/homepage/studio-publish"+path, bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		rr := httptest.NewRecorder()
		handler.ServeHTTP(rr, req)
		if rr.Code != want {
			t.Fatalf("%s %s got %d want %d", method, path, rr.Code, want)
		}
		if strings.Contains(rr.Body.String(), secret) || strings.Contains(rr.Body.String(), "netlify_token") {
			t.Fatal("credential disclosure")
		}
		if want != 200 {
			return nil
		}
		if rr.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("cacheable credentials binding")
		}
		var resp struct{ Destinations []studioDestination }
		if err = json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
			t.Fatal(err)
		}
		out := map[string]studioDestination{}
		for _, d := range resp.Destinations {
			out[d.Provider] = d
		}
		if len(out) != 5 {
			t.Fatal("missing destination")
		}
		return out
	}
	get := func() map[string]studioDestination { return call("GET", "", nil, 200) }
	items := get()
	n := items["netlify"]
	if n.Binding == "" || !n.Existing || n.Create || items["local"].Reason != "off" || items["remote"].Reason != "setup" || items["here_now"].Reason != "denied" || items["vercel"].Reason != "docker" {
		t.Fatal("incorrect options")
	}
	call("GET", "?provider=here_now", nil, 403)
	r := tools.HomepageStudioPublishRequest{Provider: "netlify", Binding: n.Binding, Target: "my-site", Create: true, SiteID: 1, Versions: map[string]string{"index.html": "test"}}
	post := func(code int) { t.Helper(); call("POST", "", r, code) }
	post(400)
	r.Confirmed = true
	post(422)
	c.Netlify.AllowSiteManagement = true
	post(409)
	r.Binding = get()["netlify"].Binding
	r.Target = "../bad"
	post(422)
	r.Target = "my-site"
	c.VirtualDesktop.ReadOnly = true
	post(403)
	c.VirtualDesktop.ReadOnly = false
	c.Netlify.ReadOnly = true
	post(403)
	c.Netlify.ReadOnly = false
	if err = vault.WriteSecret("netlify_token", rand.Text()); err != nil {
		t.Fatal(err)
	}
	post(409)
	c.Homepage.WebServerEnabled, c.Homepage.AllowContainerManagement, c.Docker.Enabled = true, true, true
	c.Homepage.DeployHost, c.Homepage.DeployUser, c.Homepage.DeployPath = "test.invalid", "user", "/public"
	if err = vault.WriteSecret("homepage_deploy_password", secret); err != nil {
		t.Fatal(err)
	}
	items = get()
	if items["remote"].Target != "/public" || items["remote"].Account != "test.invalid:22" || items["local"].Binding == "" {
		t.Fatal("missing fixed destinations")
	}
	r.Provider, r.Binding, r.Create, r.Target = "remote", items["remote"].Binding, false, "/different"
	post(422)
	r.Target = ""
	c.Homepage.DeployPath = "/changed"
	post(409)
	c.Homepage.Enabled = false
	call("GET", "", nil, 503)
	post(403)
}
