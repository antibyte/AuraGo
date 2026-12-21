/* scripts/test-radar-ui.mjs - pure Node unit tests for RadarCore */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const sandbox = { window: undefined, globalThis: undefined, Math, Number, String, Array, Map, Set, Object, JSON, RegExp, parseInt };
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
const src = fs.readFileSync(new URL('../ui/js/desktop/apps/radar/radar-core.js', import.meta.url), 'utf8');
vm.runInNewContext(src, sandbox, { filename: 'radar-core.js' });
const Core = sandbox.RadarCore;
assert.ok(Core, 'RadarCore must attach to global scope');

const sampleHosts = [
    {
        host_key: 'mac:aa:bb:cc:00:00:01',
        ip: '192.168.178.1',
        mac: 'aa:bb:cc:00:00:01',
        vendor: 'AVM GmbH',
        display_name: 'fritz.box',
        category: 'router',
        is_gateway: true,
        reachable: true,
        rtt_avg_ms: 0.7,
        discovery_sources: ['arp', 'ping', 'upnp'],
        ports: [{ port: 80, protocol: 'tcp', service: 'http', http: { scheme: 'http', status_code: 200, title: 'FRITZ!Box' } }],
        security_notes: []
    },
    {
        host_key: 'self',
        ip: '192.168.178.10',
        display_name: 'aurago',
        category: 'server',
        is_self: true,
        reachable: true,
        rtt_avg_ms: 0.1,
        ports: [{ port: 8095, protocol: 'tcp', service: 'http' }],
        security_notes: []
    },
    {
        host_key: 'mac:aa:bb:cc:00:00:02',
        ip: '192.168.178.20',
        mac: 'aa:bb:cc:00:00:02',
        vendor: 'Synology',
        display_name: 'diskstation',
        category: 'nas',
        reachable: true,
        diff_status: 'changed',
        rtt_avg_ms: 2.4,
        discovery_sources: ['arp', 'mdns'],
        ports: [
            { port: 22, protocol: 'tcp', service: 'ssh', banner: 'OpenSSH_9.3' },
            { port: 5001, protocol: 'tcp', service: 'https', tls: { self_signed: true } }
        ],
        security_notes: [{ code: 'tls_self_signed', severity: 'warning', title: 'Self-signed TLS', detail: 'Verify cert', port: 5001 }]
    },
    {
        host_key: 'mac:aa:bb:cc:00:00:03',
        ip: '192.168.178.44',
        mac: 'aa:bb:cc:00:00:03',
        vendor: 'Espressif',
        display_name: 'shelly-plug',
        category: 'smarthome',
        reachable: true,
        diff_status: 'new',
        rtt_avg_ms: 14.5,
        discovery_sources: ['ping', 'mdns'],
        ports: [{ port: 80, protocol: 'tcp', service: 'http' }],
        security_notes: []
    },
    {
        host_key: 'mac:aa:bb:cc:00:00:04',
        ip: '192.168.178.99',
        mac: 'aa:bb:cc:00:00:04',
        display_name: '=CMD|calc',
        category: 'unknown',
        reachable: false,
        diff_status: 'offline',
        rtt_avg_ms: 0,
        ports: [],
        security_notes: []
    }
];

// 1. Latency ring monotonicity
assert.ok(Core.latencyToNormRadius(0.5) < Core.latencyToNormRadius(5));
assert.ok(Core.latencyToNormRadius(5) < Core.latencyToNormRadius(30));
assert.ok(Core.latencyToNormRadius(30) <= 0.91);

// 2. Scope placement (both latency & sectors)
for (const mode of ['latency', 'sectors']) {
    const pos = Core.computeScopePositions(sampleHosts, mode);
    assert.equal(pos.size, sampleHosts.length);
    const self = pos.get('self');
    assert.equal(self.x, 0);
    assert.equal(self.y, 0);
    for (const [k, p] of pos.entries()) {
        if (k === 'self') continue;
        const r = Math.hypot(p.x, p.y);
        assert.ok(r >= 0.13 && r <= 0.95, `radius out of range for ${k} (${mode}): ${r}`);
    }
}

// 3. Label de-collision keeps highest priority item
const visible = Core.decollideLabels([
    { key: 'low', x: 100, y: 100, w: 60, h: 14, priority: 10 },
    { key: 'high', x: 105, y: 100, w: 60, h: 14, priority: 100 },
    { key: 'far', x: 300, y: 100, w: 60, h: 14, priority: 5 }
], 400);
assert.equal(visible.has('high'), true);
assert.equal(visible.has('low'), false);
assert.equal(visible.has('far'), true);

// 4. Facets & search
assert.equal(Core.filterHosts(sampleHosts, '', 'new').length, 1);
assert.equal(Core.filterHosts(sampleHosts, '', 'changed').length, 1);
assert.equal(Core.filterHosts(sampleHosts, '', 'remote').length, 1);
assert.equal(Core.filterHosts(sampleHosts, '', 'iot').length, 1);
assert.equal(Core.filterHosts(sampleHosts, '', 'alerts').length, 1);
assert.equal(Core.filterHosts(sampleHosts, '', 'offline').length, 1);
assert.equal(Core.filterHosts(sampleHosts, '', 'web').length, 4);
assert.equal(Core.filterHosts(sampleHosts, 'synology openssh', 'all').length, 1);
assert.equal(Core.filterHosts(sampleHosts, 'category:nas', 'all').length, 1);
assert.equal(Core.filterHosts(sampleHosts, 'category:nas synology', 'all').length, 1);
assert.equal(Core.filterHosts(sampleHosts, 'category:router synology', 'all').length, 0);

const counts = Core.computeFacetCounts(sampleHosts);
assert.equal(counts.all, 5);
assert.equal(counts.infra, 3);
assert.equal(counts.unknown, 1);

// 5. Sorting
const byIp = Core.sortHosts(sampleHosts, 'ip', 'asc');
assert.equal(byIp[0].ip, '192.168.178.1');
assert.equal(byIp[byIp.length - 1].ip, '192.168.178.99');
const byPorts = Core.sortHosts(sampleHosts, 'ports', 'desc');
assert.equal(byPorts[0].host_key, 'mac:aa:bb:cc:00:00:02');

// 6. Safe Web URL validation
assert.equal(Core.firstWebUrl(sampleHosts[0]), 'http://192.168.178.1/');
assert.equal(Core.safeWebUrl(sampleHosts[2], { port: 5001, tls: {} }), 'https://192.168.178.20:5001/');
assert.equal(Core.safeWebUrl({ ip: 'javascript:alert(1)' }, { port: 80 }), '');
assert.equal(Core.safeWebUrl(sampleHosts[0], { port: 99999 }), '');

// 7. SVG glyph coverage
for (const cat of Core.CATEGORIES) {
    const svg = Core.categorySvg(cat, 16);
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), `invalid svg for ${cat}`);
}

// 8. Export builders & CSV formula injection neutralization
const run = { id: 'scan-1', mode: 'deep', subnet: '192.168.178.0/24', status: 'completed', summary: { total_open_ports: 4 }, hosts: sampleHosts };
const jsonOut = Core.buildJSONReport(run);
assert.equal(JSON.parse(jsonOut).id, 'scan-1');
const csvOut = Core.buildCSVReport(run);
assert.ok(csvOut.includes("'=CMD|calc"), 'CSV must neutralize leading = formula injection');
const mdOut = Core.buildMarkdownReport(run);
assert.ok(mdOut.includes('| 192.168.178.1 |'));
assert.ok(mdOut.includes('AuraGo Radar Report'));

// 9. HTML escaping
assert.equal(Core.escapeText('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');

console.log('OK: RadarCore UI unit tests passed.');
