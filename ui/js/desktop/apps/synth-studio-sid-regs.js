// SPDX-License-Identifier: MIT
// SID Studio, plan 3: register view and master oscilloscope (spec 5.8; plan 0 section 3g).
// One instance shows one SID chip:
// - three voice cards: note, frequency, pulse width, waveform bits, ADSR and a gate LED;
// - a filter card: cutoff, resonance, mode, routing and volume;
// - one oscilloscope fed by the host's AnalyserNode (fftSize 2048).
// Values come from the snapshot's regs (32 bytes per SID, SID 1 at offset 0; plan 0 3a). There are no
// per-voice scopes (spec 15). editorTab(v) registers the editor's "regs" drawer tab; the Player
// (plan 4) creates its own instance in [data-sd-pl-regs].
(function (root) {
  'use strict';

  const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const CLOCK_HZ = { 1: 985248, 2: 1022727 };   // PAL / NTSC (plan 0 3a, goat frame stepping)
  const BITS = [['tri', 0x10, 'sd_reg_tri'], ['saw', 0x20, 'sd_reg_saw'], ['pulse', 0x40, 'sd_reg_pulse'], ['noise', 0x80, 'sd_reg_noise'],
    ['test', 0x08, 'sd_reg_test'], ['ring', 0x04, 'sd_reg_ring'], ['sync', 0x02, 'sd_reg_sync'], ['gate', 0x01, 'sd_reg_gate']];
  const MODES = [['lp', 0x10, 'sd_reg_lp'], ['bp', 0x20, 'sd_reg_bp'], ['hp', 0x40, 'sd_reg_hp'], ['v3off', 0x80, 'sd_reg_v3off']];
  const IDLE_MS = 1500;
  const PEAK_LEVEL = 0.01;
  const hex = (n, width) => (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Note name of a frequency in Hz, GoatTracker style: 'C-0' is 16.35 Hz, as in the model's noteName.
  function noteOf(hz) {
    if (!(hz > 0)) return '';
    const n = Math.round(69 + 12 * Math.log2(hz / 440));
    if (n < 12 || n > 127) return '';
    return NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 1);
  }

  // Display values of one SID. regs is the snapshot's Uint8Array(96); sid is 0-based; clock is 1 (PAL) or 2 (NTSC).
  // Voice v starts at 7v: freq lo, freq hi, pulse lo, pulse hi (low nibble), control, AD, SR. Filter: $15-$18.
  function viewModel(regs, sid, clock) {
    const base = (sid | 0) * 32, r = (i) => regs[base + i] | 0;
    const clockHz = CLOCK_HZ[clock] || CLOCK_HZ[1];
    const voices = [0, 1, 2].map((v) => {
      const o = 7 * v, freq = r(o) | (r(o + 1) << 8), pw = r(o + 2) | ((r(o + 3) & 0x0f) << 8), ctl = r(o + 4);
      const hz = freq * clockHz / 16777216;
      return {
        note: noteOf(hz), hz: hz.toFixed(1), freq: '$' + hex(freq, 4), pw: '$' + hex(pw, 3), pwPct: String(Math.round(pw * 100 / 4095)),
        bits: BITS.filter((b) => ctl & b[1]).map((b) => b[0]), gate: !!(ctl & 1),
        adsr: [r(o + 5) >> 4, r(o + 5) & 15, r(o + 6) >> 4, r(o + 6) & 15].map((n) => hex(n, 1)).join(' ')
      };
    });
    const cutoff = (r(0x15) & 7) | (r(0x16) << 3), resFilt = r(0x17), modeVol = r(0x18);
    return {
      voices,
      filter: {
        cutoff: '$' + hex(cutoff, 3), res: hex(resFilt >> 4, 1), route: [1, 2, 4, 8].map((m) => !!(resFilt & m)),
        modes: MODES.filter((m) => m[0] !== 'v3off' && (modeVol & m[1])).map((m) => m[0]), v3off: !!(modeVol & 0x80)
      },
      volume: hex(modeVol & 15, 1)
    };
  }

  // The first rising zero crossing in the first half of the buffer, so the trace stands still.
  function trigger(buf) {
    const half = buf.length >> 1;
    for (let i = 1; i < half; i++) if (buf[i - 1] < 0 && buf[i] >= 0) return i;
    return 0;
  }

  function template(tr, esc, fmt) {
    let sids = '';
    for (let n = 0; n < 3; n++) {
      sids += '<button type="button" class="ss-sd-ins-btn" data-sd-reg-sid="' + n + '" aria-pressed="' + (n === 0) + '">' + esc(fmt('sd_reg_sid', { n: n + 1 })) + '</button>';
    }
    const dd = (name, key) => '<dt>' + esc(tr(key)) + '</dt><dd data-sd-reg-v="' + name + '">-</dd>';
    const bits = BITS.map((b) => '<span class="ss-sd-regs-bit" data-sd-reg-bit="' + b[0] + '">' + esc(tr(b[2])) + '</span>').join('');
    let cards = '';
    for (let v = 0; v < 3; v++) {
      cards += '<section class="ss-sd-regs-card" data-sd-reg-voice="' + v + '">'
        + '<h4><span class="ss-sd-regs-led" data-sd-reg-gate aria-hidden="true"></span>' + esc(fmt('sd_reg_voice', { n: v + 1 })) + '</h4><dl>'
        + dd('note', 'sd_reg_note') + dd('freq', 'sd_reg_freq') + dd('pw', 'sd_reg_pw')
        + '<dt>' + esc(tr('sd_reg_wave')) + '</dt><dd class="ss-sd-regs-bits">' + bits + '</dd>'
        + dd('adsr', 'sd_reg_adsr') + '</dl></section>';
    }
    const modes = MODES.map((m) => '<span class="ss-sd-regs-bit" data-sd-reg-mode="' + m[0] + '">' + esc(tr(m[2])) + '</span>').join('');
    const route = ['1', '2', '3', tr('sd_reg_ext')].map((label, i) => '<span class="ss-sd-regs-bit" data-sd-reg-route="' + i + '">' + esc(label) + '</span>').join('');
    cards += '<section class="ss-sd-regs-card is-filter" data-sd-reg-filter><h4>' + esc(tr('sd_reg_filter')) + '</h4><dl>'
      + dd('cutoff', 'sd_reg_cutoff') + dd('res', 'sd_reg_res')
      + '<dt>' + esc(tr('sd_reg_mode')) + '</dt><dd class="ss-sd-regs-bits">' + modes + '</dd>'
      + '<dt>' + esc(tr('sd_reg_route')) + '</dt><dd class="ss-sd-regs-bits">' + route + '</dd>'
      + dd('volume', 'sd_reg_volume') + '</dl></section>';
    return '<div class="ss-sd-regs-sids" role="group" aria-label="' + esc(tr('sd_reg_sids')) + '" data-sd-reg-sids hidden>' + sids + '</div>'
      + '<div class="ss-sd-regs-grid">' + cards + '</div>'
      + '<div class="ss-sd-regs-scopebox"><canvas class="ss-sd-regs-scope" data-sd-scope role="img" aria-label="' + esc(tr('sd_reg_scope')) + '"></canvas>'
      + '<span class="ss-sd-regs-idle" data-sd-reg-idle>' + esc(tr('sd_reg_idle')) + '</span></div>';
  }

  // create(container, {tr, esc, analyser}) -> {update, setSid, setSidCount, setAnalyser, refresh, dispose}.
  // analyser may be an AnalyserNode or a function returning one (or null).
  function create(container, opts) {
    const o = opts || {};
    const tr = typeof o.tr === 'function' ? o.tr : (k) => k;
    const esc = typeof o.esc === 'function' ? o.esc : escHtml;
    const fmt = (key, vars) => String(tr(key)).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
    const life = new AbortController();
    const texts = new Map();
    let source = o.analyser || null, regs = null, clock = 1, sid = 0, sidCount = 1;
    let dirty = false, raf = 0, lastActive = 0, disposed = false, scopeBuf = null, ro = null;

    const el = document.createElement('div');
    el.className = 'ss-sd-regs';
    el.setAttribute('data-sd-regs', '');
    el.innerHTML = template(tr, esc, fmt);
    container.appendChild(el);
    const q = (sel) => el.querySelector(sel);
    const scope = q('[data-sd-scope]'), idle = q('[data-sd-reg-idle]'), sidBox = q('[data-sd-reg-sids]');
    const cards = [0, 1, 2].map((v) => {
      const card = q('[data-sd-reg-voice="' + v + '"]'), bits = {};
      for (const b of BITS) bits[b[0]] = card.querySelector('[data-sd-reg-bit="' + b[0] + '"]');
      const val = (name) => card.querySelector('[data-sd-reg-v="' + name + '"]');
      return { gate: card.querySelector('[data-sd-reg-gate]'), note: val('note'), freq: val('freq'), pw: val('pw'), adsr: val('adsr'), bits };
    });
    const filter = { cutoff: q('[data-sd-reg-v="cutoff"]'), res: q('[data-sd-reg-v="res"]'), volume: q('[data-sd-reg-v="volume"]'), modes: {}, route: [] };
    for (const m of MODES) filter.modes[m[0]] = q('[data-sd-reg-mode="' + m[0] + '"]');
    for (let i = 0; i < 4; i++) filter.route.push(q('[data-sd-reg-route="' + i + '"]'));
    const put = (node, text) => { if (node && texts.get(node) !== text) { texts.set(node, text); node.textContent = text; } };
    const lit = (node, on) => { if (node) node.classList.toggle('is-on', !!on); };

    function paint() {
      dirty = false;
      if (!regs) return;
      const m = viewModel(regs, sid, clock);
      m.voices.forEach((vm, v) => {
        const c = cards[v];
        put(c.note, vm.note || '-');
        put(c.freq, fmt('sd_reg_freq_value', { freq: vm.freq, hz: vm.hz }));
        put(c.pw, fmt('sd_reg_pw_value', { pw: vm.pw, pct: vm.pwPct }));
        put(c.adsr, vm.adsr);
        lit(c.gate, vm.gate);
        for (const b of BITS) lit(c.bits[b[0]], vm.bits.indexOf(b[0]) >= 0);
      });
      put(filter.cutoff, m.filter.cutoff);
      put(filter.res, m.filter.res);
      put(filter.volume, m.volume);
      for (const mo of MODES) lit(filter.modes[mo[0]], mo[0] === 'v3off' ? m.filter.v3off : m.filter.modes.indexOf(mo[0]) >= 0);
      m.filter.route.forEach((on, i) => lit(filter.route[i], on));
    }

    function analyserNode() {
      try { return typeof source === 'function' ? source() : source; } catch (_) { return null; }
    }
    function drawScope(now) {
      const w = Math.max(1, scope.clientWidth), h = Math.max(1, scope.clientHeight), dpr = root.devicePixelRatio || 1;
      if (scope.width !== Math.round(w * dpr) || scope.height !== Math.round(h * dpr)) { scope.width = Math.round(w * dpr); scope.height = Math.round(h * dpr); }
      const g = scope.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const scopeColor = root.getComputedStyle(scope).color || '#86f3df';   // read per draw so a theme change shows at once
      g.globalAlpha = 0.35;
      g.fillStyle = scopeColor;
      g.fillRect(0, Math.floor(h / 2), w, 1);
      g.globalAlpha = 1;
      const an = analyserNode();
      if (!an || typeof an.getFloatTimeDomainData !== 'function') return;
      const n = an.fftSize || 2048;
      if (!scopeBuf || scopeBuf.length !== n) scopeBuf = new Float32Array(n);
      an.getFloatTimeDomainData(scopeBuf);
      const start = trigger(scopeBuf), span = Math.min(n - start, n >> 1);
      let peak = 0;
      g.strokeStyle = scopeColor;
      g.lineWidth = 1.5;
      g.beginPath();
      for (let x = 0; x < w; x++) {
        const s = scopeBuf[start + Math.floor((x / w) * span)] || 0;
        if (Math.abs(s) > peak) peak = Math.abs(s);
        const y = h / 2 - s * (h / 2) * 0.9;
        if (x) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
      if (peak > PEAK_LEVEL) lastActive = now;
    }
    function visible() { return el.isConnected && !el.closest('[hidden]'); }
    // One animation frame paints the values and the scope. The loop runs while snapshots or sound arrive
    // and stops when the view is hidden; update() and refresh() restart it.
    function tick() {
      raf = 0;
      if (disposed || !visible()) return;
      const now = root.performance.now();
      if (dirty) paint();
      drawScope(now);
      if (now - lastActive < IDLE_MS) raf = root.requestAnimationFrame(tick);
    }
    function kick() { if (!raf && !disposed) raf = root.requestAnimationFrame(tick); }

    function update(r, c) {
      if (disposed || !r || r.length < 32) return;
      regs = new Uint8Array(96);
      for (let i = 0; i < 96 && i < r.length; i++) regs[i] = r[i];
      clock = c === 2 ? 2 : 1;
      dirty = true;
      lastActive = root.performance.now();
      idle.hidden = true;
      kick();
    }
    function setSid(n) {
      sid = Math.max(0, Math.min(sidCount - 1, Number(n) | 0));
      for (const b of el.querySelectorAll('[data-sd-reg-sid]')) b.setAttribute('aria-pressed', String(Number(b.dataset.sdRegSid) === sid));
      dirty = !!regs;
      kick();
    }
    function setSidCount(n) {
      sidCount = Math.max(1, Math.min(3, (Number(n) | 0) || 1));
      sidBox.hidden = sidCount < 2;
      for (const b of el.querySelectorAll('[data-sd-reg-sid]')) b.hidden = Number(b.dataset.sdRegSid) >= sidCount;
      if (sid >= sidCount) setSid(0);
    }
    function refresh() { dirty = !!regs; kick(); }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) root.cancelAnimationFrame(raf);
      raf = 0;
      life.abort();
      if (ro) ro.disconnect();
      el.remove();
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sd-reg-sid]');
      if (b && !b.hidden) setSid(Number(b.dataset.sdRegSid));
    }, { signal: life.signal });
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => kick());
      ro.observe(scope);
    }
    kick();
    return { update, setSid, setSidCount, setAnalyser(a) { source = a || null; kick(); }, refresh, dispose };
  }

  // The editor's "regs" drawer tab: order 20 (plan 0 3g). The panel calls this hook once.
  function editorTab(v) {
    let inst = null, last = null, disposed = false;
    const offs = [];
    const analyser = () => { const live = v.live ? v.live('editor') : null; return live && live.analyser ? live.analyser : null; };
    v.drawer.addTab({
      id: 'regs', label: v.tr('sd_reg_tab'), order: 20,
      render(container) {
        if (inst) inst.dispose();
        inst = api.create(container, { tr: v.tr, esc: v.esc, analyser });
        inst.setSidCount(1);
        if (last) inst.update(last.regs, last.clock);
      },
      onShow() { if (inst && typeof inst.refresh === 'function') inst.refresh(); }
    });
    const off = v.on('snapshot', (snap, owner) => {
      if (owner !== 'editor' || !snap || !snap.regs) return;
      last = { regs: snap.regs, clock: snap.clock };
      if (inst) inst.update(snap.regs, snap.clock);
    });
    if (typeof off === 'function') offs.push(off);
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const f of offs.splice(0)) { try { f(); } catch (_) { /* already removed */ } }
      if (inst) inst.dispose();
      inst = null;
    }
    if (v.signal) v.signal.addEventListener('abort', dispose, { once: true });
    return { dispose };
  }

  const api = { create, editorTab, helpers: { noteOf, viewModel, trigger } };
  root.SynthStudioSidRegs = api;
})(typeof window !== 'undefined' ? window : globalThis);
