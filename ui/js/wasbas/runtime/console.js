// WasBas console (Part 0 §6.5). Classic script loaded after core.js: the screen model
// (identical to Go internal/wasbas/host/screen.go) and the 8 console imports of module
// "wb". DOM-free. For the browser view (screen-view.js, P2 Part 0 §7.1) it also keeps a per-cell
// attribute grid and a version counter; the text model, the stream and render() are unchanged.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const SPACE = 32;
  const DEFAULT_WIDTH = 80;
  const DEFAULT_HEIGHT = 25;
  const ZONE = 14;
  const TAB = 8;

  function blankRow(width) {
    return new Uint16Array(width).fill(SPACE);
  }

  // blankAttrs is one attribute row with attr = (bg << 4) | fg in every cell.
  function blankAttrs(width, attr) {
    return new Uint8Array(width).fill(attr);
  }

  // createScreen returns a W×H grid of UTF-16 code units with a 1-based cursor, the
  // colours, the touched flag and the stdout stream (every text passed to print). For the
  // browser view it also keeps attrs, one Uint8Array row of (bg << 4) | fg per text row, in
  // step with rows, and version, a counter that every mutation increments.
  function createScreen() {
    const screen = {
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
      row: 1,
      col: 1,
      fg: 7,
      bg: 0,
      rows: [],
      attrs: [],
      version: 0,
      touched: false,
      stream: [],
    };

    // currentAttr is what put, cls, width and scrolling store: (bg << 4) | fg.
    function currentAttr() {
      return (screen.bg << 4) | screen.fg;
    }

    screen.clear = function () {
      const fill = currentAttr();
      screen.rows = [];
      screen.attrs = [];
      for (let r = 0; r < screen.height; r++) {
        screen.rows.push(blankRow(screen.width));
        screen.attrs.push(blankAttrs(screen.width, fill));
      }
      screen.row = 1;
      screen.col = 1;
      screen.version++;
    };

    screen.newline = function () {
      screen.col = 1;
      screen.row++;
      if (screen.row > screen.height) {
        screen.rows.shift();
        screen.rows.push(blankRow(screen.width));
        screen.attrs.shift();
        screen.attrs.push(blankAttrs(screen.width, currentAttr()));
        screen.row = screen.height;
      }
      screen.version++;
    };

    // put stores one printable unit; a cursor at W+1 (pending wrap) moves to the next row first.
    screen.put = function (c) {
      if (screen.col > screen.width) screen.newline();
      screen.rows[screen.row - 1][screen.col - 1] = c < 32 ? SPACE : c;
      screen.attrs[screen.row - 1][screen.col - 1] = currentAttr();
      screen.col++;
      screen.version++;
    };

    screen.print = function (value) {
      const text = String(value);
      screen.stream.push(text);
      screen.version++;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c === 10) {
          screen.newline();
        } else if (c === 13) {
          screen.col = 1;
        } else if (c === 9) {
          do {
            screen.put(SPACE);
          } while ((screen.col - 1) % TAB !== 0);
        } else {
          screen.put(c);
        }
      }
    };

    screen.zone = function () {
      const next = (Math.floor((screen.col - 1) / ZONE) + 1) * ZONE + 1;
      if (next > screen.width) screen.print('\n');
      else screen.print(' '.repeat(next - screen.col));
    };

    screen.cls = function () {
      screen.touched = true;
      screen.clear();
    };

    // locate: -1 keeps a coordinate; values outside 1..H / 1..W return 5 and change nothing.
    screen.locate = function (row, col) {
      screen.touched = true;
      if ((row !== -1 && (row < 1 || row > screen.height)) || (col !== -1 && (col < 1 || col > screen.width))) return 5;
      if (row !== -1) screen.row = row;
      if (col !== -1) screen.col = col;
      screen.version++;
      return 0;
    };

    screen.color = function (fg, bg) {
      screen.touched = true;
      if ((fg !== -1 && (fg < 0 || fg > 15)) || (bg !== -1 && (bg < 0 || bg > 15))) return 5;
      if (fg !== -1) screen.fg = fg;
      if (bg !== -1) screen.bg = bg;
      screen.version++;
      return 0;
    };

    // setWidth: cols 40 or 80; rows -1 (keep), 25, 43 or 50; resizes and clears.
    screen.setWidth = function (cols, rows) {
      screen.touched = true;
      if (cols !== 40 && cols !== 80) return 5;
      if (rows !== -1 && rows !== 25 && rows !== 43 && rows !== 50) return 5;
      screen.width = cols;
      if (rows !== -1) screen.height = rows;
      screen.clear();
      return 0;
    };

    // render: rows without trailing spaces, trailing empty rows dropped, each row + "\n".
    screen.render = function () {
      const lines = screen.rows.map(function (row) {
        let end = row.length;
        while (end > 0 && row[end - 1] === SPACE) end--;
        return String.fromCharCode.apply(null, row.subarray(0, end));
      });
      while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      let out = '';
      for (const line of lines) out += line + '\n';
      return R.wellFormed(out);
    };

    screen.stdout = function () {
      return R.wellFormed(screen.stream.join(''));
    };

    screen.clear();
    return screen;
  }

  function installConsole(host) {
    const screen = createScreen();
    host.console = screen;
    const wb = host.wb;
    wb.print_str = function (ptr, len) {
      screen.print(host.readStr(ptr, len));
    };
    wb.print_zone = function () {
      screen.zone();
    };
    wb.cls = function () {
      screen.cls();
    };
    wb.locate = function (row, col) {
      return screen.locate(row | 0, col | 0);
    };
    wb.color = function (fg, bg) {
      return screen.color(fg | 0, bg | 0);
    };
    wb.width = function (cols, rows) {
      return screen.setWidth(cols | 0, rows | 0);
    };
    wb.input_line = function () {
      host.pending = { kind: 'input' };
      return 1;
    };
    wb.inkey = function () {
      if (host.keyPos >= host.keys.length) return host.writeStr('');
      return host.writeStr(host.keys.charAt(host.keyPos++));
    };
  }

  R.createScreen = createScreen;
  R.modules.console = installConsole;
})();
