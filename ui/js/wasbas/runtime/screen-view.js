// WasBas screen view (P2 Part 0 §7.2, §7.3). Browser-only classic script of the runner iframe, loaded after
// core.js and console.js and before runner.js. createScreenView(element) draws host.console as one row
// element per text row, each made of attribute runs (<span class="wb-a-<fg>-<bg>">, that class only), fits
// the font size so the grid fills the viewport and draws a pending Input line over the grid with a block
// cursor. The pure helpers (keyCodeUnits, lineEditKey, rowRuns, inputOverlay, attrClass, fitFontSize) touch
// no DOM, so scripts/wasbas/test-runner-unit.mjs tests them in Node; runner.js uses the two key helpers.
// P4c Part G: createQbDevice(canvas) shows the RGBA frames of qb-screen.js on the runner's QB canvas.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const NUL = String.fromCharCode(0);
  const ESC = String.fromCharCode(27);
  const SEP = String.fromCharCode(1);
  const DEFAULT_ATTR = 0x07;
  const CURSOR_FALLBACK_ATTR = 0x70;
  const INPUT_MAX = 255;
  const PROBE_CHARS = 10;
  const REF_FONT_PX = 100;
  const MIN_FONT_PX = 6;
  const MAX_FONT_PX = 96;
  const DEFAULT_FONT_PX = 16;
  const PAD_PX = 8;

  // The CSS custom properties of the 16 console colours (ui/css/wasbas-runner.css).
  const PALETTE = Object.freeze(Array.from({ length: 16 }, function (_, i) {
    return '--wb-c' + i;
  }));

  // QB key codes of the named keys (Part 0 §7.3). Extended keys are NUL followed by the scan code character.
  const NAMED_KEYS = new Map([
    ['Enter', String.fromCharCode(13)],
    ['Escape', ESC],
    ['Backspace', String.fromCharCode(8)],
    ['Tab', String.fromCharCode(9)],
    ['ArrowUp', NUL + 'H'],
    ['ArrowDown', NUL + 'P'],
    ['ArrowLeft', NUL + 'K'],
    ['ArrowRight', NUL + 'M'],
    ['Home', NUL + 'G'],
    ['End', NUL + 'O'],
    ['PageUp', NUL + 'I'],
    ['PageDown', NUL + 'Q'],
    ['Delete', NUL + 'S'],
    ['Insert', NUL + 'R'],
  ]);
  for (let i = 1; i <= 10; i++) NAMED_KEYS.set('F' + i, NUL + String.fromCharCode(58 + i));

  // modified reports Ctrl, Alt or Meta. AltGr (Ctrl+Alt on Windows) types characters, so it does not count.
  function modified(event) {
    if (event.metaKey) return true;
    if (!event.ctrlKey && !event.altKey) return false;
    return !(typeof event.getModifierState === 'function' && event.getModifierState('AltGraph'));
  }

  // printableKey returns event.key when it is one printable UTF-16 code unit typed without Ctrl/Alt/Meta, else ''.
  function printableKey(event) {
    const key = event.key;
    if (typeof key !== 'string' || key.length !== 1 || event.isComposing || modified(event)) return '';
    const c = key.charCodeAt(0);
    return c < 32 || c === 127 ? '' : key;
  }

  // keyCodeUnits maps a keydown event to the code units it adds to the InKey queue (Part 0 §7.3), or ''.
  // A key with Ctrl, Alt or Meta (AltGr excepted) gives '', so browser shortcuts keep working.
  function keyCodeUnits(event) {
    if (!event || typeof event.key !== 'string' || event.isComposing) return '';
    const printable = printableKey(event);
    if (printable) return printable;
    if (modified(event)) return '';
    return NAMED_KEYS.get(event.key) || '';
  }

  function notHandled(text, cursor) {
    return { handled: false, submit: false, state: { text: text, cursor: cursor } };
  }

  // lineEditKey applies one keydown to the Input line editor state {text, cursor} (Part 0 §7.2) and returns
  // {handled, submit, state}: printable keys insert at the cursor (at most max units, default 255);
  // Backspace, Delete, Left, Right, Home and End edit; Escape clears; Enter submits; Tab is swallowed so the
  // focus stays on the screen. handled false leaves the key to the browser.
  function lineEditKey(state, event, max) {
    const text = state && typeof state.text === 'string' ? state.text : '';
    const cursor = Math.max(0, Math.min(text.length, (state && state.cursor) | 0));
    const limit = max > 0 ? max : INPUT_MAX;
    const done = function (next, submit) {
      return { handled: true, submit: submit === true, state: next || { text: text, cursor: cursor } };
    };
    if (!event || typeof event.key !== 'string' || event.isComposing) return notHandled(text, cursor);
    const ch = printableKey(event);
    if (ch) {
      if (text.length >= limit) return done(null);
      return done({ text: text.slice(0, cursor) + ch + text.slice(cursor), cursor: cursor + 1 });
    }
    if (modified(event)) return notHandled(text, cursor);
    switch (event.key) {
      case 'Enter':
        return done(null, true);
      case 'Escape':
        return done({ text: '', cursor: 0 });
      case 'Backspace':
        return done(cursor > 0 ? { text: text.slice(0, cursor - 1) + text.slice(cursor), cursor: cursor - 1 } : null);
      case 'Delete':
        return done(cursor < text.length ? { text: text.slice(0, cursor) + text.slice(cursor + 1), cursor: cursor } : null);
      case 'ArrowLeft':
        return done({ text: text, cursor: Math.max(0, cursor - 1) });
      case 'ArrowRight':
        return done({ text: text, cursor: Math.min(text.length, cursor + 1) });
      case 'Home':
        return done({ text: text, cursor: 0 });
      case 'End':
        return done({ text: text, cursor: text.length });
      case 'Tab':
        return done(null);
      default:
        return notHandled(text, cursor);
    }
  }

  // attrClass is the only class of an attribute run: wb-a-<fg>-<bg> (ui/css/wasbas-runner.css).
  function attrClass(attr) {
    return 'wb-a-' + (attr & 15) + '-' + ((attr >> 4) & 15);
  }

  // cursorAttr inverts a cell for the block cursor; equal colours fall back to black on light grey.
  function cursorAttr(attr) {
    const fg = attr & 15;
    const bg = (attr >> 4) & 15;
    return fg === bg ? CURSOR_FALLBACK_ATTR : (fg << 4) | bg;
  }

  // inputOverlay places a pending Input line in linear cell positions (row - 1) * W + (col - 1): it starts
  // at the screen cursor (a cursor at W+1 starts on the next row) and is drawn in the current colours.
  function inputOverlay(screen, input) {
    if (!input) return null;
    const start = (screen.row - 1) * screen.width + (screen.col - 1);
    const text = String(input.text);
    const cursor = Math.max(0, Math.min(text.length, input.cursor | 0));
    return { start: start, text: text, cursor: start + cursor, attr: ((screen.bg & 15) << 4) | (screen.fg & 15) };
  }

  // rowRuns turns one row (code units, attributes or null for the default) into runs {attr, text, cursor}.
  // base is the linear position of the row's first cell; overlay is an inputOverlay result or null.
  function rowRuns(units, attrs, base, overlay) {
    const runs = [];
    let attr = -1;
    let codes = [];
    const flush = function () {
      if (codes.length > 0) runs.push({ attr: attr, text: String.fromCharCode.apply(null, codes), cursor: false });
      codes = [];
    };
    const from = overlay ? overlay.start : 0;
    const to = overlay ? overlay.start + overlay.text.length : 0;
    for (let c = 0; c < units.length; c++) {
      const p = base + c;
      let unit = units[c];
      let a = attrs && c < attrs.length ? attrs[c] : DEFAULT_ATTR;
      if (p >= from && p < to) {
        unit = overlay.text.charCodeAt(p - from);
        a = overlay.attr;
      }
      if (unit < 32) unit = 32;
      if (overlay && p === overlay.cursor) {
        flush();
        runs.push({ attr: cursorAttr(a), text: String.fromCharCode(unit), cursor: true });
        attr = -1;
        continue;
      }
      if (a !== attr) {
        flush();
        attr = a;
      }
      codes.push(unit);
    }
    flush();
    return runs;
  }

  function runsKey(runs) {
    let key = '';
    for (const run of runs) key += run.attr + (run.cursor ? '*' : ':') + run.text + SEP;
    return key;
  }

  // fitFontSize returns the largest font size (0.1 px steps, clamped to MIN_FONT_PX..MAX_FONT_PX) at which
  // cols × rows cells fit into viewW × viewH, given the cell size per pixel of font size (ratioW, ratioH).
  function fitFontSize(viewW, viewH, cols, rows, ratioW, ratioH) {
    if (!(viewW > 0 && viewH > 0 && cols > 0 && rows > 0 && ratioW > 0 && ratioH > 0)) return DEFAULT_FONT_PX;
    const size = Math.min(viewW / (cols * ratioW), viewH / (rows * ratioH));
    return Math.min(MAX_FONT_PX, Math.max(MIN_FONT_PX, Math.floor(size * 10) / 10));
  }

  // createScreenView(element) → {render(screen, inputState), palette, measure(), fit()} (Part 0 §7.2).
  // render skips a call when the screen object, its version, its size and the input state are unchanged,
  // and repaints only the rows whose runs changed. inputState is null or {text, cursor}.
  function createScreenView(element) {
    const doc = element.ownerDocument;
    const win = doc.defaultView;
    const grid = doc.createElement('div');
    const probe = doc.createElement('span');
    grid.className = 'wb-grid';
    probe.className = 'wb-probe';
    probe.setAttribute('aria-hidden', 'true');
    probe.textContent = 'M'.repeat(PROBE_CHARS);
    element.textContent = '';
    element.appendChild(grid);
    element.appendChild(probe);
    let rowEls = [];
    let rowKeys = [];
    let cols = 0;
    let rows = 0;
    let lastScreen = null;
    let lastVersion = -1;
    let lastInput = '';

    function measure() {
      const box = probe.getBoundingClientRect();
      return { cellW: box.width / PROBE_CHARS, cellH: box.height };
    }

    // fit measures the cell at REF_FONT_PX and sets the largest font size at which the grid fits.
    function fit() {
      if (cols === 0 || rows === 0) return;
      probe.style.fontSize = REF_FONT_PX + 'px';
      const ref = measure();
      const size = fitFontSize(element.clientWidth - 2 * PAD_PX, element.clientHeight - 2 * PAD_PX, cols, rows, ref.cellW / REF_FONT_PX, ref.cellH / REF_FONT_PX);
      grid.style.fontSize = size + 'px';
      probe.style.fontSize = size + 'px';
      // Some WebViews round monospace advances or enforce a minimum font
      // size. Recheck the actual cell at the chosen size before centering.
      if (doc.documentElement.hasAttribute('data-wb-native')) {
        const cell = measure();
        const scale = Math.min(1, (element.clientWidth - 2 * PAD_PX) / (cols * cell.cellW),
          (element.clientHeight - 2 * PAD_PX) / (rows * cell.cellH));
        grid.style.transform = scale > 0 && scale < 1 ? 'scale(' + scale + ')' : '';
      }
    }

    function rebuild(width, height) {
      cols = width;
      rows = height;
      rowEls = [];
      rowKeys = [];
      grid.textContent = '';
      for (let r = 0; r < height; r++) {
        const row = doc.createElement('div');
        row.className = 'wb-row';
        grid.appendChild(row);
        rowEls.push(row);
        rowKeys.push('');
      }
      fit();
    }

    function paintRow(row, runs) {
      const fragment = doc.createDocumentFragment();
      for (const run of runs) {
        const span = doc.createElement('span');
        span.className = attrClass(run.attr);
        if (run.cursor) span.setAttribute('data-cursor', '');
        span.textContent = run.text;
        fragment.appendChild(span);
      }
      row.textContent = '';
      row.appendChild(fragment);
    }

    function render(screen, inputState) {
      if (!screen || !Array.isArray(screen.rows)) return;
      const input = inputState ? (inputState.cursor | 0) + SEP + String(inputState.text) : '';
      const sized = screen.width === cols && screen.height === rows;
      if (sized && screen === lastScreen && screen.version === lastVersion && input === lastInput) return;
      if (!sized) rebuild(screen.width, screen.height);
      lastScreen = screen;
      lastVersion = screen.version;
      lastInput = input;
      const overlay = inputOverlay(screen, inputState);
      const attrs = Array.isArray(screen.attrs) ? screen.attrs : [];
      for (let r = 0; r < rows; r++) {
        const units = screen.rows[r];
        if (!units) continue;
        const runs = rowRuns(units, attrs[r] || null, r * cols, overlay);
        const key = runsKey(runs);
        if (key === rowKeys[r]) continue;
        rowKeys[r] = key;
        paintRow(rowEls[r], runs);
      }
    }

    if (win) win.addEventListener('resize', fit);
    return { render: render, palette: PALETTE, measure: measure, fit: fit };
  }

  // createQbDevice(canvas) is the runner's QB screen device (P4c Part 0 section 8.5, Part F contract F.7).
  // qb-screen.js calls present(w, h, rgba) with a fresh RGBA frame of w × h pixels: the canvas bitmap takes that
  // size, and .wb-qb in wasbas-runner.css stretches it to a 4:3 box, pixelated, whatever w and h are.
  // present(0, 0, null) (SCREEN 0) keeps the last picture; runner.js hides the canvas. Browser only.
  function createQbDevice(canvas) {
    const ctx = canvas.getContext('2d');
    return {
      present: function (w, h, rgba) {
        if (!(w > 0 && h > 0) || !rgba) return;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
      },
    };
  }

  R.keyCodeUnits = keyCodeUnits;
  R.lineEditKey = lineEditKey;
  R.attrClass = attrClass;
  R.inputOverlay = inputOverlay;
  R.rowRuns = rowRuns;
  R.fitFontSize = fitFontSize;
  R.screenPalette = PALETTE;
  R.createScreenView = createScreenView;
  R.createQbDevice = createQbDevice;
})();
