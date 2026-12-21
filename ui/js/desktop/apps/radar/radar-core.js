/* radar-core.js - pure logic, geometry, glyphs, filters, sorting, and exports for Radar */
(function (root) {
    'use strict';

    const CATEGORIES = [
        'router', 'server', 'nas', 'workstation', 'laptop', 'phone', 'tablet',
        'smart_tv', 'speaker', 'printer', 'camera', 'iot', 'smarthome',
        'console', 'network_switch', 'vm_container', 'unknown'
    ];

    // One hue per family, lightness steps inside it (see the legend of the Radar stage):
    // infrastructure amber, servers blue, computers cyan, mobile pink, media violet, things green, unknown slate.
    const CATEGORY_COLORS = {
        router: '#f59e0b',
        network_switch: '#d9780a',
        server: '#5b9bff',
        nas: '#3b7bf2',
        vm_container: '#2f5fd6',
        workstation: '#22d3ee',
        laptop: '#0ea5c2',
        phone: '#f472b6',
        tablet: '#e0469a',
        smart_tv: '#c58cfd',
        speaker: '#a56bf6',
        console: '#8855ec',
        iot: '#4ade80',
        smarthome: '#2fbf63',
        camera: '#1f9d4f',
        printer: '#86d99b',
        unknown: '#9aa7ba'
    };

    const CATEGORY_SVG_PATHS = {
        router: '<rect x="3" y="13" width="18" height="6" rx="2"/><circle cx="7" cy="16" r="1"/><circle cx="11" cy="16" r="1"/><path d="M8 13V9M16 13V9M10 6a4 4 0 0 1 4 0M7 4a8 8 0 0 1 10 0"/>',
        server: '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="18" height="7" rx="1.5"/><circle cx="7" cy="6.5" r="1"/><circle cx="7" cy="17.5" r="1"/><path d="M11 6.5h6M11 17.5h6"/>',
        nas: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h4"/><circle cx="16" cy="17" r="1"/>',
        workstation: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
        laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
        phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><circle cx="12" cy="18" r="1"/>',
        tablet: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="17.5" r="1"/>',
        smart_tv: '<rect x="2.5" y="5" width="19" height="12" rx="1.5"/><path d="M8 20h8"/>',
        speaker: '<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="8" r="1.5"/><circle cx="12" cy="14.5" r="3"/>',
        printer: '<path d="M7 8V3h10v5M5 17H3v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6h-2"/><rect x="7" y="14" width="10" height="7"/>',
        camera: '<path d="M3 8a2 2 0 0 1 2-2h10l3-2v12l-3-2H5a2 2 0 0 1-2-2Z"/><circle cx="9.5" cy="10" r="2.2"/>',
        iot: '<rect x="8" y="8" width="8" height="8" rx="1.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2"/>',
        smarthome: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10.5V20h14v-9.5"/><circle cx="12" cy="14" r="2"/>',
        console: '<path d="M6 10h12a3 3 0 0 1 2.8 4l-.8 3a2 2 0 0 1-3.3.9L14.5 16h-5l-2.2 1.9A2 2 0 0 1 4 17l-.8-3A3 3 0 0 1 6 10Z"/><path d="M7.5 13h2M8.5 12v2"/><circle cx="15.5" cy="12.5" r=".7"/><circle cx="17" cy="13.8" r=".7"/>',
        network_switch: '<rect x="2.5" y="8" width="19" height="8" rx="2"/><circle cx="6.5" cy="12" r="1"/><circle cx="10.2" cy="12" r="1"/><circle cx="13.9" cy="12" r="1"/><circle cx="17.6" cy="12" r="1"/>',
        vm_container: '<path d="M12 3 20 7.5v9L12 21 4 16.5v-9Z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
        unknown: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.8.8c0 1.7-2.3 2.1-2.3 3.7"/><circle cx="12" cy="17.3" r=".7"/>'
    };

    const SECTOR_GROUPS = [
        { id: 'infra', labelKey: 'cat_server', cats: ['router', 'network_switch', 'server', 'nas', 'vm_container'], startDeg: -90, endDeg: -10 },
        { id: 'compute', labelKey: 'cat_workstation', cats: ['workstation', 'laptop', 'printer'], startDeg: -10, endDeg: 65 },
        { id: 'mobile', labelKey: 'cat_phone', cats: ['phone', 'tablet'], startDeg: 65, endDeg: 120 },
        { id: 'media', labelKey: 'cat_smart_tv', cats: ['smart_tv', 'speaker', 'console'], startDeg: 120, endDeg: 185 },
        { id: 'iot', labelKey: 'cat_smarthome', cats: ['smarthome', 'iot', 'camera'], startDeg: 185, endDeg: 250 },
        { id: 'other', labelKey: 'cat_unknown', cats: ['unknown'], startDeg: 250, endDeg: 270 }
    ];

    const WEB_PORTS = new Set([80, 443, 8000, 8006, 8080, 8081, 8096, 8123, 8443, 8888, 9000, 9090, 9443, 32400, 5000, 5001, 3000]);
    const REMOTE_PORTS = new Set([22, 23, 3389, 5900, 5985, 5986]);

    // Own-property lookup: device-controlled ids such as "constructor" or "__proto__" must never reach Object.prototype members.
    function own(map, key, fallback) {
        return map && typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : fallback;
    }

    // A category id the app knows, else 'unknown'.
    function catKey(category) {
        return own(CATEGORY_COLORS, category, null) !== null ? category : 'unknown';
    }

    function catColor(category) {
        return CATEGORY_COLORS[catKey(category)];
    }

    // Identity helpers shared by scope, topology, views and the controller (DOM-free).
    function hostKey(h) {
        return (h && (h.host_key || h.ip)) || '';
    }

    function hostName(h) {
        return (h && (h.custom_label || h.display_name || h.ip)) || '';
    }

    function categorySvg(category, size) {
        const s = size || 16;
        const path = own(CATEGORY_SVG_PATHS, category, CATEGORY_SVG_PATHS.unknown);
        return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
    }

    function escapeText(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function hashString(str) {
        let h = 2166136261 >>> 0;
        const s = String(str || '');
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h >>> 0;
    }

    function latencyToNormRadius(rttMs) {
        if (!Number.isFinite(rttMs) || rttMs <= 0) return 0.56;
        // Logarithmic mapping: 0.2ms -> 0.16, 1ms -> 0.28, 5ms -> 0.48, 25ms -> 0.72, >=100ms -> 0.90
        const clamped = Math.max(0.2, Math.min(180, rttMs));
        const norm = (Math.log10(clamped) - Math.log10(0.2)) / (Math.log10(180) - Math.log10(0.2));
        return Math.max(0.16, Math.min(0.90, 0.16 + norm * 0.74));
    }

    function sectorForCategory(category) {
        for (let i = 0; i < SECTOR_GROUPS.length; i++) {
            if (SECTOR_GROUPS[i].cats.indexOf(category) >= 0) return SECTOR_GROUPS[i];
        }
        return SECTOR_GROUPS[SECTOR_GROUPS.length - 1];
    }

    function computeScopePositions(hosts, mode) {
        const list = Array.isArray(hosts) ? hosts : [];
        const out = new Map();
        const sectorBuckets = new Map();
        list.forEach(h => {
            if (h.is_self) return;
            const sec = sectorForCategory(h.category || 'unknown');
            if (!sectorBuckets.has(sec.id)) sectorBuckets.set(sec.id, []);
            sectorBuckets.get(sec.id).push(h);
        });

        list.forEach(h => {
            const key = h.host_key || h.ip;
            if (h.is_self) {
                out.set(key, { x: 0, y: 0, angle: 0, normR: 0 });
                return;
            }
            const seed = hashString(key || h.ip);
            let angle;
            let normR;
            if (mode === 'sectors') {
                const sec = sectorForCategory(h.category || 'unknown');
                const bucket = sectorBuckets.get(sec.id) || [h];
                const idx = bucket.indexOf(h);
                const frac = bucket.length > 1 ? (idx + 0.5) / bucket.length : 0.5;
                const deg = sec.startDeg + (sec.endDeg - sec.startDeg) * (0.1 + frac * 0.8);
                angle = (deg * Math.PI) / 180;
                normR = h.is_gateway ? 0.20 : (h.diff_status === 'offline' ? 0.90 : latencyToNormRadius(h.rtt_avg_ms));
            } else {
                angle = ((seed % 3600) / 3600) * Math.PI * 2;
                normR = h.is_gateway ? 0.20 : (h.diff_status === 'offline' ? 0.91 : latencyToNormRadius(h.rtt_avg_ms));
            }
            out.set(key, {
                x: Math.cos(angle) * normR,
                y: Math.sin(angle) * normR,
                angle,
                normR
            });
        });

        // Deterministic relaxation to prevent blips from sitting directly on top of one another.
        const movable = list.filter(h => !h.is_self).map(h => {
            const k = h.host_key || h.ip;
            return { key: k, pos: out.get(k) };
        });
        const minDist = 0.085;
        for (let iter = 0; iter < 8; iter++) {
            for (let i = 0; i < movable.length; i++) {
                for (let j = i + 1; j < movable.length; j++) {
                    const a = movable[i].pos;
                    const b = movable[j].pos;
                    let dx = b.x - a.x;
                    let dy = b.y - a.y;
                    let dist = Math.hypot(dx, dy);
                    if (dist < minDist) {
                        if (dist < 0.001) {
                            const ang = ((i * 7 + j * 13) % 36) * (Math.PI / 18);
                            dx = Math.cos(ang);
                            dy = Math.sin(ang);
                            dist = 1;
                        }
                        const push = (minDist - dist) * 0.5;
                        const nx = dx / dist;
                        const ny = dy / dist;
                        a.x -= nx * push;
                        a.y -= ny * push;
                        b.x += nx * push;
                        b.y += ny * push;
                    }
                }
            }
            movable.forEach(m => {
                const r = Math.hypot(m.pos.x, m.pos.y);
                if (r > 0.93) {
                    const s = 0.93 / r;
                    m.pos.x *= s;
                    m.pos.y *= s;
                } else if (r < 0.14) {
                    const s = r > 0.001 ? 0.14 / r : 1;
                    m.pos.x = r > 0.001 ? m.pos.x * s : 0.14;
                    m.pos.y = r > 0.001 ? m.pos.y * s : 0;
                }
                m.pos.normR = Math.hypot(m.pos.x, m.pos.y);
                m.pos.angle = Math.atan2(m.pos.y, m.pos.x);
            });
        }
        return out;
    }

    function hasWebPort(host) {
        return (host.ports || []).some(p => WEB_PORTS.has(p.port) || p.http || p.service === 'http' || p.service === 'https');
    }

    function hasRemotePort(host) {
        return (host.ports || []).some(p => REMOTE_PORTS.has(p.port) || p.service === 'ssh' || p.service === 'rdp' || p.service === 'vnc' || p.service === 'telnet');
    }

    function hasAlert(host) {
        return Array.isArray(host.security_notes) && host.security_notes.some(n => n.severity === 'critical' || n.severity === 'warning');
    }

    function highestSeverity(host) {
        const notes = host.security_notes || [];
        if (notes.some(n => n.severity === 'critical')) return 'critical';
        if (notes.some(n => n.severity === 'warning')) return 'warning';
        if (notes.length > 0) return 'info';
        return '';
    }

    function matchesFacet(host, facet) {
        switch (facet) {
            case 'all': return true;
            case 'new': return host.diff_status === 'new';
            case 'changed': return host.diff_status === 'changed';
            case 'web': return hasWebPort(host);
            case 'remote': return hasRemotePort(host);
            case 'iot': return host.category === 'iot' || host.category === 'smarthome' || host.category === 'camera';
            case 'infra': return host.category === 'server' || host.category === 'nas' || host.category === 'router' || host.category === 'network_switch' || host.category === 'vm_container';
            case 'alerts': return hasAlert(host);
            case 'unknown': return !host.category || host.category === 'unknown';
            case 'offline': return host.diff_status === 'offline' || !host.reachable;
            default: return true;
        }
    }

    function hostSearchBlob(host) {
        const parts = [
            host.display_name, host.custom_label, host.ip, host.mac, host.vendor,
            host.category, host.os_guess, host.os_family, host.notes,
            host.inventory_name, host.fritz_interface
        ];
        (host.ipv6s || []).forEach(v => parts.push(v));
        (host.hostnames || []).forEach(h => parts.push(h.value, h.source));
        (host.discovery_sources || []).forEach(s => parts.push(s));
        (host.ports || []).forEach(p => {
            parts.push(String(p.port), p.protocol, p.service, p.product, p.version, p.banner);
            if (p.http) parts.push(p.http.title, p.http.server, p.http.app_name);
            if (p.tls) parts.push(p.tls.subject_cn, p.tls.issuer);
        });
        (host.mdns_services || []).forEach(m => parts.push(m.instance, m.service_type, m.host));
        if (host.upnp) parts.push(host.upnp.friendly_name, host.upnp.manufacturer, host.upnp.model_name);
        if (host.smb) parts.push(host.smb.computer_name, host.smb.domain_name, host.smb.dns_computer);
        if (host.netbios) parts.push(host.netbios.name, host.netbios.workgroup);
        if (host.snmp) parts.push(host.snmp.sys_name, host.snmp.sys_descr);
        return parts.filter(Boolean).join(' ').toLowerCase();
    }

    function filterHosts(hosts, query, facet) {
        const list = Array.isArray(hosts) ? hosts : [];
        const q = String(query || '').trim().toLowerCase();
        const allTokens = q ? q.split(/\s+/).filter(Boolean) : [];
        // "category:<id>" tokens match the category exactly and combine with plain tokens.
        const cats = allTokens.filter(tok => tok.indexOf('category:') === 0).map(tok => tok.slice(9));
        const tokens = allTokens.filter(tok => tok.indexOf('category:') !== 0);
        const f = facet || 'all';
        return list.filter(h => {
            if (!matchesFacet(h, f)) return false;
            if (cats.length && !cats.every(c => String(h.category || '').toLowerCase() === c)) return false;
            if (!tokens.length) return true;
            const blob = hostSearchBlob(h);
            return tokens.every(tok => blob.indexOf(tok) >= 0);
        });
    }

    function computeFacetCounts(hosts) {
        const list = Array.isArray(hosts) ? hosts : [];
        const counts = {
            all: list.length, new: 0, changed: 0, web: 0, remote: 0,
            iot: 0, infra: 0, alerts: 0, unknown: 0, offline: 0
        };
        const keys = Object.keys(counts);
        list.forEach(h => {
            keys.forEach(k => {
                if (k !== 'all' && matchesFacet(h, k)) counts[k]++;
            });
        });
        return counts;
    }

    function ipToSortNum(ip) {
        const parts = String(ip || '').split('.');
        if (parts.length !== 4) return 0xFFFFFFFF;
        return parts.reduce((acc, oct) => (acc * 256) + (parseInt(oct, 10) || 0), 0);
    }

    function sortHosts(hosts, sortKey, sortDir) {
        const dir = sortDir === 'desc' ? -1 : 1;
        return (Array.isArray(hosts) ? hosts : []).slice().sort((a, b) => {
            let cmp = 0;
            switch (sortKey) {
                case 'name':
                    cmp = String(a.display_name || a.ip).localeCompare(String(b.display_name || b.ip));
                    break;
                case 'mac':
                    cmp = String(a.mac || a.vendor || '').localeCompare(String(b.mac || b.vendor || ''));
                    break;
                case 'category':
                    cmp = String(a.category || 'unknown').localeCompare(String(b.category || 'unknown'));
                    break;
                case 'rtt':
                    cmp = (a.rtt_avg_ms || 99999) - (b.rtt_avg_ms || 99999);
                    break;
                case 'ports':
                    cmp = ((a.ports || []).length) - ((b.ports || []).length);
                    break;
                case 'status':
                    cmp = String(a.diff_status || '').localeCompare(String(b.diff_status || ''));
                    break;
                case 'ip':
                default:
                    cmp = ipToSortNum(a.ip) - ipToSortNum(b.ip);
                    break;
            }
            if (cmp === 0) cmp = ipToSortNum(a.ip) - ipToSortNum(b.ip);
            return cmp * dir;
        });
    }

    function safeWebUrl(host, portRec) {
        if (!host || !host.ip || !portRec) return '';
        const scheme = (portRec.http && (portRec.http.scheme === 'https' || portRec.http.scheme === 'http'))
            ? portRec.http.scheme
            : ((portRec.port === 443 || portRec.port === 8443 || portRec.port === 8006 || portRec.port === 9443 || portRec.port === 5001 || portRec.tls || portRec.service === 'https') ? 'https' : 'http');
        const port = Number(portRec.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return '';
        const ip = String(host.ip).trim();
        // Only dotted-quad IPv4 literals with every octet 0-255 are accepted (the scanner works on IPv4 subnets). IPv6 literals, host names and
        // anything with userinfo, ports or paths are rejected on purpose, so the URL can never point somewhere the scan did not find a device.
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
        if (!m || m.slice(1).some(o => Number(o) > 255)) return '';
        const isDefault = (scheme === 'http' && port === 80) || (scheme === 'https' && port === 443);
        return scheme + '://' + ip + (isDefault ? '' : ':' + port) + '/';
    }

    function firstWebUrl(host) {
        const ports = (host && host.ports) || [];
        const preferred = ports.find(p => p.http) || ports.find(p => WEB_PORTS.has(p.port));
        return preferred ? safeWebUrl(host, preferred) : '';
    }

    function csvCell(value) {
        let s = String(value == null ? '' : value);
        // Formula injection neutralization for spreadsheet exports.
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
        return s;
    }

    function buildJSONReport(run) {
        return JSON.stringify(run || {}, null, 2) + '\n';
    }

    function buildCSVReport(run) {
        const headers = ['ip', 'display_name', 'mac', 'vendor', 'category', 'os_guess', 'rtt_avg_ms', 'open_ports', 'sources', 'status', 'alerts'];
        const rows = [headers.join(',')];
        ((run && run.hosts) || []).forEach(h => {
            const ports = (h.ports || []).map(p => p.port + '/' + (p.protocol || 'tcp') + (p.service ? ':' + p.service : '')).join(' ');
            const sources = (h.discovery_sources || []).join(' ');
            const alerts = (h.security_notes || []).map(n => n.code).join(' ');
            rows.push([
                h.ip, h.display_name, h.mac, h.vendor, h.category, h.os_guess,
                h.rtt_avg_ms ? h.rtt_avg_ms.toFixed(2) : '', ports, sources,
                h.diff_status || (h.reachable ? 'online' : 'offline'), alerts
            ].map(csvCell).join(','));
        });
        return rows.join('\n') + '\n';
    }

    // Device-controlled text in a Markdown cell: control characters and line breaks collapse to one space and every Markdown
    // metacharacter is backslash-escaped, so a name like "[x](http://evil/)" or "![x](http://evil/t.png)" stays plain text.
    function mdCell(value) {
        return String(value == null ? '' : value)
            .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ')
            .replace(/[\\`*_\[\]()<>!#|&~]/g, ch => '\\' + ch)
            .trim();
    }

    function buildMarkdownReport(run) {
        const r = run || {};
        const lines = [
            '# AuraGo Radar Report',
            '',
            '- **Scan ID:** ' + (mdCell(r.id) || '-'),
            '- **Mode:** ' + (mdCell(r.mode) || '-'),
            '- **Subnet:** ' + (mdCell(r.subnet) || '-'),
            '- **Status:** ' + (mdCell(r.status) || '-'),
            '- **Devices:** ' + ((r.hosts && r.hosts.length) || 0),
            '- **Open Ports:** ' + ((r.summary && r.summary.total_open_ports) || 0),
            '',
            '| IP | Name | MAC / Vendor | Category | Latency | Open Ports | Status |',
            '| --- | --- | --- | --- | --- | --- | --- |'
        ];
        (r.hosts || []).forEach(h => {
            const clean = mdCell;
            const ports = (h.ports || []).map(p => p.port + '/' + (p.protocol || 'tcp')).join(', ') || '-';
            const macVendor = [h.mac, h.vendor].filter(Boolean).join(' ') || '-';
            const rtt = h.rtt_avg_ms ? h.rtt_avg_ms.toFixed(1) + ' ms' : '-';
            lines.push('| ' + [
                clean(h.ip), clean(h.display_name), clean(macVendor),
                clean(h.category), clean(rtt), clean(ports),
                clean(h.diff_status || (h.reachable ? 'online' : 'offline'))
            ].join(' | ') + ' |');
        });
        return lines.join('\n') + '\n';
    }

    function formatDuration(ms) {
        const total = Math.max(0, Math.round((ms || 0) / 1000));
        if (total < 60) return total + 's';
        return Math.floor(total / 60) + 'm ' + String(total % 60).padStart(2, '0') + 's';
    }

    const RadarCore = {
        CATEGORIES,
        CATEGORY_COLORS,
        SECTOR_GROUPS,
        WEB_PORTS,
        REMOTE_PORTS,
        categorySvg,
        escapeText,
        own,
        catKey,
        catColor,
        hostKey,
        hostName,
        ipToSortNum,
        mdCell,
        hashString,
        latencyToNormRadius,
        sectorForCategory,
        computeScopePositions,
        hasWebPort,
        hasRemotePort,
        hasAlert,
        highestSeverity,
        matchesFacet,
        filterHosts,
        computeFacetCounts,
        sortHosts,
        safeWebUrl,
        firstWebUrl,
        buildJSONReport,
        buildCSVReport,
        buildMarkdownReport,
        formatDuration
    };

    root.RadarCore = RadarCore;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = RadarCore;
    }
})(typeof window !== 'undefined' ? window : globalThis);
