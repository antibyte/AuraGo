package ui

import (
	"testing"
	"time"
)

func TestConfigNetworkSharesMissingRootIsReadOnlyBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(45 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustSetViewport(1280, 900, 1, false)

	page.MustEval(`async () => {
		const originalFetch = window.fetch;
		window.networkSharesStatus = {
			usable: true,
			reason_code: 'no_available_root',
			smb: {installed: true, running: true, configured: true, readable: true, writable: false, reason_code: 'no_available_root'},
			nfs: {installed: false, running: false, configured: false, readable: false, writable: false, reason_code: 'not_installed'}
		};
		window.networkSharesPermissions = {
			readonly: false, allow_create: true, allow_update: true, allow_delete: true,
			smb_enabled: true, nfs_enabled: false
		};
		window.networkSharesRequests = [];
		window.networkShares = [{id: 'fixture-share', name: 'Observed share', path: '/fixture/share', protocol: 'smb', mutable: true}];
		window.fetch = async (input, options = {}) => {
			const path = new URL(String(input), window.location.href).pathname;
			if (path === '/api/network-shares/status') {
				window.networkSharesRequests.push(path);
				return new Response(JSON.stringify({status: window.networkSharesStatus, permissions: window.networkSharesPermissions}), {
					status: 200, headers: {'Content-Type': 'application/json'}
				});
			}
			if (path === '/api/network-shares/reprobe' && options.method === 'POST') return Response.json({status: 'ok'});
			if (path === '/api/network-shares') {
				window.networkSharesRequests.push(path);
				return new Response(JSON.stringify({shares: window.networkShares}), {
					status: 200, headers: {'Content-Type': 'application/json'}
				});
			}
			return originalFetch(input, options);
		};
		configData.network_shares = {enabled: true, allowed_roots: [], readonly: false, allow_create: true, allow_update: true, allow_delete: true, smb: {enabled: true}, nfs: {enabled: false}};
		AuraConfigState.init(configData);
		resetDirtySnapshot();
		await selectSection('network_shares', {scrollBehavior: 'auto'});
	}`)
	waitForJSBool(t, page, `() => document.querySelector('#ns-runtime-banner')?.textContent.includes(t('config.network_shares.reason_no_roots'))`)

	if !page.MustEval(`() => {
		const banner = document.getElementById('ns-runtime-banner');
		const row = document.querySelector('#ns-share-table tr.cfgdev-device-row');
		const actions = row && row.querySelector('.cfgdev-cell-actions');
		const create = document.getElementById('ns-create-btn');
		nsOpenShareModal('');
		return banner.textContent.includes(t('config.network_shares.reason_no_roots')) &&
			!banner.textContent.includes(t('config.network_shares.status_ready')) &&
			window.networkSharesRequests.filter(path => path === '/api/network-shares').length === 1 &&
			!!row && row.textContent.includes('Observed share') && actions && actions.querySelectorAll('button').length === 0 &&
			create.disabled && !document.getElementById('ns-share-dialog');
	}`).Bool() {
		t.Fatal("a readable backend without an allowed root must retain inventory reads and block share mutations")
	}

	if !page.MustEval(`async () => {
		window.networkSharesStatus = {
			usable: true,
			reason_code: '',
			smb: {installed: true, running: true, configured: true, readable: true, writable: true, reason_code: ''},
			nfs: {installed: false, running: false, configured: false, readable: false, writable: false, reason_code: 'not_installed'}
		};
		window.networkSharesPermissions = {
			readonly: false, allow_create: true, allow_update: true, allow_delete: true,
			smb_enabled: true, nfs_enabled: false
		};
		configData.network_shares.allowed_roots = ['/fixture/allowed'];
		AuraConfigState.init(configData);
		resetDirtySnapshot();
		await nsReprobe();
		nsOpenShareModal('');
		const banner = document.getElementById('ns-runtime-banner');
		const row = document.querySelector('#ns-share-table tr.cfgdev-device-row');
		return banner.textContent.includes(t('config.network_shares.status_ready')) &&
			!document.getElementById('ns-create-btn').disabled &&
			window.networkSharesRequests.filter(path => path === '/api/network-shares').length === 2 &&
			row && row.querySelector('.cfgdev-cell-actions').querySelectorAll('button').length === 2 &&
			!!document.getElementById('ns-share-dialog');
	}`).Bool() {
		t.Fatal("a readable backend with an available root must restore permitted share actions")
	}
	if !page.MustEval(`async () => {
		closeModal('ns-share-dialog');
		const original = window.fetch;
		let release;
		window.fetch = (input, options) => String(input) === '/api/network-shares/reprobe'
			? new Promise(resolve => { release = () => resolve(Response.json({status: 'ok'})); }) : original(input, options);
		const create = document.getElementById('ns-create-btn');
		const actions = () => document.querySelectorAll('#ns-share-table button:not(:disabled)').length;
		const pending = nsReprobe();
		const locked = create.disabled && !actions();
		await nsLoadStatus();
		const stillLocked = create.disabled && !actions();
		release();
		await pending;
		window.fetch = original;
		return locked && stillLocked && !create.disabled && actions() === 2;
	}`).Bool() {
		t.Fatal("a simultaneous status refresh must not release share actions before the active probe finishes")
	}
	if !page.MustEval(`async () => {
		const original = window.fetch;
		let release;
		window.fetch = async (input, options) => {
			if (String(input) !== '/api/network-shares/status') return original(input, options);
			window.fetch = original;
			return new Promise(resolve => { release = () => resolve(Response.json({
				status: window.networkSharesStatus, permissions: window.networkSharesPermissions
			})); });
		};
		const pending = nsLoadStatus();
		const create = document.getElementById('ns-create-btn');
		const table = document.getElementById('ns-share-table');
		const locked = create.disabled && !table.querySelector('button');
		const previous = window.networkSharesStatus;
		window.networkSharesStatus = {usable: false, reason_code: 'not_installed'};
		await nsLoadStatus();
		window.networkSharesStatus = previous;
		release();
		await pending;
		return locked && create.disabled && !table.querySelector('button') &&
			!table.textContent.includes(t('config.network_shares.no_shares')) &&
			document.getElementById('ns-runtime-banner').textContent.includes(t('config.network_shares.reason_not_installed'));
	}`).Bool() {
		t.Fatal("late checks must not restore old grants, and an unavailable backend is not an empty inventory")
	}
	if !page.MustEval(`async () => {
		const original = window.fetch;
		let release;
		const started = new Promise(begin => {
			window.fetch = (input, options) => {
				if (String(input) !== '/api/network-shares/status') return original(input, options);
				if (release) return Promise.resolve(Response.json({status: 'error'}, {status: 503}));
				return new Promise(resolve => {
					release = () => resolve(Response.json({status: window.networkSharesStatus, permissions: window.networkSharesPermissions}));
					begin();
				});
			};
		});
		const pending = nsReprobe();
		await started;
		await nsLoadStatus();
		release();
		await pending;
		window.fetch = original;
		return document.getElementById('ns-runtime-banner').dataset.state === 'error' &&
			document.getElementById('ns-create-btn').disabled &&
			!document.querySelector('#ns-share-table button') &&
			!document.getElementById('ns-action-result').textContent.trim();
	}`).Bool() {
		t.Fatal("a superseded probe must not overwrite the latest failure with a success notice")
	}
	if !page.MustEval(`async () => {
		await nsLoadStatus();
		const protocols = document.getElementById('ns-protocol-status');
		const create = document.getElementById('ns-create-btn');
		if (!protocols.querySelector('table') || create.disabled) return false;
		const original = window.fetch;
		window.fetch = (input, options) => String(input) === '/api/network-shares/status'
			? Promise.resolve(Response.json({status: 'error'}, {status: 503})) : original(input, options);
		await nsReprobe();
		return !protocols.querySelector('table') && create.disabled &&
			!document.querySelector('#ns-share-table button') &&
			document.getElementById('ns-runtime-banner').dataset.state === 'error' &&
			!document.getElementById('ns-action-result').textContent.includes(t('config.network_shares.reprobe_ok'));
	}`).Bool() {
		t.Fatal("a failed refresh must clear prior protocol results, revoke stale actions and avoid a success notice")
	}
}

func TestConfigNetworkSharesListsSaveBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(45 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`async () => {
		const original = window.fetch;
		configData.network_shares = {
			enabled: true, readonly: true, allow_create: false, allow_update: false, allow_delete: false,
			allowed_roots: [], smb: {enabled: true, allow_guest: false, allowed_principals: []},
			nfs: {enabled: true, allowed_clients: []}
		};
		const stored = structuredClone(configData);
		window.nsPatches = [];
		window.fetch = async (input, options = {}) => {
			const path = new URL(String(input), location.href).pathname;
			if (path === '/api/network-shares/status') {
				const reason_code = stored.network_shares.allowed_roots.length ? 'not_installed' : 'no_available_root';
				return Response.json({status: {usable: false, reason_code}, permissions: {readonly: true}});
			}
			if (path !== '/api/config') return original(input, options);
			if (options.method !== 'PUT') return Response.json(stored);
			const patch = JSON.parse(options.body);
			window.nsPatches.push(patch);
			Object.assign(stored.network_shares, patch.network_shares);
			return Response.json({status: 'ok'});
		};
		AuraConfigState.init(configData);
		resetDirtySnapshot();
		await selectSection('network_shares', {scrollBehavior: 'auto'});
	}`)
	waitForJSBool(t, page, `() => document.querySelector('#ns-runtime-banner')?.textContent.includes(t('config.network_shares.reason_no_roots'))`)
	page.MustElement("#ns-new-network-shares-allowed-roots").MustInput("/fixture/first")
	page.MustElement(`button[data-ns-input="ns-new-network-shares-allowed-roots"]`).MustClick()
	if !page.MustEval(`() => !document.getElementById('btnSave').disabled &&
		JSON.stringify(AuraConfigState.buildPatch()) === '{"network_shares":{"allowed_roots":["/fixture/first"]}}'`).Bool() {
		t.Fatal("adding the first root must enable Save and patch only the new root list")
	}
	entry := page.MustElement(`input[data-ns-list="network_shares.allowed_roots"]`)
	entry.MustSelectAllText().MustInput("/fixture/one, two")
	page.MustElement("#btnSave").MustClick()
	waitForJSBool(t, page, `() => !configSaveInFlight && window.nsPatches.length === 1`)
	if !page.MustEval(`() => JSON.stringify(window.nsPatches[0]) === '{"network_shares":{"allowed_roots":["/fixture/one, two"]}}' &&
		!hasUnsavedConfigChanges() && document.getElementById('ns-create-btn').disabled`).Bool() {
		t.Fatal("one Save click after editing must keep a comma in the same root and preserve read-only access")
	}
	waitForJSBool(t, page, `() => document.querySelector('#ns-runtime-banner')?.textContent.includes(t('config.network_shares.reason_not_installed'))`)
	if !page.MustEval(`() => {
		for (const [suffix, value] of [['smb.allowed_principals', 'sample, user'], ['nfs.allowed_clients', '192.0.2.1']]) {
			const path = 'network_shares.' + suffix;
			const button = document.querySelector('button[data-ns-list="' + path + '"][data-ns-input]');
			document.getElementById(button.dataset.nsInput).value = value;
			button.click();
			if (AuraConfigState.dirtyPaths().join() !== path || JSON.stringify(AuraConfigState.get(path)) !== JSON.stringify([value])) return false;
			document.querySelector('button[data-ns-list="' + path + '"][data-ns-index]').click();
			if (hasUnsavedConfigChanges() || !document.getElementById('btnSave').disabled) return false;
		}
		return true;
	}`).Bool() {
		t.Fatal("adding and removing a principal or client must return to the saved policy")
	}
	page.MustElement(`button[data-ns-list="network_shares.allowed_roots"][data-ns-index]`).MustClick()
	page.MustElement("#btnSave").MustClick()
	waitForJSBool(t, page, `() => !configSaveInFlight && window.nsPatches.length === 2`)
	waitForJSBool(t, page, `() => document.querySelector('#ns-runtime-banner')?.textContent.includes(t('config.network_shares.reason_no_roots'))`)
	if !page.MustEval(`() => JSON.stringify(window.nsPatches[1]) === '{"network_shares":{"allowed_roots":[]}}' &&
		!hasUnsavedConfigChanges() && !document.querySelector('input[data-ns-list="network_shares.allowed_roots"]')`).Bool() {
		t.Fatal("removing the last root must send an empty list and refresh the runtime warning")
	}
}
