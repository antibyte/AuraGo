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
		await nsLoadStatus();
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
}
