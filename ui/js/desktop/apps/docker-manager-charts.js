/* Docker Manager charts: pure functions that return SVG or HTML strings for the live numbers (sparklines, gauges, byte and
   percent text). A classic script (window.DockerManagerCharts) with no DOM work at load, so that
   scripts/test-docker-manager-ui.mjs can run it in a Node vm. The cockpit charts (areaChart, areaHover, segments, meter) sit at the end. Nothing here knows a colour: the shapes carry classes and
   data-level attributes and docker-manager's stylesheet paints them from theme tokens. Unknown values (-1 from the
   server, NaN, null) are gaps in a sparkline and an en dash in text. */
(function () {
    'use strict';

    const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
    const DASH = '–';
    const known = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
    // null, undefined and blank strings are unknown, not zero (Number(null) is 0).
    const num = value => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    const round = value => Math.round(value * 100) / 100;
    const attr = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const fixed = (value, digits, lang) => {
        try { return value.toLocaleString(lang || undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }); } catch (error) { return value.toFixed(digits); }
    };

    // 1536 -> "1.5 KB"; 2147483648 -> "2.0 GB"; unknown or negative -> en dash. Two significant digits from 10 upwards.
    function bytes(n, lang) {
        let value = num(n);
        if (!known(value)) return DASH;
        let unit = 0;
        while (value >= 1024 && unit < UNITS.length - 1) { value /= 1024; unit += 1; }
        return (unit === 0 ? String(Math.round(value)) : fixed(value, value >= 10 ? 0 : 1, lang)) + ' ' + UNITS[unit];
    }

    // 0.03 -> "0%"; 3.2 -> "3.2%"; 42.4 -> "42%"; unknown (-1 from the server) -> en dash.
    function percent(n, lang) {
        const value = num(n);
        if (!known(value)) return DASH;
        if (value < 0.05) return '0%';
        return (value < 10 ? fixed(value, 1, lang) : fixed(Math.round(value), 0, lang)) + '%';
    }

    // One number per sample of a StatsPoint series ("cpu", "mem", ...); anything that is not a known number becomes null.
    const series = (points, key) => (Array.isArray(points) ? points : []).map(point => (point && known(point[key]) ? point[key] : null));

    // Bytes per second of a cumulative counter ("net_rx") between the last two points; 0 after a counter reset, null without two points.
    function rate(points, key) {
        const list = Array.isArray(points) ? points : [];
        if (list.length < 2) return null;
        const a = list[list.length - 2], b = list[list.length - 1];
        const seconds = (Number(b && b.t) - Number(a && a.t)) / 1000;
        if (!(seconds > 0) || !known(a[key]) || !known(b[key])) return null;
        return b[key] >= a[key] ? (b[key] - a[key]) / seconds : 0;
    }

    // An inline SVG polyline of `points` (numbers; null or negative = gap), right-aligned in a window of `window` slots (default:
    // as many as there are points) and scaled to `max` (default: the highest value). With a `label` the SVG is an image for
    // assistive technology; without it, it is decorative.
    function sparkline(points, o) {
        const opt = o || {}, width = Number(opt.width) || 80, height = Number(opt.height) || 20, margin = 1.5;
        const values = (Array.isArray(points) ? points : []).map(value => (known(value) ? value : null));
        const slots = Math.max(Number(opt.window) || values.length, values.length, 2), offset = slots - values.length;
        const present = values.filter(value => value !== null);
        let max = Number(opt.max);
        if (!(max > 0)) max = present.length ? Math.max.apply(null, present) : 0;
        if (!(max > 0)) max = 1;
        const x = index => round(margin + (offset + index) * (width - 2 * margin) / (slots - 1));
        const y = value => round(height - margin - Math.min(value, max) / max * (height - 2 * margin));
        const runs = [];
        let run = [];
        values.forEach((value, index) => {
            if (value === null) { if (run.length) runs.push(run); run = []; } else run.push([x(index), y(value)]);
        });
        if (run.length) runs.push(run);
        const base = round(height - margin);
        let line = '', area = '';
        for (const part of runs) {
            line += 'M' + part.map(point => point[0] + ' ' + point[1]).join('L') + (part.length === 1 ? 'L' + part[0][0] + ' ' + part[0][1] : '');
            if (part.length > 1) area += 'M' + part[0][0] + ' ' + base + 'L' + part.map(point => point[0] + ' ' + point[1]).join('L') + 'L' + part[part.length - 1][0] + ' ' + base + 'Z';
        }
        const label = String(opt.label || '');
        const head = '<svg class="dm-spark' + (runs.length ? '' : ' is-empty') + '" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" preserveAspectRatio="none" focusable="false"'
            + (label ? ' role="img" aria-label="' + attr(label) + '"' : ' aria-hidden="true"') + '>';
        if (!runs.length) return head + '<path class="dm-spark-base" d="M' + margin + ' ' + base + 'H' + (width - margin) + '"/></svg>';
        return head + (area ? '<path class="dm-spark-area" d="' + area + '"/>' : '') + '<path class="dm-spark-line" d="' + line + '"/></svg>';
    }

    // A labelled meter. `o.unit` is "percent" (value 0..100) or "bytes"; `o.text` replaces the generated value text. Without a
    // positive `max` (the Docker disk gauge: Docker's own usage has no ceiling) there is no bar, only label and value.
    // data-level is ok, warn (75 %), bad (90 %), plain (no ceiling) or none (unknown value).
    function gauge(value, max, o) {
        const opt = o || {}, label = String(opt.label || ''), lang = opt.lang;
        const v = known(num(value)) ? num(value) : NaN, m = Number(max), ceiling = m > 0 && Number.isFinite(m);
        const ratio = Number.isFinite(v) && ceiling ? Math.min(1, v / m) : 0;
        const level = !Number.isFinite(v) ? 'none' : !ceiling ? 'plain' : ratio >= 0.9 ? 'bad' : ratio >= 0.75 ? 'warn' : 'ok';
        let text = opt.text != null ? String(opt.text) : '';
        if (!text) {
            if (!Number.isFinite(v)) text = DASH;
            else if (opt.unit === 'percent') text = percent(v, lang);
            else if (opt.unit === 'bytes') text = bytes(v, lang) + (ceiling ? ' / ' + bytes(m, lang) : '');
            else text = fixed(v, 0, lang);
        }
        const head = '<div class="dm-gauge-head"><span class="dm-gauge-label">' + attr(label) + '</span><span class="dm-gauge-value">' + attr(text) + '</span></div>';
        const bar = ceiling && Number.isFinite(v)
            ? '<svg class="dm-gauge-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="dm-gauge-track" width="100" height="4"/><rect class="dm-gauge-fill" width="' + round(ratio * 100) + '" height="4"/></svg>'
            : '';
        const a11y = bar
            ? ' role="meter" aria-label="' + attr(label) + '" aria-valuemin="0" aria-valuemax="' + round(m) + '" aria-valuenow="' + round(v) + '" aria-valuetext="' + attr(text) + '"'
            : ' role="group" aria-label="' + attr(label + ': ' + text) + '"';
        return '<div class="dm-gauge" data-level="' + level + '"' + a11y + '>' + head + bar + '</div>';
    }

    // The two lines of a container's load cell (CPU, memory) for a StatsPoint series: the latest value as text next to a sparkline.
    // The CPU line scales to at least 10 %, so an idle container shows a flat line instead of noise. The window is as wide as the points
    // seen so far, at least 10 slots and at most 60 (the ring), so a young series fills the sparkline instead of hugging its right edge.
    // '' without points.
    function loadCell(points, o) {
        const opt = o || {}, list = Array.isArray(points) ? points : [];
        const last = list[list.length - 1];
        if (!last) return '';
        const cpu = series(list, 'cpu'), mem = series(list, 'mem');
        const cpuMax = Math.max(10, Math.max.apply(null, cpu.filter(value => value !== null).concat([0])));
        const line = (text, spark) => '<span class="dm-load-line"><span class="dm-load-val">' + attr(text) + '</span>' + spark + '</span>';
        const slots = opt.window || Math.min(60, Math.max(list.length, 10));
        return line(percent(last.cpu, opt.lang), sparkline(cpu, { width: 56, height: 16, max: cpuMax, window: slots }))
            + line(bytes(last.mem, opt.lang), sparkline(mem, { width: 56, height: 16, window: slots }));
    }

    // ---- cockpit charts ----------------------------------------------------------------------------------------------------------

    // The smallest "nice" ceiling (1, 2, 2.5, 5, 10 times a power of ten) that holds `value`.
    function niceMax(value) {
        if (!(value > 0)) return 1;
        const power = Math.pow(10, Math.floor(Math.log10(value))), unit = value / power;
        return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
    }
    const csv = list => list.map(value => (value === null ? '' : String(Math.round(value * 1000) / 1000))).join(',');
    const parseCsv = value => (typeof value === 'string' && value !== '' ? value.split(',').map(item => (item === '' ? null : Number(item))) : []);
    const cleanSeries = list => (Array.isArray(list) ? list : []).map(value => (known(num(value)) ? num(value) : null));

    // An area chart as an SVG string that scales with its box (viewBox, non-scaling strokes). `values` is the main series (a filled area with a
    // line); null, NaN and negative values are gaps. opts: width/height (the viewBox, default 240x72), window (slots; series are right aligned in
    // them, default as many as the longest series), max (the ceiling; default a nice number above the data, the limit and `floor`), floor (the
    // lowest ceiling, e.g. 10 so an idle CPU stays flat), limit (a dashed horizontal line, e.g. the memory limit, part of the scale), second
    // (a second series drawn as a dashed line, e.g. network out), grid (number of horizontal grid lines, default 3), series (cpu|mem|rx|tx|disk: the
    // colour comes from data-series in the stylesheet), label (the accessible name; without it the chart is decorative), times (one timestamp per
    // value, for the hover), unit (percent|bytes|rate, for the hover text). Everything the hover needs sits in data-* attributes
    // (data-values, data-second, data-times, data-slots, data-offset, data-max, data-limit, data-unit): see areaHover().
    function areaChart(values, o) {
        const opt = o || {}, width = Number(opt.width) || 240, height = Number(opt.height) || 72, margin = 2;
        const main = cleanSeries(values), second = cleanSeries(opt.second), times = Array.isArray(opt.times) ? opt.times.map(Number) : [];
        const limit = known(num(opt.limit)) && num(opt.limit) > 0 ? num(opt.limit) : null;
        const slots = Math.max(Number(opt.window) || 0, main.length, second.length, 2), offsetMain = slots - main.length, offsetSecond = slots - second.length;
        const present = main.concat(second).filter(value => value !== null);
        let max = Number(opt.max);
        if (!(max > 0)) max = niceMax(Math.max.apply(null, present.concat([Number(opt.floor) || 0, limit || 0])));
        // min: the value at the bottom edge (default 0). A chart that shows movement in a narrow band (memory) lifts it; the hover says so.
        const low = Number(opt.min) > 0 && Number(opt.min) < max ? Number(opt.min) : 0;
        const x = slot => round(margin + slot * (width - 2 * margin) / (slots - 1));
        const y = value => round(height - margin - Math.max(0, Math.min(value - low, max - low)) / (max - low) * (height - 2 * margin));
        const runsOf = (list, offset) => {
            const runs = [];
            let run = [];
            list.forEach((value, index) => { if (value === null) { if (run.length) runs.push(run); run = []; } else run.push([x(offset + index), y(value)]); });
            if (run.length) runs.push(run);
            return runs;
        };
        const lineOf = runs => runs.map(part => 'M' + part.map(point => point[0] + ' ' + point[1]).join('L') + (part.length === 1 ? 'L' + part[0][0] + ' ' + part[0][1] : '')).join('');
        const base = round(height - margin), runs = runsOf(main, offsetMain), runs2 = runsOf(second, offsetSecond);
        const area = runs.filter(part => part.length > 1).map(part => 'M' + part[0][0] + ' ' + base + 'L' + part.map(point => point[0] + ' ' + point[1]).join('L') + 'L' + part[part.length - 1][0] + ' ' + base + 'Z').join('');
        const gridCount = opt.grid === undefined ? 3 : Math.max(0, Math.min(8, Number(opt.grid) || 0));
        let grid = '';
        for (let i = 0; i <= gridCount; i += 1) { const gy = round(margin + i * (height - 2 * margin) / (gridCount + 1)); grid += 'M0 ' + gy + 'H' + width; }
        const label = String(opt.label || ''), series = ['cpu', 'mem', 'rx', 'tx', 'disk'].includes(opt.series) ? opt.series : '';
        const data = ' data-slots="' + slots + '" data-offset="' + offsetMain + '" data-offset2="' + offsetSecond + '" data-max="' + round(max) + '"' + (low > 0 ? ' data-min="' + round(low) + '"' : '') + ' data-values="' + csv(main) + '"'
            + (second.length ? ' data-second="' + csv(second) + '"' : '') + (times.length ? ' data-times="' + times.map(value => (Number.isFinite(value) ? Math.round(value) : '')).join(',') + '"' : '')
            + (limit !== null ? ' data-limit="' + round(limit) + '"' : '') + (opt.unit ? ' data-unit="' + attr(opt.unit) + '"' : '');
        return '<svg class="dm-area' + (runs.length || runs2.length ? '' : ' is-empty') + '"' + (series ? ' data-series="' + series + '"' : '') + data + ' viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" focusable="false"'
            + (label ? ' role="img" aria-label="' + attr(label) + '"' : ' aria-hidden="true"') + '>'
            + (gridCount ? '<path class="dm-area-grid" d="' + grid + '"/>' : '')
            + (limit !== null ? '<path class="dm-area-limit" d="M0 ' + y(limit) + 'H' + width + '"/>' : '')
            + (area ? '<path class="dm-area-fill" d="' + area + '"/>' : '')
            + (runs.length ? '<path class="dm-area-line" d="' + lineOf(runs) + '"/>' : '')
            + (runs2.length ? '<path class="dm-area-second" d="' + lineOf(runs2) + '"/>' : '')
            + '</svg>';
    }

    // What a hover crosshair shows. `data` is the dataset of an areaChart SVG (or an object with the same keys, strings), `fraction` the pointer
    // position across the chart (0 = left edge, 1 = right edge). -> {slot, x (0..1, where to draw the line), value, second, t, max, limit, unit};
    // value, second and t are null where the series has no sample at that slot.
    function areaHover(data, fraction) {
        const d = data || {}, slots = Math.max(2, Number(d.slots) || 2), at = Math.max(0, Math.min(1, Number(fraction) || 0));
        const slot = Math.round(at * (slots - 1)), values = parseCsv(d.values), second = parseCsv(d.second), times = parseCsv(d.times);
        const pick = (list, offset) => { const index = slot - (Number(offset) || 0); return index >= 0 && index < list.length && list[index] !== null && Number.isFinite(list[index]) ? list[index] : null; };
        const stamp = pick(times, d.offset);
        return { slot, x: slot / (slots - 1), value: pick(values, d.offset), second: pick(second, d.offset2), t: stamp, max: Number(d.max) || 0, min: Number(d.min) || 0, limit: d.limit === undefined ? null : Number(d.limit), unit: String(d.unit || '') };
    }

    // A stacked bar of parts (storage by kind) as an SVG, in steps of one hue (data-step 0..3 per part, in order). parts = [{id, value, label, text}];
    // opts: total (default the sum), label (accessible name), legend (true: a list with swatch, label and text under the bar), height (default 8).
    // Parts with no size are left out; the bar is only the track when nothing is known.
    function segments(parts, o) {
        const opt = o || {}, height = Number(opt.height) || 8, list = (Array.isArray(parts) ? parts : []).map((part, index) => ({ part, index, value: known(num(part && part.value)) ? num(part.value) : 0 }));
        const sum = list.reduce((total, item) => total + item.value, 0), total = Number(opt.total) > 0 ? Number(opt.total) : sum;
        let at = 0, rects = '';
        for (const item of list) {
            if (!(item.value > 0) || !(total > 0)) continue;
            const w = Math.max(0.6, item.value / total * 100);
            rects += '<rect class="dm-seg" data-seg="' + attr(item.part.id) + '" data-step="' + Math.min(3, item.index) + '" x="' + round(at) + '" y="0" width="' + round(Math.max(0.2, w - 0.4)) + '" height="' + height + '"/>';
            at += w;
        }
        const label = String(opt.label || '');
        const bar = '<svg class="dm-segs" viewBox="0 0 100 ' + height + '" preserveAspectRatio="none" focusable="false"' + (label ? ' role="img" aria-label="' + attr(label) + '"' : ' aria-hidden="true"') + '><rect class="dm-segs-track" width="100" height="' + height + '"/>' + rects + '</svg>';
        if (!opt.legend) return bar;
        return '<div class="dm-segs-wrap">' + bar + '<ul class="dm-segs-legend">' + list.map(item => '<li data-seg="' + attr(item.part.id) + '" data-step="' + Math.min(3, item.index) + '"><span class="dm-segs-swatch" aria-hidden="true"></span>'
            + '<span class="dm-segs-name">' + attr(item.part.label) + '</span><span class="dm-segs-val">' + attr(item.part.text) + '</span></li>').join('') + '</ul></div>';
    }

    // A thin horizontal meter (a host's CPU or memory, a volume's size next to the biggest one). value/max in the same unit; `max` <= 0 or an
    // unknown value gives an empty track without role. opts: label (accessible name), text (the value as text; default per unit), unit
    // (percent|bytes), lang. The fill carries data-heat 0..5 (one hue, darker = fuller), never a status colour.
    function meter(value, max, o) {
        const opt = o || {}, v = known(num(value)) ? num(value) : NaN, m = Number(max), ok = Number.isFinite(v) && m > 0;
        const ratio = ok ? Math.min(1, v / m) : 0, step = ratio < 0.05 ? 0 : ratio < 0.2 ? 1 : ratio < 0.4 ? 2 : ratio < 0.6 ? 3 : ratio < 0.8 ? 4 : 5;
        let text = opt.text != null ? String(opt.text) : '';
        if (!text) text = !Number.isFinite(v) ? DASH : opt.unit === 'bytes' ? bytes(v, opt.lang) : opt.unit === 'percent' ? percent(v, opt.lang) : fixed(v, 0, opt.lang);
        const label = String(opt.label || '');
        const a11y = ok ? ' role="meter" aria-label="' + attr(label) + '" aria-valuemin="0" aria-valuemax="' + round(m) + '" aria-valuenow="' + round(v) + '" aria-valuetext="' + attr(text) + '"' : '';
        return '<span class="dm-meter"' + a11y + '><svg class="dm-meter-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="dm-meter-track" width="100" height="6"/>'
            + (ok && ratio > 0 ? '<rect class="dm-meter-fill" data-heat="' + step + '" width="' + round(Math.max(Number(opt.minFill) || 1.5, ratio * 100)) + '" height="6"/>' : '') + '</svg></span>';
    }

    // The scale of a series that moves in a narrow band (memory): [min, max] with the low end lifted off zero, at least 6 % of the peak wide, so a
    // wiggle of 2 MB does not look like a mountain and a steady climb is not flattened. {} (the chart's own zero based scale) without values.
    function memoryScale(values) {
        const list = (Array.isArray(values) ? values : []).filter(value => known(value));
        if (!list.length) return {};
        const hi = Math.max.apply(null, list);
        let lo = Math.min.apply(null, list), top = hi;
        const span = hi - lo, minSpan = hi * 0.06;
        if (span < minSpan) { const mid = (hi + lo) / 2; lo = mid - minSpan / 2; top = mid + minSpan / 2; } else { const pad = span * 0.15; lo -= pad; top += pad; }
        return lo > 0 ? { min: lo, max: top } : { max: top };
    }

    // A small legend: items = [{line: 'solid'|'dashed', text}], each entry one nowrap line with a swatch that repeats the line style of the chart.
    function legend(items) {
        return (Array.isArray(items) ? items : []).map(item => '<span class="dm-leg" data-line="' + (item.line === 'dashed' ? 'dashed' : 'solid') + '"><i class="dm-leg-swatch" aria-hidden="true"></i><span class="dm-leg-text">' + attr(item.text) + '</span></span>').join('');
    }

    window.DockerManagerCharts = { legend, memoryScale, bytes, percent, series, rate, sparkline, gauge, loadCell, areaChart, areaHover, segments, meter, niceMax };
})();
