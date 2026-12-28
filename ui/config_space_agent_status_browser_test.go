package ui

import "testing"

func TestConfigSpaceAgentStatusBrowser(t *testing.T) {
	page := feedbackPage(t, `<button id="space-agent-status-btn">Status</button><span id="space-agent-result"></span>`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/space_agent.js"))); err != nil {
		t.Fatal(err)
	}
	evalFailures(t, page, `async () => {
		Object.assign(window.I18N, {
			'config.status.service_running': 'Dienst läuft',
			'config.status.service_starting': 'Dienst startet',
			'config.status.service_stopped': 'Dienst ist gestoppt',
			'config.status.off': 'Aus', 'config.status.unknown': 'Unbekannt'
		});
		const failures = [];
		for (const [status, message] of Object.entries({
			running:'Dienst läuft', starting:'Dienst startet', stopped:'Dienst ist gestoppt',
			disabled:'Aus', unknown:'Unbekannt'
		})) {
			window.fetch = async url => {
				if (url !== '/api/space-agent/status') throw new Error('unexpected request');
				return new Response(JSON.stringify({ status, message:'provider text' }));
			};
			const result = await spaceAgentStatus();
			const text = document.getElementById('space-agent-result').innerText.trim();
			if (result.state !== (status === 'running' ? 'success' : 'warning') || text !== message) {
				failures.push(status + ': ' + result.state + ' / ' + text);
			}
		}
		return JSON.stringify(failures);
	}`)
}
