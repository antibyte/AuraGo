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
        // free, shape and icon need the free layout modules: the second run below covers them.
        for (const type of B.types.filter(t => !['free', 'shape', 'icon'].includes(t))) {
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
	saveStudioRendererPage(t, "editor.db", raw)
}

// A page that uses every new feature (free section with shapes, icons, an image behind another one, free button,
// burger navigation, gradients, masks, entrance and hover effects, theme tokens) must pass the server whitelist,
// the secret scanner and the scrubber unchanged.
func TestHomepageStudioPageRendererFreeSections(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node required for the Studio renderer")
	}
	command := exec.Command(node, "--input-type=commonjs", "-e", `
        const fs = require('node:fs'), assert = require('node:assert/strict');
        global.window = {};
        for (const f of ['icons', 'free', 'snap', 'style', 'blocks']) {
            Function(fs.readFileSync('../../ui/js/desktop/apps/homepage-studio-' + f + '.js', 'utf8'))();
        }
        const B = window.HomepageStudioBlocks, key = k => k;
        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvWAAAAAElFTkSuQmCC';
        const item = (type, d, extra) => Object.assign(B.makeBlock(type, key), { pad: 0, f: { d: d } }, extra || {});
        const page = B.newPage('service', key, 'de');
        const free = Object.assign(B.makeBlock('free', key), { w: 1120, h: { d: 700 }, bg: '@paper', anchor: 'frei',
            design: { elevation: 'soft', edgeShape: 'wave', opacity: 95 } });
        free.cols[0].push(
            item('image', [0, 300, 400, 260], { src: png, alt: 'Back', caption: '' }),
            item('shape', [0, 0, 1120, 260], { kind: 'blob', bg: '@accent', bleed: 'x', design: { fill2: '@ink', angle: 90, enter: 'fade' } }),
            item('shape', [520, 40, 160, 160], { kind: 'star', bg: '#ffcc00', rot: 12, name: 'Stern', group: 3 }),
            item('heading', [20, 40, 480, 80], { title: 'Frei & schoen', rot: -2, design: { weight: 700, font: 9, caps: true, enter: 'up', hover: 'grow', headingSize: 48, tabletSize: 36, mobileSize: 28 },
                f: { d: [20, 40, 480, 80], t: [20, 30, 680, 70], m: [0, 20, 350, 90] } }),
            item('button', [20, 150, 180, 52], { bg: '@ink', fg: '@paper', design: { elevation: 'medium', hover: 'lift' } }),
            item('icon', [700, 50, 48, 48], { icon: 'house', href: '#top', label: 'Start', fg: '@accent' }),
            item('icon', [760, 50, 48, 48], { icon: 'star', design: { opacity: 60 } }),
            item('image', [420, 300, 400, 260], { src: png, alt: 'Front', caption: 'Front', design: { filter: 'sepia', mask: 'circle', elevation: 'strong' } }),
            item('image', [900, 20, 200, 160], { art: 5, caption: '', design: { mask: 'blob' } }),
            item('image', [900, 200, 200, 80], { art: 2, caption: '' }),
            item('feature', [860, 300, 220, 260], { design: { glass: true, fill2: '#336699', hover: 'glow', enter: 'zoom' } }));
        page.blocks.splice(1, 0, free);
        page.blocks[0].design = { menu: 'burger', sticky: true, weight: 600 };
        page.blocks[0].menuLabel = 'Menu';
        page.blocks[2].design = { minH: 420, edgeShape: 'slant', filter: 'warm', mask: 'arch', font: 2, enter: 'right' };
        const html = B.serialize(page);
        assert.equal(B.serialize(B.parse(html)), html);
        assert.ok(html.includes('<details class="burger">') && html.includes('class="part free b1"') && html.includes('var(--accent)'));
        assert.ok(html.includes('alt="Front"') && html.includes('alt="Back"'));
        process.stdout.write(html);
    `)
	raw, err := command.CombinedOutput()
	if err != nil {
		t.Fatalf("render: %v: %.800s", err, raw)
	}
	saveStudioRendererPage(t, "free.db", raw)

	// The style element and style attributes must load nothing: no imports, no image functions, url() only for
	// embedded images, no CSS escapes. Our own masks (data: URLs) stay valid.
	page := string(raw)
	if !strings.Contains(page, "url(&quot;data:image/svg+xml,") || !strings.Contains(page, "<meta charset=\"utf-8\">") {
		t.Fatal("fixture lost its masks or charset")
	}
	inStyle := func(css string) string { return strings.Replace(page, "</style>", css+"</style>", 1) }
	inAttr := func(css string) string { return strings.Replace(page, "style=\"", "style=\""+css, 1) }
	accepted := map[string]string{
		"data url in style":     inStyle(".x{background:url( \"data:image/png;base64,AA\" )}"),
		"data url in attribute": inAttr("background:URL(data:image/svg+xml,%3Csvg%3E);"),
		"upper case charset":    strings.Replace(page, "charset=\"utf-8\"", "charset=\"UTF-8\"", 1),
	}
	for name, source := range accepted {
		if err := saveStudioRendererPageErr(t, "ok.db", []byte(source)); err != nil {
			t.Errorf("%s was rejected: %v", name, err)
		}
	}
	rejected := map[string]string{
		"import":             inStyle("@import url(https://evil.example/a.css);"),
		"import upper case":  inStyle("@IMPORT 'https://evil.example/a.css';"),
		"remote url":         inStyle(".x{background:url(https://evil.example/a.png)}"),
		"remote url quoted":  inStyle(".x{background:URL( 'https://evil.example/a.png' )}"),
		"relative url":       inStyle(".x{background:url(a.png)}"),
		"second url remote":  inStyle(".x{background:url(data:image/png;base64,AA),url(//evil.example/a.png)}"),
		"image-set":          inStyle(".x{background:image-set(\"https://evil.example/a.png\" 1x)}"),
		"prefixed image-set": inStyle(".x{background:-webkit-image-set(\"a\" 1x)}"),
		"image function":     inStyle(".x{background:image(\"https://evil.example/a.png\")}"),
		"cross-fade":         inStyle(".x{background:cross-fade(\"a\",\"b\",50%)}"),
		"src function":       inStyle(".x{background:src(\"https://evil.example/a.png\")}"),
		"escaped url":        inStyle(".x{background:u\\72l(https://evil.example/a.png)}"),
		"escaped import":     inStyle("@\\69mport 'a';"),
		"backslash in style": inStyle(".x{content:\"\\41\"}"),
		"remote url in attr": inAttr("background:url(https://evil.example/a.png);"),
		"quoted url in attr": inAttr("background:url(&quot;https://evil.example/a.png&quot;);"),
		"image-set in attr":  inAttr("background:image-set(&quot;a&quot; 1x);"),
		"backslash in attr":  inAttr("background:u\\72l(a);"),
		"charset other":      strings.Replace(page, "charset=\"utf-8\"", "charset=\"utf-7\"", 1),
		"charset empty":      strings.Replace(page, "charset=\"utf-8\"", "charset=\"\"", 1),
	}
	for name, source := range rejected {
		if source == page {
			t.Fatalf("%s: the mutation changed nothing", name)
		}
		if err := saveStudioRendererPageErr(t, "bad.db", []byte(source)); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func saveStudioRendererPageErr(t *testing.T, name string, raw []byte) error {
	t.Helper()
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), name))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	cfg := tools.HomepageConfig{WorkspacePath: t.TempDir(), Context: t.Context()}
	_, err = tools.SaveHomepageStudioPage(cfg, db, tools.HomepageStudioPage{Page: "index.html", HTML: string(raw)}, slog.Default())
	return err
}

func saveStudioRendererPage(t *testing.T, name string, raw []byte) {
	t.Helper()
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), name))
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
