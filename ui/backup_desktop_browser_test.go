package ui

import (
	"os"
	"path/filepath"
	"testing"
)

// Fake answers of the backup API (desktop files), installed in the page before the section renders.
const backupDesktopFakeAPI = `() => {
	const real = window.fetch.bind(window);
	const json = (body, status, headers) => new Response(JSON.stringify(body), {status: status || 200, headers: Object.assign({'Content-Type': 'application/json'}, headers || {})});
	const skipped = [];
	for (let i = 1; i <= 7; i++) skipped.push({path: 'Documents/Urlaub 2025/Familienfilm-' + i + '.mkv', reason: 'too_large', size: 2e8});
	skipped.push({path: 'Documents/zugang.env', reason: 'secret_no_password', size: 90});
	window.__backup = {
		create: 'partial', importAnswer: 'ok', payload: null,
		estimate: () => json({available: true, files: 1240, bytes: 734003200, fits_bytes: 734003200}),
		status: {pending: false},
		desktop: {files: 12, bytes: 3456, new: 3, replaced: 2, unchanged: 7, projects: 1, ignored: 0,
			skipped: [{path: 'Documents/Verknüpfung', reason: 'link', size: 0}], skipped_counts: {link: 1}}
	};
	window.fetch = async (url, options) => {
		const state = window.__backup;
		const path = String(url);
		if (path === '/api/backup/estimate') return state.estimate();
		if (path.startsWith('/api/backup/report')) return json({id: 'r1', skipped: state.create === 'partial' ? skipped : [],
			skipped_counts: state.create === 'partial' ? {too_large: 7, secret_no_password: 1} : {}, omitted: {trash: 3, caches: 120}});
		if (path === '/api/backup/create') {
			state.payload = JSON.parse(options.body);
			if (state.create === 'busy') return json({error: 'backup_busy', message: 'Servertext'}, 409);
			if (state.create === 'space') return json({error: 'backup_no_space', message: 'Servertext', needed_bytes: 3 * 1073741824}, 507);
			const headers = {'Content-Disposition': 'attachment; filename="aurago-2026-12-31.ago"', 'X-AuraGo-Backup-Report': 'r1'};
			if (state.create === 'partial') headers['X-AuraGo-Backup-Skipped'] = '8';
			return new Response('archive', {headers: headers});
		}
		if (path === '/api/backup/import') {
			if (state.importAnswer === 'network') throw new TypeError('Failed to fetch');
			return json({status: 'ok', restart_required: true, desktop: state.desktop, warning_codes: ['desktop_files_missing']});
		}
		if (path === '/api/backup/restore-status') return json(state.status);
		return real(url, options);
	};
	window.showConfirm = async () => true;
}`

func TestBackupDesktopBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOriginWith(t, "de", true, nil) + "/config#overview")
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card') && typeof cfgModal === 'function'`)
	page.MustSetViewport(1280, 1400, 1, false)
	page.MustEval(backupDesktopFakeAPI)

	open := func() {
		page.MustEval(`async () => { await selectSection('overview', {scrollBehavior:'auto', history:'replace'}); await selectSection('backup_restore', {scrollBehavior:'auto', history:'replace'}); }`)
		waitForJSBool(t, page, `() => !!document.getElementById('backup-opt-desktop')`)
	}
	check := func(name, expr string) {
		t.Helper()
		if !page.MustEval(expr).Bool() {
			t.Errorf("%s: %s", name, page.MustEval(`() => document.getElementById('content').innerText`).Str())
		}
	}
	shots := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	shoot := func(name string) {
		t.Helper()
		if shots == "" {
			return
		}
		if err := os.MkdirAll(shots, 0o755); err != nil {
			t.Fatal(err)
		}
		for _, variant := range []struct {
			theme, suffix string
			width, height int
		}{{"dark", "dark", 1280, 1400}, {"light", "light", 1280, 1400}, {"dark", "phone", 375, 2200}} {
			page.MustSetViewport(variant.width, variant.height, 1, variant.width == 375)
			page.MustEval(`theme => { document.documentElement.dataset.theme = theme; document.body.dataset.theme = theme; }`, variant.theme)
			waitForRenderedAnimations(t, page)
			check(name+" "+variant.suffix+" has no horizontal overflow", `() => { const c = document.getElementById('content'); return c.scrollWidth <= c.clientWidth + 1; }`)
			if err := os.WriteFile(filepath.Join(shots, name+"-"+variant.suffix+".png"), page.MustScreenshot(), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		page.MustSetViewport(1280, 1400, 1, false)
	}
	create := func(mode string) {
		t.Helper()
		page.MustEval(`async mode => { window.__backup.create = mode; await backupCreate(); }`, mode)
	}

	open()
	waitForJSBool(t, page, `() => !document.getElementById('backup-desktop-size').classList.contains('is-hidden')`)
	check("desktop switch is first and on", `() => {
		const toggle = document.querySelector('.backup-options-list .toggle');
		return toggle.id === 'backup-opt-desktop' && toggle.classList.contains('on') && toggle.getAttribute('aria-checked') === 'true'
			&& document.getElementById('backup-desktop-size').textContent.includes('700');
	}`)
	shoot("create")

	create("partial")
	check("partial backup warns with counts and names", `() => {
		const box = document.getElementById('backup-create-report');
		return window.__backup.payload.include_desktop === true && document.getElementById('backup-create-status').dataset.state === 'warning'
			&& box.textContent.includes(t('config.backup.left_out_too_large', {count: 7}))
			&& box.textContent.includes(t('config.backup.and_more', {count: 2}))
			&& box.textContent.includes('Familienfilm-5.mkv') && !box.textContent.includes('Familienfilm-6.mkv');
	}`)
	shoot("create-partial")

	create("full")
	check("complete backup stays a plain success", `() => document.getElementById('backup-create-status').dataset.state === 'success'
		&& !document.querySelector('#backup-create-report .backup-import-success-box')
		&& !!document.querySelector('#backup-create-report .backup-omitted-note')`)

	create("busy")
	check("busy uses the own text", `() => document.getElementById('backup-create-status').textContent.includes(t('config.backup.error_busy'))`)
	create("space")
	check("no space names the size", `() => document.getElementById('backup-create-status').textContent.includes('3 GB')`)

	importFile := `async answer => {
		window.__backup.importAnswer = answer;
		backupShowTab('import');
		const data = new DataTransfer();
		data.items.add(new File(['x'], 'alt.ago'));
		document.getElementById('backup-import-file').files = data.files;
		await backupImport();
	}`
	page.MustEval(importFile, "network")
	check("dropped upload names the running backup", `() => document.getElementById('backup-import-status').textContent.includes(t('config.backup.error_import_network'))`)
	page.MustEval(importFile, "ok")
	check("import result shows the desktop numbers and what is missing", `() => {
		const box = document.getElementById('backup-import-result').textContent;
		return document.getElementById('backup-import-status').dataset.state === 'warning'
			&& box.includes(t('config.backup.desktop_summary', {new: 3, replaced: 2, unchanged: 7}))
			&& box.includes(t('config.backup.left_out_link', {count: 1}))
			&& box.includes(t('config.backup.desktop_files_missing')) && !box.includes('HTTP 200');
	}`)
	shoot("import-result")

	page.MustEval(`() => {
		window.__backup.estimate = () => new Response('', {status: 404});
		window.__backup.status = {pending: false, last: {status: 'applied', applied_at: new Date().toISOString(), desktop: {
			new: 3, replaced: 2, unchanged: 7, projects_replaced: 1, moved_aside: 2,
			unknown_projects: ['my-clock', 'wetter', 'snake', 'radio', 'lampe', 'timer', 'quiz'],
			skipped: [{path: 'Apps/alt', reason: 'brand_new_reason', size: 0}], skipped_counts: {brand_new_reason: 1},
			kept_paths: ['/srv/aurago/desktop/.aurago-restore/20261231-120000-abcdef/old']}}};
	}`)
	open()
	waitForJSBool(t, page, `() => !!document.querySelector('.backup-desktop-status')`)
	check("restore status shows numbers, unknown projects and the kept folder", `() => {
		const box = document.getElementById('backup-restore-status').textContent;
		return box.includes(t('config.backup.desktop_projects_replaced', {count: 1})) && box.includes(t('config.backup.desktop_moved_aside', {count: 2})) && box.includes('lampe') && !box.includes('timer')
			&& box.includes(t('config.backup.and_more', {count: 2})) && box.includes(t('config.backup.left_out_other', {count: 1}))
			&& box.includes('/.aurago-restore/20261231-120000-abcdef/old');
	}`)
	check("size line stays hidden without the estimate route", `() => document.getElementById('backup-desktop-size').classList.contains('is-hidden')`)
	shoot("restore-status")
}
