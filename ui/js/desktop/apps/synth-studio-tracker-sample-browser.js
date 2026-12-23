// SPDX-License-Identifier: MIT
// Synth Studio Tracker, plan 3: the "Sample browser" drawer tab (spec 5.8) over the shipped ST-01..ST-10
// pack (ui/js/vendor/tracker/st/index.json + st-NN.bin, fetched lazily, one disk at a time). A click on
// a name previews the sample at its own rate, with its loop. "Use", or a drag onto a sample slot
// ([data-tk-sample]) or the sample editor waveform, puts it into that slot with its IFF loop points.
(function (root) {
  'use strict';

  const DRAG_MIME = 'application/x-aurago-tracker-sample';
  const shared = { index: null, bins: new Map() };   // one download per page, shared by every window

  function create(viewCtx, opts) {
      const { tr, esc } = viewCtx;
      const H = viewCtx.host, C = root.SynthStudioTrackerSampleCodecs;
      const life = new AbortController(), offs = [];
      let box = null, els = null, renderLife = null, disk = 0, filter = '', source = null, playing = '', token = 0, hot = null;
      const url = (name) => H.versioned(H.ASSETS.st + name);
      const slotNow = () => { const n = Number(viewCtx.selection.get().sample) | 0; return n >= 1 && n <= 31 ? n : 1; };

      function loadIndex() {
          if (!shared.index) {
              const p = fetch(url('index.json')).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
                  .then((j) => { if (!j || j.schema !== 1 || !Array.isArray(j.disks)) throw new Error('bad index.json'); return j; });
              shared.index = p;
              p.catch(() => { if (shared.index === p) shared.index = null; });
          }
          return shared.index;
      }
      function loadBin(d) {
          let p = shared.bins.get(d.file);
          if (!p) {
              p = fetch(url(d.file)).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
                  .then((buf) => { if (buf.byteLength !== d.bytes) throw new Error('size mismatch ' + d.file); return buf; });
              shared.bins.set(d.file, p);
              p.catch(() => { if (shared.bins.get(d.file) === p) shared.bins.delete(d.file); });
          }
          return p;
      }
      async function sampleAt(di, i) {
          const idx = await loadIndex();
          const d = idx.disks[di], s = d && d.samples[i];
          if (!s) throw new Error('no sample ' + di + ':' + i);
          const buf = await loadBin(d);
          return { name: s.name, pcm: new Int8Array(buf, s.offset, s.length), loopStart: s.loopStart, loopLength: s.loopLength, rate: s.rate };
      }

      function render(container) {
          if (renderLife) renderLife.abort();
          renderLife = new AbortController();
          const rs = { signal: renderLife.signal };
          box = container;
          box.innerHTML = '<div class="ss-tk-smpb">'
              + '<div class="ss-tk-smpb-head"><label>' + esc(tr('tk_smp_br_disk')) + ' <select class="ss-field" data-tk-smpb="disk"></select></label>'
              + '<input class="ss-field" type="search" spellcheck="false" placeholder="' + esc(tr('tk_smp_br_filter')) + '" aria-label="' + esc(tr('tk_smp_br_filter')) + '" data-tk-smpb="filter">'
              + '<span class="ss-tk-smpb-count" data-tk-smpb="count"></span></div>'
              + '<p class="ss-tk-smpb-hint">' + esc(tr('tk_smp_br_drag')) + '</p>'
              + '<ul class="ss-tk-smpb-list" data-tk-smpb="list"><li class="ss-tk-smpb-msg">' + esc(tr('tk_smp_br_loading')) + '</li></ul>'
              + '<p class="ss-tk-smpb-source">' + esc(tr('tk_smp_br_source')) + '</p></div>';
          els = {
              disk: box.querySelector('[data-tk-smpb="disk"]'), filter: box.querySelector('[data-tk-smpb="filter"]'),
              count: box.querySelector('[data-tk-smpb="count"]'), list: box.querySelector('[data-tk-smpb="list"]')
          };
          els.disk.addEventListener('change', () => { disk = Number(els.disk.value) | 0; stop(); renderList(); }, rs);
          els.filter.addEventListener('input', () => { filter = els.filter.value.trim().toLowerCase(); renderList(); }, rs);
          els.list.addEventListener('click', onClick, rs);
          els.list.addEventListener('dragstart', onDragStart, rs);
          renderList();
      }
      async function renderList() {
          if (!els) return;
          let idx;
          try { idx = await loadIndex(); }
          catch (_) { if (els) els.list.innerHTML = '<li class="ss-tk-smpb-msg">' + esc(tr('tk_smp_br_failed')) + '</li>'; return; }
          if (!els) return;
          if (els.disk.options.length !== idx.disks.length) els.disk.innerHTML = idx.disks.map((d, i) => '<option value="' + i + '">' + esc(d.id.toUpperCase()) + '</option>').join('');
          if (disk >= idx.disks.length) disk = 0;
          els.disk.value = String(disk);
          const d = idx.disks[disk];
          if (!d) return;
          const rows = [];
          d.samples.forEach((s, i) => {
              if (filter && !s.name.toLowerCase().includes(filter)) return;
              rows.push('<li class="ss-tk-smpb-item' + (playing === disk + ':' + i ? ' is-playing' : '') + '" draggable="true" data-tk-smpb-item="' + i + '">'
                  + '<button type="button" class="ss-tk-smpb-name" data-tk-smpb-act="play" title="' + esc(tr('tk_smp_br_preview')) + '">' + esc(s.name) + '</button>'
                  + '<span class="ss-tk-smpb-meta">' + esc(tr('tk_smp_bytes', { n: s.length })) + (s.loopLength > 2 ? ' · ' + esc(tr('tk_smp_loop')) : '') + '</span>'
                  + '<button type="button" class="ss-key is-mini ss-tk-smp-btn" data-tk-smpb-act="use" title="' + esc(tr('tk_smp_br_use_title')) + '">' + esc(tr('tk_smp_br_use')) + '</button></li>');
          });
          els.list.innerHTML = rows.join('');
          els.count.textContent = tr('tk_smp_br_count', { n: rows.length });
      }
      function onClick(e) {
          const b = e.target.closest('[data-tk-smpb-act]');
          const li = b && b.closest('[data-tk-smpb-item]');
          if (!li) return;
          const i = Number(li.dataset.tkSmpbItem);
          if (b.dataset.tkSmpbAct === 'play') play(disk, i);
          else use(disk, i, slotNow());
      }
      async function use(di, i, n) {
          try {
              const s = await sampleAt(di, i);
              const name = s.name.split('/').pop();
              opts.assign({ name, pcm: s.pcm.slice(), loopStart: s.loopStart, loopLength: s.loopLength, rate: s.rate, volume: 64, finetune: 0 }, n, name);
          } catch (_) { viewCtx.notice(tr('tk_smp_br_failed')); }
      }

      // Preview through Web Audio on the live engine's context (into its output gain), so the song
      // and the engine stay untouched.
      async function play(di, i) {
          stop();
          const mine = ++token;
          try {
              const livePromise = viewCtx.live('editor') ? Promise.resolve(viewCtx.live('editor')) : viewCtx.ensureLive('openmpt', { owner: 'editor' });
              const [live, s] = await Promise.all([livePromise, sampleAt(di, i)]);
              if (mine !== token || !live) return;
              const ctx = live.output.context;
              if (ctx.state === 'suspended') await ctx.resume();
              const rate = Math.max(3000, Math.min(96000, s.rate || C.RAW_RATE));
              let buf;
              try {
                  buf = ctx.createBuffer(1, Math.max(1, s.pcm.length), rate);
                  buf.copyToChannel(C.toFloat(s.pcm), 0);
              } catch (_) {   // a browser that refuses low buffer rates gets a resampled copy
                  const f = C.resample(C.toFloat(s.pcm), rate, ctx.sampleRate);
                  buf = ctx.createBuffer(1, Math.max(1, f.length), ctx.sampleRate);
                  buf.copyToChannel(f, 0);
              }
              if (mine !== token) return;
              const src = ctx.createBufferSource();
              src.buffer = buf;
              if (s.loopLength > 2) { src.loop = true; src.loopStart = s.loopStart / rate; src.loopEnd = (s.loopStart + s.loopLength) / rate; }
              src.connect(live.output);
              src.onended = () => { if (source === src) { source = null; playing = ''; mark(); } };
              src.start();
              if (src.loop) src.stop(ctx.currentTime + Math.min(6, s.loopStart / rate + 2));
              source = src;
              playing = di + ':' + i;
              mark();
          } catch (_) { if (mine === token) viewCtx.notice(tr('tk_smp_br_failed')); }
      }
      function stop() {
          token++;
          const s = source;
          source = null;
          playing = '';
          if (s) {
              try { s.stop(); } catch (_) { /* not started */ }
              try { s.disconnect(); } catch (_) { /* already gone */ }
          }
          mark();
      }
      function mark() {
          if (!els) return;
          for (const li of els.list.querySelectorAll('[data-tk-smpb-item]')) li.classList.toggle('is-playing', disk + ':' + li.dataset.tkSmpbItem === playing);
      }

      // ---- drag onto a sample slot or the sample editor waveform -----------------------------------
      function onDragStart(e) {
          const li = e.target.closest('[data-tk-smpb-item]');
          if (!li || !e.dataTransfer) return;
          e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ disk, index: Number(li.dataset.tkSmpbItem) }));
          e.dataTransfer.setData('text/plain', li.querySelector('.ss-tk-smpb-name').textContent);
          e.dataTransfer.effectAllowed = 'copy';
      }
      function targetOf(e) {
          if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes(DRAG_MIME) || !e.target.closest) return null;
          const slotEl = e.target.closest('[data-tk-sample]');
          if (slotEl) return { el: slotEl, slot: Number(slotEl.dataset.tkSample) | 0 };
          const wave = e.target.closest('[data-tk-smp-wave]');
          return wave ? { el: wave, slot: slotNow() } : null;
      }
      function setHot(el) {
          if (hot && hot !== el) hot.classList.remove('ss-tk-smp-drop-target');
          hot = el;
          if (el) el.classList.add('ss-tk-smp-drop-target');
      }
      const ls = { signal: life.signal };
      viewCtx.root.addEventListener('dragover', (e) => { const t = targetOf(e); if (!t) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setHot(t.el); }, ls);
      viewCtx.root.addEventListener('dragleave', (e) => { if (hot && !hot.contains(e.relatedTarget)) setHot(null); }, ls);
      viewCtx.root.addEventListener('drop', (e) => {
          const t = targetOf(e);
          setHot(null);
          if (!t) return;
          e.preventDefault();
          e.stopPropagation();
          let data;
          try { data = JSON.parse(e.dataTransfer.getData(DRAG_MIME)); } catch (_) { return; }
          if (t.slot < 1 || t.slot > 31) return;
          viewCtx.selection.set({ sample: t.slot });
          use(data.disk | 0, data.index | 0, t.slot);
      }, ls);

      function dispose() {
          stop();
          life.abort();
          if (renderLife) renderLife.abort();
          for (const off of offs.splice(0)) { try { off(); } catch (_) { /* already removed */ } }
          box = null;
          els = null;
      }

      viewCtx.drawer.addTab({ id: 'samples-browser', label: tr('tk_smp_tab_browser'), order: 20, render, onShow: () => renderList(), onHide: stop });
      const off = viewCtx.on('view', () => stop());
      if (typeof off === 'function') offs.push(off);
      return { dispose };
  }

  root.SynthStudioTrackerSampleBrowser = { create };
})(typeof window !== 'undefined' ? window : globalThis);
