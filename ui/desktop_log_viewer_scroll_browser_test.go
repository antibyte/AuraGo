package ui

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDesktopLogViewerWheelScrollBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(newPrecisionSmokeOrigin(t))
	defer page.MustClose()
	page.MustSetViewport(1100, 760, 1, false)
	css := string(mustReadUIFile(t, "css/desktop-app-log-viewer.css"))
	page.MustSetDocumentContent(`<!doctype html><html><head><style>
        * { box-sizing: border-box; }
        html, body { margin: 0; height: 100%; }
        #host { width: 920px; height: 640px; }
    ` + css + `</style></head><body><div id="host"></div></body></html>`)
	if err := page.AddScriptTag("", string(mustReadUIFile(t, "js/desktop/apps/log-viewer-filters.js"))); err != nil {
		t.Fatal(err)
	}
	if err := page.AddScriptTag("", string(mustReadUIFile(t, "js/desktop/apps/log-viewer-views.js"))); err != nil {
		t.Fatal(err)
	}
	if err := page.AddScriptTag("", string(mustReadUIFile(t, "js/desktop/apps/log-viewer.js"))); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`() => {
        window.EventSource = class { close() {} };
        const lines = Array.from({length:600}, (_, index) => ({
            line_no:index+1, level:'INFO', msg:'Log line '+(index+1), raw:'Log line '+(index+1)
        }));
        LogViewerApp.render(document.getElementById('host'), 'fixture', {
            t:key=>key,
            esc:value=>String(value),
            api:async url=>url.endsWith('/files')
                ? {files:[{name:'aurago.log', size:60000}], log_dir:'logs'}
                : {lines, eof_offset:60000}
        });
    }`)
	waitForJSBool(t, page, `() => {
        const scroller=document.querySelector('.vd-logviewer-scroller');
        return scroller && scroller.scrollHeight>scroller.clientHeight+1000 && scroller.scrollTop>1000;
    }`)
	scroller := page.MustElement(".vd-logviewer-scroller")
	scroller.MustHover()
	before := page.MustEval(`() => document.querySelector('.vd-logviewer-scroller').scrollTop`).Num()
	if err := page.Mouse.Scroll(0, -120, 1); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`() => new Promise(resolve=>setTimeout(resolve, 150))`)
	after := page.MustEval(`() => document.querySelector('.vd-logviewer-scroller').scrollTop`).Num()
	if after >= before || before-after > 500 {
		t.Fatalf("one wheel step should move up a short distance, got %.0f → %.0f", before, after)
	}
	if err := page.Mouse.Scroll(0, 120, 1); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`() => new Promise(resolve=>setTimeout(resolve, 150))`)
	returned := page.MustEval(`() => document.querySelector('.vd-logviewer-scroller').scrollTop`).Num()
	if returned <= after || returned-after > 500 {
		t.Fatalf("one wheel step should move down a short distance, got %.0f → %.0f", after, returned)
	}
}

func TestDesktopLogViewerWorkbenchBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(newPrecisionSmokeOrigin(t))
	defer page.MustClose()

	var errors []string
	page.MustEvalOnNewDocument(`() => {
		window.__lvErrors = [];
		window.addEventListener('error', (e) => window.__lvErrors.push(e.message || String(e.error || 'error')));
		window.addEventListener('unhandledrejection', (e) => window.__lvErrors.push(String(e.reason || 'rejection')));
		const origErr = console.error;
		console.error = function() {
			window.__lvErrors.push(Array.from(arguments).join(' '));
			return origErr.apply(this, arguments);
		};
	}`)

	materialsCSS := string(mustReadUIFile(t, "css/desktop-materials.css"))
	viewerCSS := string(mustReadUIFile(t, "css/desktop-app-log-viewer.css"))
	page.MustSetViewport(1200, 820, 1, false)
	page.MustSetDocumentContent(`<!doctype html><html><head><style>
		* { box-sizing: border-box; }
		html, body { margin: 0; height: 100%; font-family: system-ui, -apple-system, sans-serif; }
		.desktop-body { margin: 0; padding: 12px; display: flex; align-items: flex-start; justify-content: flex-start; height: 100%; background: #0c0f14; }
		.desktop-body[data-theme="standard"] { color-scheme: dark; --vd-text: #edf1f7; --vd-theme-muted: #9aa6b8; --vd-accent: #e95420; --vd-amber: #f59e0b; --vd-coral: #f97362; --vd-font-ui: system-ui, -apple-system, sans-serif; --ds-color-info-fg: #5aa9ff; --ds-color-warning-fg: #f2b84b; --ds-color-danger-fg: #ff7a72; --ds-color-success-fg: #4ad29c; --vd-theme-border: rgba(191,210,235,0.16); --vd-theme-app-bg: #12161d; --vd-theme-panel-bg: #1a212b; --vd-theme-chrome-bg: #1a2029; --vd-theme-control-bg: #222a35; }
		.desktop-body[data-theme="fruity"] { color-scheme: light; --vd-text: #192334; --vd-theme-muted: #526074; --vd-accent: #0a84ff; --vd-amber: #d97706; --vd-coral: #dc2626; --vd-font-ui: system-ui, -apple-system, sans-serif; --ds-color-info-fg: #0369a1; --ds-color-warning-fg: #b45309; --ds-color-danger-fg: #b91c1c; --ds-color-success-fg: #15803d; --vd-theme-border: rgba(40,52,76,0.18); --vd-theme-app-bg: #f6f7f9; --vd-theme-panel-bg: #ffffff; --vd-theme-chrome-bg: #f2f3f7; --vd-theme-control-bg: #f7f8fa; background: #dce2ec; }
		#host { width: 1080px; height: 700px; border: 1px solid rgba(128,128,128,0.28); border-radius: 10px; overflow: hidden; }
	` + materialsCSS + viewerCSS + `</style></head><body class="desktop-body" data-theme="standard" data-scheme="dark"><div id="host"></div></body></html>`)

	for _, script := range []string{
		"js/desktop/apps/log-viewer-filters.js",
		"js/desktop/apps/log-viewer-views.js",
		"js/desktop/apps/log-viewer.js",
	} {
		if err := page.AddScriptTag("", string(mustReadUIFile(t, script))); err != nil {
			t.Fatal(err)
		}
	}

	page.MustEval(`() => {
		localStorage.clear();
		window.__lvSources = [];
		window.__lvRequests = [];
		window.__lvCopied = [];
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText: async (text) => { window.__lvCopied.push(String(text)); } }
		});
		window.EventSource = class {
			constructor(url) {
				this.url = url;
				this.onopen = null;
				this.onmessage = null;
				this.onerror = null;
				this.closed = false;
				window.__lvSources.push(this);
			}
			close() { this.closed = true; }
		};
		const dict = {
			'desktop.app_log_viewer': 'Log Viewer',
			'desktop.close': 'Close',
			'desktop.bytes': '{{count}} B',
			'desktop.kib': '{{count}} KiB',
			'desktop.mib': '{{count}} MiB',
			'desktop.gib': '{{count}} GiB',
			'desktop.tib': '{{count}} TiB',
			'desktop.log_viewer_attr': 'Attributes',
			'desktop.log_viewer_autoscroll': 'Auto-scroll',
			'desktop.log_viewer_buffer_full': 'Buffer full ({{count}})',
			'desktop.log_viewer_clear': 'Clear',
			'desktop.log_viewer_clear_search': 'Clear search',
			'desktop.log_viewer_col_file': 'File',
			'desktop.log_viewer_col_level': 'Level',
			'desktop.log_viewer_col_message': 'Message',
			'desktop.log_viewer_col_time': 'Time',
			'desktop.log_viewer_context': 'Surrounding context',
			'desktop.log_viewer_copied': 'Copied',
			'desktop.log_viewer_copy_json': 'Copy JSON',
			'desktop.log_viewer_copy_raw': 'Copy raw',
			'desktop.log_viewer_copy_value': 'Copy value',
			'desktop.log_viewer_copy_visible': 'Copy visible lines',
			'desktop.log_viewer_details': 'Line details',
			'desktop.log_viewer_download': 'Download',
			'desktop.log_viewer_empty': 'No matching log lines',
			'desktop.log_viewer_files': 'Files',
			'desktop.log_viewer_filter_by_attr': 'Filter by {{key}}',
			'desktop.log_viewer_filter_files': 'Filter files…',
			'desktop.log_viewer_font_dec': 'Decrease font size',
			'desktop.log_viewer_font_inc': 'Increase font size',
			'desktop.log_viewer_font_reset': 'Reset font size',
			'desktop.log_viewer_font_size': 'Font size',
			'desktop.log_viewer_invalid_regex': 'Invalid regular expression',
			'desktop.log_viewer_jump_latest': 'Jump to latest',
			'desktop.log_viewer_level_debug': 'Debug',
			'desktop.log_viewer_level_error': 'Error',
			'desktop.log_viewer_level_info': 'Info',
			'desktop.log_viewer_level_solo_hint': 'Click to toggle, double-click to solo',
			'desktop.log_viewer_level_warn': 'Warn',
			'desktop.log_viewer_line': 'Line {{n}}',
			'desktop.log_viewer_line_truncated': 'Truncated',
			'desktop.log_viewer_lines_est': '~{{count}} lines',
			'desktop.log_viewer_live': 'Live',
			'desktop.log_viewer_loading': 'Loading logs…',
			'desktop.log_viewer_new_lines': '{{count}} new',
			'desktop.log_viewer_next_issue': 'Next issue',
			'desktop.log_viewer_next_line': 'Next line',
			'desktop.log_viewer_no_files': 'No log files in {{dir}}',
			'desktop.log_viewer_pause': 'Pause',
			'desktop.log_viewer_paused': 'Paused',
			'desktop.log_viewer_paused_queued': 'Paused ({{count}})',
			'desktop.log_viewer_prev_issue': 'Prev issue',
			'desktop.log_viewer_prev_line': 'Prev line',
			'desktop.log_viewer_raw_line': 'Raw line',
			'desktop.log_viewer_reconnect': 'Reconnect',
			'desktop.log_viewer_reconnecting': 'Reconnecting…',
			'desktop.log_viewer_refresh_files': 'Refresh files',
			'desktop.log_viewer_regex_help': 'Regex',
			'desktop.log_viewer_reset_filters': 'Reset filters',
			'desktop.log_viewer_resume': 'Resume',
			'desktop.log_viewer_search': 'Search logs',
			'desktop.log_viewer_search_mode': 'Search',
			'desktop.log_viewer_search_overflow': 'Showing first {{count}} matches',
			'desktop.log_viewer_select_file': 'Select a log file',
			'desktop.log_viewer_shortcut_clear': 'Clear view',
			'desktop.log_viewer_shortcut_close': 'Close drawer',
			'desktop.log_viewer_shortcut_issues': 'Warn / Error',
			'desktop.log_viewer_shortcut_jump': 'Top / bottom',
			'desktop.log_viewer_shortcut_nav': 'Select line',
			'desktop.log_viewer_shortcut_pause': 'Pause / resume',
			'desktop.log_viewer_shortcut_search': 'Search',
			'desktop.log_viewer_shortcut_wrap': 'Wrap',
			'desktop.log_viewer_shortcuts': 'Shortcuts',
			'desktop.log_viewer_status_lines': '{{count}} lines',
			'desktop.log_viewer_status_showing': '{{shown}} of {{total}} lines',
			'desktop.log_viewer_stream_error': 'Live tail disconnected',
			'desktop.log_viewer_tail_lines': 'Tail lines',
			'desktop.log_viewer_toggle_sidebar': 'Toggle sidebar',
			'desktop.log_viewer_truncated': 'Truncated; reloading',
			'desktop.log_viewer_whole_file': 'Whole file',
			'desktop.log_viewer_wrap': 'Wrap lines'
		};
		const t = (key, vars) => {
			let s = dict[key] || key;
			if (vars) Object.keys(vars).forEach((k) => { s = s.replaceAll('{{' + k + '}}', String(vars[k])); });
			return s;
		};
		const esc = (v) => String(v == null ? '' : v).replace(/[&<>'"]/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
		const lines = [
			{ line_no: 1, time: '2026-12-25T00:01:02.120Z', level: 'DEBUG', msg: 'Config cache loaded', attrs: { module: 'config', entries: '42' }, raw: 'time=2026-12-25T00:01:02.120Z level=DEBUG msg="Config cache loaded" module=config entries=42' },
			{ line_no: 2, time: '2026-12-25T00:01:03.400Z', level: 'INFO', msg: 'HTTP server listening on 8080', attrs: { module: 'server', port: '8080' }, raw: 'time=2026-12-25T00:01:03.400Z level=INFO msg="HTTP server listening on 8080" module=server port=8080' },
			{ line_no: 3, time: '2026-12-25T00:01:04.510Z', level: 'WARN', msg: 'Slow query detected', attrs: { module: 'memory', ms: '840', payload: '{"table":"vectors","rows":1200}' }, raw: 'time=2026-12-25T00:01:04.510Z level=WARN msg="Slow query detected" module=memory ms=840' },
			{ line_no: 4, time: '2026-12-25T00:01:05.780Z', level: 'ERROR', msg: 'Upstream timeout for worker', attrs: { module: 'llm', code: '504', req_id: 'abc-991' }, raw: 'time=2026-12-25T00:01:05.780Z level=ERROR msg="Upstream timeout for worker" module=llm code=504 req_id=abc-991' },
			{ line_no: 5, time: '', level: '', msg: '', raw: '127.0.0.1 - GET /api/desktop/apps 200' },
			{ line_no: 6, time: '2026-12-25T00:01:07.015Z', level: 'INFO', msg: 'Retrying upstream connection', attrs: { module: 'llm', attempt: '2' }, raw: 'time=2026-12-25T00:01:07.015Z level=INFO msg="Retrying upstream connection" module=llm attempt=2' }
		];
		const api = async (url) => {
			window.__lvRequests.push(url);
			if (url.endsWith('/files')) {
				return {
					log_dir: './log',
					files: [
						{ name: 'web_access.log', size: 12288, mtime: new Date(Date.now() - 120000).toISOString(), lines_est: 180 },
						{ name: 'aurago.log', size: 245760, mtime: new Date(Date.now() - 5000).toISOString(), lines_est: 2400 },
						{ name: 'worker.log', size: 4096, mtime: new Date(Date.now() - 3600000).toISOString(), lines_est: 52 },
						{ name: 'audit.log', size: 8192, mtime: new Date(Date.now() - 7200000).toISOString(), lines_est: 90 }
					]
				};
			}
			if (url.includes('/search?')) {
				return {
					limit: 400,
					overflow: true,
					matches: [{
						record: lines[3],
						before: [lines[2]],
						after: [lines[4]]
					}]
				};
			}
			return { lines, eof_offset: 1024 };
		};
		window.__lvRender = (readonly) => {
			LogViewerApp.render(document.getElementById('host'), 'lv-wb', { t, esc, api, readonly: !!readonly });
		};
		window.__lvRender(false);
	}`)

	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 6`)

	// Verify aurago.log pinned first & file filter visible with 4 files.
	firstFile := page.MustEval(`() => document.querySelector('.vd-logviewer-file')?.dataset.file || ''`).Str()
	if firstFile != "aurago.log" {
		t.Fatalf("expected aurago.log pinned first, got %q", firstFile)
	}
	if page.MustEval(`() => document.querySelector('[data-role="file-filter-wrap"]').hidden`).Bool() {
		t.Fatal("expected file filter input to be visible for 4 files")
	}

	// Open detail drawer on ERROR row (index 3) and capture wide dark screenshot.
	page.MustEval(`() => document.querySelectorAll('.vd-logviewer-row')[3].click()`)
	waitForJSBool(t, page, `() => !document.querySelector('.vd-logviewer').classList.contains('is-detail-closed')`)

	artifactDir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	saveShot := func(name string) {
		if artifactDir == "" {
			return
		}
		if err := os.MkdirAll(artifactDir, 0o755); err != nil {
			t.Fatalf("mkdir artifact dir: %v", err)
		}
		path := filepath.Join(artifactDir, name)
		data, err := page.Screenshot(false, nil)
		if err != nil {
			t.Fatalf("screenshot %s: %v", name, err)
		}
		if err := os.WriteFile(path, data, 0o644); err != nil {
			t.Fatalf("write %s: %v", name, err)
		}
	}
	saveShot("log-viewer-standard-dark-wide.png")

	// Search highlight + clear button.
	page.MustElement(`[data-role="search"]`).MustInput("timeout")
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-mark').length > 0 && document.querySelectorAll('.vd-logviewer-row').length === 1`)
	if page.MustEval(`() => document.querySelector('[data-role="search-clear"]').hidden`).Bool() {
		t.Fatal("expected search clear button visible while query is non-empty")
	}
	page.MustElement(`[data-role="search-clear"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 6`)

	// Invalid regex handling.
	page.MustEval(`() => {
		const rx = document.querySelector('[data-role="regex"]');
		rx.checked = true;
		rx.dispatchEvent(new Event('change'));
	}`)
	page.MustElement(`[data-role="search"]`).MustInput("[unclosed")
	waitForJSBool(t, page, `() => document.querySelector('[data-role="searchbox"]').classList.contains('is-invalid') && document.body.innerText.includes('Invalid regular expression')`)
	page.MustElement(`[data-role="reset-filters"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 6 && !document.querySelector('[data-role="searchbox"]').classList.contains('is-invalid')`)

	// Double-click solo level & reset.
	page.MustEval(`() => document.querySelector('[data-level="ERROR"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 1`)
	page.MustElement(`[data-role="reset-filters"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 6`)

	// Issue jump next/prev.
	page.MustElement(`[data-role="next-issue"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('[data-role="detail-line"]').textContent.includes('3')`)
	page.MustElement(`[data-role="next-issue"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('[data-role="detail-line"]').textContent.includes('4')`)
	page.MustElement(`[data-role="prev-issue"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('[data-role="detail-line"]').textContent.includes('3')`)

	// Attribute filter button, copy button feedback, and close detail.
	page.MustEval(`() => document.querySelector('.vd-logviewer-attr-actions button')?.click()`)
	waitForJSBool(t, page, `() => document.querySelector('[data-role="search"]').value.length > 0`)
	page.MustElement(`[data-role="reset-filters"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 6`)

	page.MustElement(`[data-role="copy"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('[data-role="copy"]').classList.contains('is-copied') && window.__lvCopied.length > 0`)
	page.MustElement(`[data-role="detail-close"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('.vd-logviewer').classList.contains('is-detail-closed')`)

	// Pause queues live SSE lines, resume flushes them.
	page.MustElement(`[data-role="pause"]`).MustClick()
	page.MustEval(`() => {
		const src = window.__lvSources[window.__lvSources.length - 1];
		src.onmessage({ data: JSON.stringify({ type: 'log_line', payload: { line_no: 7, level: 'INFO', msg: 'Queued line', raw: 'Queued line', offset: 1200 } }) });
	}`)
	waitForJSBool(t, page, `() => document.querySelector('[data-role="live"]').textContent.includes('1') && document.querySelectorAll('.vd-logviewer-row').length === 6`)
	page.MustElement(`[data-role="pause"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 7`)

	// Persistent stream error banner survives row renders and clears on reconnect.
	page.MustEval(`() => {
		const src = window.__lvSources[window.__lvSources.length - 1];
		src.onerror();
	}`)
	waitForJSBool(t, page, `() => !document.querySelector('[data-role="banner"]').hidden && !document.querySelector('[data-role="reconnect"]').hidden`)
	page.MustElement(`[data-role="font-inc"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('.vd-logviewer').style.getPropertyValue('--lv-font') === '13px' && !document.querySelector('[data-role="banner"]').hidden`)
	page.MustElement(`[data-role="reconnect"]`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('[data-role="banner"]').hidden`)

	// Tail selector requests ?lines=1000.
	page.MustEval(`() => {
		const tail = document.querySelector('[data-role="tail"]');
		tail.value = '1000';
		tail.dispatchEvent(new Event('change'));
	}`)
	waitForJSBool(t, page, `() => window.__lvRequests.some((u) => u.includes('lines=1000'))`)

	// Whole-file search shows surrounding context and overflow pill.
	page.MustEval(`() => {
		const whole = document.querySelector('[data-role="whole"]');
		whole.checked = true;
		whole.dispatchEvent(new Event('change'));
	}`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 1 && !document.querySelector('[data-role="status-mode"]').hidden`)
	page.MustEval(`() => document.querySelectorAll('.vd-logviewer-row')[0].click()`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-context-line').length === 3`)

	// Uncheck whole file and check light Fruity + narrow view screenshots.
	page.MustEval(`() => {
		const whole = document.querySelector('[data-role="whole"]');
		whole.checked = false;
		whole.dispatchEvent(new Event('change'));
		document.body.dataset.theme = 'fruity';
		document.body.dataset.scheme = 'light';
	}`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 6`)
	saveShot("log-viewer-fruity-light-wide.png")

	page.MustEval(`() => {
		const host = document.getElementById('host');
		host.style.width = '660px';
		host.style.height = '520px';
	}`)
	page.MustEval(`() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`)
	saveShot("log-viewer-fruity-light-narrow.png")

	// Readonly hides download.
	page.MustEval(`() => window.__lvRender(true)`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.vd-logviewer-row').length === 6`)
	if !page.MustEval(`() => document.querySelector('[data-role="download"]').hidden`).Bool() {
		t.Fatal("expected download button to be hidden in readonly mode")
	}

	rawErrors := page.MustEval(`() => window.__lvErrors`).Arr()
	for _, item := range rawErrors {
		errors = append(errors, item.Str())
	}
	if len(errors) > 0 {
		t.Fatalf("unexpected page/console errors: %s", fmt.Sprintf("[%s]", strings.Join(errors, "; ")))
	}
}
