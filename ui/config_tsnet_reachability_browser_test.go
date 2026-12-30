package ui

import "testing"

func TestTsNetStatusSeparatesListenerFromReachabilityBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOriginWith(t, "en", true, nil) + "/config#overview")
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card') && typeof cfgModal === 'function'`)
	page.MustSetViewport(1280, 800, 1, false)

	got := page.MustEval(`async () => {
		configData.tailscale = {enabled: true, tsnet: {enabled: true}};
		const original = window.fetch;
		const status = {
			running: true,
			serving_http: true,
			web_ui_url: 'https://aurago.tailnet.test',
			homepage_serving: true,
			homepage_url: 'https://homepage.tailnet.test',
			manifest_serving: true,
			manifest_url: 'https://manifest.tailnet.test',
			space_agent_serving: true,
			space_agent_url: 'https://space-agent.tailnet.test',
			nodes: {}
		};
		try {
			window.fetch = async (input, options) => {
				if (String(input) === '/api/tsnet/status') return new Response(JSON.stringify(status), {status: 200});
				if (String(input) === '/api/tailscale/status') return new Response(JSON.stringify({status: 'disabled'}), {status: 200});
				return original(input, options);
			};
			await selectSection('tailscale', {scrollBehavior: 'auto'});
			const waitFor = async predicate => {
				const deadline = Date.now() + 3000;
				while (!predicate() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
				return predicate();
			};
			const area = document.getElementById('tsnet-status-info');
			if (!await waitFor(() => !!document.getElementById('tsnet-link-reachability-note'))) return 'status links did not render';
			const note = document.getElementById('tsnet-link-reachability-note');
			if (!note || note.getAttribute('role') !== 'note') return 'missing reachability note';
			if (!note.textContent.includes(t('config.tailscale.tsnet_link_reachability_unverified'))) return 'note is not localized';
			for (const host of ['aurago.tailnet.test', 'homepage.tailnet.test', 'manifest.tailnet.test', 'space-agent.tailnet.test']) {
				if (!area.querySelector('a[href="https://' + host + '"]')) return 'link hidden: ' + host;
			}

			Object.assign(status, {
				serving_http: false,
				web_ui_url: '',
				expose_homepage: true,
				homepage_serving: false,
				homepage_url: '',
				expose_manifest: true,
				manifest_serving: false,
				manifest_url: '',
				expose_space_agent: true,
				space_agent_serving: false,
				space_agent_url: ''
			});
			const refresh = document.querySelector('#tsnet-status-area button[onclick="_tsnetRefreshStatus()"]');
			if (!refresh) return 'status refresh control missing';
			refresh.click();
			if (!await waitFor(() => !document.getElementById('tsnet-link-reachability-note'))) return 'missing URLs did not replace ready links';
			if (document.getElementById('tsnet-link-reachability-note')) return 'note shown without a link';
			if (area.querySelector('a.ts-link')) return 'link shown without listener and URL';
			for (const key of ['tsnet_homepage_pending_hint', 'tsnet_manifest_pending_hint', 'tsnet_space_agent_pending_hint']) {
				if (!area.textContent.includes(t('config.tailscale.' + key))) return 'pending hint missing: ' + key;
			}
			return 'ok';
		} finally {
			window.fetch = original;
		}
	}`)
	if got.String() != "ok" {
		t.Fatalf("Tailscale link readiness: %s", got.String())
	}
}
