// Synth Studio Tracker: order list, song settings, sample list, sample inspector and the effect reference tab.
(function () {
  'use strict';
  const pad = (n, w) => String(n).padStart(w, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function create(v, hosts) {
      const K = window.SynthStudioTrackerKeys;
      const tr = v.tr, esc = v.esc, fmt = v.fmt;
      const ac = new AbortController(), sig = ac.signal;
      v.signal.addEventListener('abort', () => ac.abort(), { once: true });
      const icon = name => (window.SynthStudioIcons ? window.SynthStudioIcons.svg(name, 16) : '');
      const field = (key, control) => '<label class="ss-tk-field"><span class="ss-eng">' + esc(tr(key)) + '</span>' + control + '</label>';
      const input = attrs => '<input class="ss-field" ' + attrs + '>';
      const tool = (op, key, symbol) => '<button type="button" class="ss-key is-small is-icon" data-tk-order-op="' + op + '" title="' + esc(tr(key)) + '" aria-label="' + esc(tr(key)) + '">' + icon(symbol) + '</button>';
      const plateHead = key => '<div class="ss-plate-head"><h3>' + esc(tr(key)) + '</h3></div>';
      hosts.orders.innerHTML = '<div class="ss-plate ss-tk-plate ss-tk-orders">' + plateHead('tk_orders') +
          '<ol class="ss-tk-list" data-tk-orderlist aria-label="' + esc(tr('tk_orders')) + '"></ol>' +
          '<div class="ss-tk-order-tools">' + tool('insert', 'tk_order_insert', 'plus') + tool('duplicate', 'tk_order_duplicate', 'duplicate') + tool('delete', 'tk_order_delete', 'trash') +
              tool('down', 'tk_order_pattern_down', 'chevron-down') + tool('up', 'tk_order_pattern_up', 'chevron-up') + '</div>' +
          '<div class="ss-tk-song">' +
              field('tk_song_name', input('type="text" data-tk-song="name" maxlength="20" spellcheck="false" autocomplete="off"')) +
              field('tk_channels', '<select class="ss-field" data-tk-song="channels"><option value="4">4</option><option value="6">6</option><option value="8">8</option></select>') +
              field('tk_length', input('type="number" data-tk-song="length" min="1" max="128" step="1"')) +
              field('tk_restart', input('type="number" data-tk-song="restart" min="0" max="255" step="1"')) +
          '</div></div>';
      hosts.samples.innerHTML = '<div class="ss-plate ss-tk-plate ss-tk-samples">' + plateHead('tk_samples') +
          '<ol class="ss-tk-list" data-tk-samplelist aria-label="' + esc(tr('tk_samples')) + '"></ol>' +
          '<div class="ss-tk-inspector">' +
              field('tk_sample_name', input('type="text" data-tk-prop="name" maxlength="22" spellcheck="false" autocomplete="off"')) +
              field('tk_volume', input('type="number" data-tk-prop="volume" min="0" max="64" step="1"')) +
              field('tk_finetune', input('type="number" data-tk-prop="finetune" min="-8" max="7" step="1"')) +
              field('tk_loop_start', input('type="number" data-tk-prop="loopStart" min="0" step="2"')) +
              field('tk_loop_length', input('type="number" data-tk-prop="loopLength" min="0" step="2"')) +
              '<div class="ss-tk-field"><span class="ss-eng">' + esc(tr('tk_sample_length')) + '</span><output class="ss-val" data-tk-sample-length>0</output></div>' +
          '</div></div>';
      const orderList = hosts.orders.querySelector('[data-tk-orderlist]'), sampleList = hosts.samples.querySelector('[data-tk-samplelist]');
      let orderSig = '', sampleSig = '';
      const setVal = (el, value, force) => { if (el && (force || document.activeElement !== el)) el.value = String(value); };
      const current = (b, on) => { b.classList.toggle('is-current', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); };

      function render(force) {
          const song = v.editor().song, s = v.selection.get(), ro = v.readonly();
          setVal(hosts.orders.querySelector('[data-tk-song="name"]'), song.name, force);
          setVal(hosts.orders.querySelector('[data-tk-song="channels"]'), song.channels, force);
          setVal(hosts.orders.querySelector('[data-tk-song="length"]'), song.length, force);
          setVal(hosts.orders.querySelector('[data-tk-song="restart"]'), song.restart, force);
          hosts.orders.querySelectorAll('[data-tk-song], [data-tk-order-op]').forEach(el => { el.disabled = ro; });
          const os = song.length + ':' + Array.from(song.orders.subarray(0, song.length)).join(',');
          if (force || os !== orderSig) {
              orderSig = os;
              let html = '';
              for (let i = 0; i < song.length; i++) html += '<li><button type="button" class="ss-tk-item" data-tk-order="' + i + '"><span class="ss-tk-num">' + pad(i, 3) + '</span><span>' + pad(song.orders[i], 2) + '</span></button></li>';
              orderList.innerHTML = html;
          }
          const ss = song.samples.map(x => x.name + '|' + x.pcm.length).join('/') + (song.st15 ? '/st15' : '');
          if (force || ss !== sampleSig) {
              sampleSig = ss;
              let html = '';
              for (let n = 1; n <= 31; n++) {
                  const sm = song.samples[n - 1], off = song.st15 && n > 15;
                  html += '<li><button type="button" class="ss-tk-item' + (sm.pcm.length ? '' : ' is-empty') + '" data-tk-sample="' + n + '"' + (off ? ' disabled' : '') + '>' +
                      '<span class="ss-tk-num">' + K.hex(n, 2) + '</span><span class="ss-tk-sname" data-truncate title="' + esc(sm.name || '') + '">' + esc(sm.name || '') + '</span></button></li>';
              }
              sampleList.innerHTML = html;
          }
          mark(s);
          inspector(s, force);
      }
      function mark(s) {
          orderList.querySelectorAll('[data-tk-order]').forEach(b => current(b, +b.dataset.tkOrder === s.order));
          sampleList.querySelectorAll('[data-tk-sample]').forEach(b => current(b, +b.dataset.tkSample === s.sample));
      }
      function inspector(s, force) {
          const sm = v.editor().song.samples[s.sample - 1];
          if (!sm) return;
          for (const k of ['name', 'volume', 'finetune', 'loopStart', 'loopLength']) setVal(hosts.samples.querySelector('[data-tk-prop="' + k + '"]'), sm[k], force);
          hosts.samples.querySelector('[data-tk-sample-length]').textContent = fmt('tk_bytes', { n: sm.pcm.length });
          const ro = v.readonly();
          hosts.samples.querySelectorAll('[data-tk-prop]').forEach(el => { el.disabled = ro; });
      }
      function orderOp(kind) {
          const song = v.editor().song, s = v.selection.get(), at = s.order, src = song.orders[at];
          const orders = new Uint8Array(song.orders), restart = song.restart;
          if (kind === 'insert' || kind === 'duplicate') {
              if (song.length >= 128) { v.notice(tr('tk_err_orders_full')); return; }
              const pat = kind === 'duplicate' ? song.patterns.length : src;
              orders.copyWithin(at + 2, at + 1, 127);
              orders[at + 1] = pat;
              const op = { type: 'orders', orders, length: song.length + 1, restart };
              const ok = v.apply(kind === 'duplicate' ? { type: 'batch', ops: [{ type: 'clonePattern', pattern: src }, op] } : op);
              if (ok) v.selection.set({ order: at + 1, pattern: pat, row: 0, block: null });
              return;
          }
          if (kind === 'delete') {
              if (song.length <= 1) return;
              const length = song.length - 1;
              orders.copyWithin(at, at + 1, 128);
              orders[127] = 0;
              if (v.apply({ type: 'orders', orders, length, restart })) { const o = Math.min(at, length - 1); v.selection.set({ order: o, pattern: orders[o], row: 0, block: null }); }
              return;
          }
          const next = src + (kind === 'up' ? 1 : -1);
          if (next < 0) return;
          orders[at] = next;
          const op = { type: 'orders', orders, length: song.length, restart };
          const ok = next >= song.patterns.length ? v.apply({ type: 'batch', ops: [{ type: 'addPattern' }, op] }) : v.apply(op);
          if (ok) v.selection.set({ pattern: next, row: 0, block: null });
      }

      hosts.orders.addEventListener('click', e => {
          const item = e.target.closest('[data-tk-order]');
          if (item) { const i = +item.dataset.tkOrder; v.selection.set({ order: i, pattern: v.editor().song.orders[i], row: 0, block: null }); return; }
          const op = e.target.closest('[data-tk-order-op]');
          if (op && !op.disabled) orderOp(op.dataset.tkOrderOp);
      }, { signal: sig });
      hosts.orders.addEventListener('change', e => {
          const t = e.target.closest('[data-tk-song]');
          if (!t) return;
          const song = v.editor().song, k = t.dataset.tkSong;
          let ok = false;
          if (k === 'name') ok = v.apply({ type: 'name', name: String(t.value).slice(0, 20) });
          else if (k === 'channels') ok = v.apply({ type: 'channels', channels: Number(t.value) | 0 });
          else {
              const n = Math.round(Number(t.value));
              if (Number.isFinite(n)) {
                  ok = v.apply({ type: 'orders', orders: new Uint8Array(song.orders), length: k === 'length' ? clamp(n, 1, 128) : song.length, restart: k === 'restart' ? clamp(n, 0, 255) : song.restart });
              }
          }
          if (!ok) render(true);
      }, { signal: sig });
      hosts.samples.addEventListener('click', e => {
          const b = e.target.closest('[data-tk-sample]');
          if (b && !b.disabled) v.selection.set({ sample: +b.dataset.tkSample });
      }, { signal: sig });
      hosts.samples.addEventListener('change', e => {
          const t = e.target.closest('[data-tk-prop]');
          if (!t) return;
          const s = v.selection.get(), sm = v.editor().song.samples[s.sample - 1], k = t.dataset.tkProp, len = sm.pcm.length;
          const op = { type: 'sampleProps', slot: s.sample };
          if (k === 'name') op.name = String(t.value).slice(0, 22);
          else {
              const n = Math.round(Number(t.value));
              if (!Number.isFinite(n)) { inspector(s, true); return; }
              if (k === 'volume') op.volume = clamp(n, 0, 64);
              else if (k === 'finetune') op.finetune = clamp(n, -8, 7);
              else if (k === 'loopStart') {
                  op.loopStart = clamp(n - (n & 1), 0, Math.max(0, len - 2));
                  const room = Math.max(0, len - op.loopStart);
                  if (sm.loopLength > room) op.loopLength = room - (room & 1);
              } else op.loopLength = clamp(n - (n & 1), 0, Math.max(0, len - sm.loopStart));
          }
          if (!v.apply(op)) inspector(s, true);
      }, { signal: sig });
      v.selection.on((s, keys) => {
          if (keys.indexOf('order') >= 0 || keys.indexOf('sample') >= 0) mark(s);
          if (keys.indexOf('sample') >= 0) inspector(s, true);
      });
      v.drawer.addTab({
          id: 'fx-reference', label: tr('tk_fx_reference'), order: 30,
          render(container) {
              container.innerHTML = '<dl class="ss-tk-fxref">' + K.EFFECTS.map(fx => '<dt>' + esc(fx[0]) + '</dt><dd>' + esc(tr('tk_fx_' + fx[1])) + '</dd>').join('') + '</dl>';
          }
      });
      render(true);
      return {
          render,
          dispose() { ac.abort(); hosts.orders.innerHTML = ''; hosts.samples.innerHTML = ''; }
      };
  }

  window.SynthStudioTrackerLists = { create };
})();
