package server

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/tools"
)

func TestHomepageStudioPage(t *testing.T) {
	workspace := filepath.Join(t.TempDir(), "workspace")
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	s := &Server{Cfg: &config.Config{}, HomepageRegistryDB: db, Logger: slog.Default()}
	s.Cfg.Homepage.Enabled = true
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.Homepage.WorkspacePath = workspace
	handler := handleHomepageStudioPage(s)
	const source = `<!doctype html>
<!-- AuraGo Builder v1 -->
<html lang="de"><head><title>Seite</title></head><body><main><p>Hallo</p></main><template id="aurago-page">{"v":1}</template>
</body></html>`
	request := func(method string, page tools.HomepageStudioPage, want int) tools.HomepageStudioPage {
		t.Helper()
		body, err := json.Marshal(page)
		if err != nil {
			t.Fatal(err)
		}
		rr := httptest.NewRecorder()
		r := httptest.NewRequest(method, "/api/homepage/studio-page?site_id="+strconv.FormatInt(page.SiteID, 10)+"&page="+page.Page, bytes.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		handler.ServeHTTP(rr, r)
		if rr.Code != want {
			t.Fatalf("%s %s: got %d want %d: %s", method, page.Page, rr.Code, want, rr.Body.String())
		}
		var result tools.HomepageStudioPage
		if want == http.StatusOK {
			if err = json.Unmarshal(rr.Body.Bytes(), &result); err != nil || result.Version == "" || result.SiteID <= 0 {
				t.Fatalf("missing page acknowledgement: %v %+v", err, result)
			}
		}
		return result
	}
	input := tools.HomepageStudioPage{Page: "index.html", HTML: source}
	s.Cfg.VirtualDesktop.ReadOnly = true
	request("POST", input, 403)
	s.Cfg.VirtualDesktop.ReadOnly = false
	s.Cfg.Homepage.Enabled = false
	request("POST", input, 503)
	s.Cfg.Homepage.Enabled = true
	for _, bad := range []string{"<script>alert(1)</script>", "<img onerror=\"x\">", "<a href=\"javascript:bad\">test</a>", "-----BEGIN PRIVATE KEY-----", strings.Repeat("x", 2<<20)} {
		invalid := input
		invalid.HTML = strings.Replace(source, "Hallo", bad, 1)
		request("POST", invalid, 422)
	}
	if sites, err := tools.ListHomepageManagedSites(db); err != nil || len(sites) != 0 {
		t.Fatalf("invalid requests registered a site: %v", err)
	}
	saved := request("POST", input, 200)
	first := request("GET", saved, 200)
	if first.HTML != source || first.Version != saved.Version || len(first.Pages) != 1 {
		t.Fatal("incomplete page round trip")
	}
	first.HTML = strings.Replace(source, "Hallo", "Willkommen", 1)
	updated := request("POST", first, 200)
	request("POST", first, 409)
	if updated.Version == first.Version {
		t.Fatal("version did not advance")
	}
	sub := tools.HomepageStudioPage{SiteID: saved.SiteID, Page: "about.html", HTML: source}
	request("POST", sub, 200)
	request("POST", sub, 409)
	if got := request("GET", updated, 200); got.HTML != first.HTML || len(got.Pages) != 2 {
		t.Fatal("wrong page contents or inventory")
	}
	for _, name := range []string{"../index.html", "a/b.html", ".env", "x.js", "notes.HTML", "a%2fb.html"} {
		invalid := sub
		invalid.Page = name
		request("POST", invalid, 422)
	}
	site, err := tools.GetHomepageManagedSite(db, saved.SiteID)
	if err != nil {
		t.Fatal(err)
	}
	root, err := tools.OpenHomepageStudioPreview(tools.HomepageConfig{WorkspacePath: workspace}, db, saved.SiteID)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	if content, err := tools.ReadHomepageStudioPreview(root, "index.html"); err != nil || !bytes.Contains(content, []byte("Willkommen")) {
		t.Fatalf("static preview: %v", err)
	}
	var count int
	if err = db.QueryRow("SELECT COUNT(*) FROM homepage_revisions WHERE project_dir=?", site.ProjectDir).Scan(&count); err != nil || count < 3 {
		t.Fatalf("revisions: %d %v", count, err)
	}
	local := filepath.Join(workspace, site.ProjectDir)
	if os.Symlink(filepath.Join(local, "about.html"), filepath.Join(local, "other.html")) == nil {
		sub.Page = "other.html"
		request("POST", sub, 409)
		request("GET", sub, 409)
	}
	path := filepath.Join(local, "index.html")
	if err = os.WriteFile(path, []byte("External edit"), 0600); err != nil {
		t.Fatal(err)
	}
	updated.HTML = source
	request("POST", updated, 409)
	request("GET", saved, 409)
	if b, err := os.ReadFile(path); err != nil || string(b) != "External edit" {
		t.Fatal("external changes lost")
	}
	s.Cfg.Homepage.WorkspacePath = t.TempDir()
	request("POST", updated, 409)
	request("GET", saved, 409)
}

func TestHomepageStudioPageRenderer(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node required for the Studio renderer")
	}
	command := exec.Command(node, "--input-type=commonjs", "-e", `
        const fs = require('node:fs'), assert = require('node:assert/strict');
        global.window = {};
        Function(fs.readFileSync('../../ui/js/desktop/apps/homepage-studio-blocks.js','utf8'))();
        const B = window.HomepageStudioBlocks;
        const dict = JSON.parse(fs.readFileSync('../../ui/lang/desktop/de.json'));
        const label = k => dict['homepage_studio.builder_' + k];
        const page = B.newPage('service',label,'de');
        for (const type of B.types) {
            assert.ok(label(type));
            page.blocks.push(B.makeBlock(type,label));
        }
        page.title = 'Kunst & Natur';
        page.blocks[0].title = '</template><img onerror=alert(1)> & "hello"';
        const image = page.blocks.find(b => b.type === 'image');
        const banner = B.makeBlock('banner', label);
        const row = page.blocks.find(b => b.type === 'thirds');
        row.cols[0].push(banner);
        const original = B.serialize(page);
        assert.ok(original.includes('<div class="line"><h2>'));
        assert.equal(B.serialize(B.parse(original)), original);
        banner.align = 'center';
        banner.stacked = true;
        image.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvWAAAAAElFTkSuQmCC';
        const html=B.serialize(page);
        assert.ok(html.includes('align-content:center') && html.includes('text-align:center;--align:center;'));
        assert.equal(html.split(image.src).length,2);
        assert.deepEqual(B.parse(html),page);
        assert.ok(!html.includes('<img onerror') && !html.includes('contenteditable'));
        assert.throws(()=>B.parse(html.replace('<main','<main onclick="bad"')));
        for(const href of ['javascript:evil','//other.example','../secret','data:text/html,test']){
            page.blocks[0].href = href;
            assert.throws(()=>B.serialize(page));
        }
        process.stdout.write(html);
    `)
	raw, err := command.CombinedOutput()
	if err != nil {
		t.Fatalf("render: %v: %.500s", err, raw)
	}
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), "editor.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	cfg := tools.HomepageConfig{WorkspacePath: t.TempDir(), Context: t.Context()}
	saved, err := tools.SaveHomepageStudioPage(cfg, db, tools.HomepageStudioPage{Page: "index.html", HTML: string(raw)}, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	got, err := tools.LoadHomepageStudioPage(cfg, db, saved.SiteID, saved.Page)
	if err != nil || got.HTML != string(raw) || got.Version != saved.Version {
		t.Fatalf("editor persistence mismatch: %v", err)
	}
}
