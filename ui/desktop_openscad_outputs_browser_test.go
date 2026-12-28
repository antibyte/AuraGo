package ui

import (
	"fmt"
	"image"
	"image/png"
	"net/http"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
)

func TestDesktopOpenSCADOutputSelectionBrowser(t *testing.T) {
	page := desktopAuditBrowserWith(t, map[string]http.Handler{
		"/api/openscad/jobs/": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/api/openscad/jobs/oscad-preview01/files/model.png" {
				w.Header().Set("Content-Type", "image/png")
				_ = png.Encode(w, image.NewRGBA(image.Rect(0, 0, 2, 2)))
				return
			}
			w.Header().Set("Content-Type", "model/stl")
			fmt.Fprintln(w, "solid face\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid face")
		}),
	}, func(l *launcher.Launcher) { l.Set("enable-unsafe-swiftshader") }).CancelTimeout().Timeout(60 * time.Second)
	page.MustEval(`() => {
		window.eventsForOpenSCAD = new Map();
		window.AuraSSE = {on: (name, f) => eventsForOpenSCAD.set(name, f), off: name => eventsForOpenSCAD.delete(name)};
		window.open = url => { window.lastDownload = url; };
		const attach = AuraDesktopEmail.attach;
		AuraDesktopEmail.attach = (id, selector, options) => {
			window.outputMail = options;
			return attach(id, selector, options);
		};
		AuraDesktopEmail.files = files => files;
		auditTest.openApp('openscad');
	}`)
	page.MustWait(`() => eventsForOpenSCAD.has('openscad_result')`)
	if !page.MustEval(`() => {
		const b = document.querySelector('[data-oscad-render]');
		return b.getAttribute('aria-label') === b.title && b.title.includes('Ctrl+Enter') &&
			b.getAttribute('aria-keyshortcuts') === 'Control+Enter Meta+Enter';
	}`).Bool() {
		t.Error("toolbar render action must be distinguishable from the render mode")
	}
	page.MustEval(`() => {
		const output = (id, format) => {
			const name = 'model.' + format, url = '/api/openscad/jobs/oscad-' + id + '/files/' + name;
			return { name, format, preview_url: url, download_url: url + '?download=1', size: 128 };
		};
		window.testOutputs = [output('preview01', 'png'), output('render001', 'stl'), output('render002', 'stl'),
			{ name: 'other.stl', format: 'stl', preview_url: '/outside-the-job', download_url: '/outside-the-job' }];
		eventsForOpenSCAD.get('openscad_result')({ job_id: 'oscad-preview01', files: testOutputs });
	}`)
	page.MustWait(`() => !!document.querySelector('[data-oscad-preview-img]')?.naturalWidth`)
	for _, width := range []int{390, 430, 540, 570, 320, 1280} {
		page.MustSetViewport(width, 844, 1, false)
		page.MustWait(fmt.Sprintf(`() => innerWidth === %d`, width))
		if err := page.MustEval(`() => {
			const app = document.querySelector('.openscad-app');
			const buttons = [...app.querySelectorAll('.oscad-header-actions button')].filter(el => el.offsetWidth);
			for (const b of buttons) {
				b.focus();
				const {left, right, width, height} = b.getBoundingClientRect();
				if (left < -1 || right > innerWidth + 1 || app.scrollLeft || (innerWidth <= 560 && (width < 44 || height < 44)))
					return [b.title, left, right, width, height, app.scrollLeft].join(' ');
			}
			return buttons.length < 7 || app.scrollWidth > app.clientWidth + 1 ? 'header overflow or missing actions' : '';
		}`).Str(); err != "" {
			t.Errorf("header at %d px: %s", width, err)
		}
	}
	if !page.MustEval(`() => {
		const rows = [...document.querySelectorAll('.oscad-file')];
		const selectable = rows.map(r => r.querySelector('[data-oscad-file-preview]'));
		const download = rows.map(r => r.querySelector('[data-oscad-file-download]'));
		return selectable[0]?.getAttribute('aria-pressed') === 'true' && selectable[1] && selectable[2] && !selectable[3]
			&& !document.querySelector('[data-oscad-shading]').offsetWidth && download[3].disabled
			&& ['1/2', '2/2'].every((mark, i) => selectable[i+1].textContent.includes(mark)
				&& selectable[i+1].getAttribute('aria-label').includes(mark)
				&& download[i+1].getAttribute('aria-label').includes(mark))
			&& download.every((b, i) => b.getAttribute('aria-label')?.includes(testOutputs[i].name));
	}`).Bool() {
		t.Fatal("expected PNG first, file-specific downloads and trusted preview controls")
	}
	if !page.MustEval(`async () => {
		const options = outputMail();
		const stl = options.formats.filter(f => f.label.includes('model.stl'));
		if (options.formats.length !== 4 || stl.length !== 2 || stl[0].id === stl[1].id
			|| !stl[0].label.includes('1/2') || !stl[1].label.includes('2/2')) return false;
		const chosen = await options.createFiles(stl[1].id);
		return chosen.length === 1 && chosen[0].name === 'model.stl' && chosen[0].url === testOutputs[2].download_url;
	}`).Bool() {
		t.Fatal("email selection must offer safe outputs and attach only the selected namesake")
	}
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`() => {
		const row = document.querySelectorAll('.oscad-file')[2];
		row.querySelector('[data-oscad-file-download]').click();
		const preview = row.querySelector('[data-oscad-file-preview]');
		preview.focus();
		preview.click();
	}`)
	page.MustWait(`() => !!document.querySelector('[data-stl-viewer] canvas')`)
	if !page.MustEval(`() => {
		const shade = document.querySelector('[data-oscad-shading]'), label = shade.getAttribute('aria-label');
		const primary = document.querySelector('[data-oscad-download]');
		if (window.lastDownload !== testOutputs[2].download_url || document.activeElement.getAttribute('aria-pressed') !== 'true'
			|| shade.getAttribute('aria-pressed') !== 'false' || label !== window.fixtureWords['desktop.openscad.viewport_wireframe']
			|| !primary.getAttribute('aria-label')?.includes('model.stl · 2/2')) return false;
		primary.click();
		shade.click();
		return shade.getAttribute('aria-label') === label && shade.getAttribute('aria-pressed') === 'true'
			&& window.lastDownload === testOutputs[2].download_url && [...document.querySelectorAll('.oscad-viewport-toolbar button')].every(b => {
				const r = b.getBoundingClientRect();
				return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1;
			});
	}`).Bool() {
		t.Fatal("expected selected file download, visible STL tools, stable wireframe label and pressed state")
	}
	page.MustEval(`() => document.querySelector('[data-oscad-file-preview]').click()`)
	page.MustWait(`() => !!document.querySelector('[data-oscad-preview-img]')?.naturalWidth && !document.querySelector('[data-stl-viewer]')`)
}
