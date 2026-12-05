// WasBas input (P3 Part 0 §4.5, §7.6, §7.9). Classic script loaded after core.js, console.js and gfx2d.js: the
// key table, the key, mouse, gamepad and touch state and the 13 imports of module "wb_in". DOM-free at load
// time, so Node loads it through vm. Headless runs drive the keys only through the key script
// (options.keyEvents, applied at start and after every frame advance); mouse, gamepad and touch then read 0.
// In the browser runner.js feeds host.input.keyDown, keyUp, allUp, pointer and wheel from DOM events, and the
// gamepads come from options.gamepads, a function returning the navigator.getGamepads() list.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  // KEYS is Go host.Keys (P3 Part 0 §4.5): [BASIC name of KEY_<name>, DirectInput scancode, KeyboardEvent.code]
  // in scancode order, one row per line. internal/wasbas/host/js_sync_test.go parses exactly this row form and
  // compares it with host.Keys.
  const KEYS = [
  ['ESCAPE', 1, 'Escape'],
  ['1', 2, 'Digit1'],
  ['2', 3, 'Digit2'],
  ['3', 4, 'Digit3'],
  ['4', 5, 'Digit4'],
  ['5', 6, 'Digit5'],
  ['6', 7, 'Digit6'],
  ['7', 8, 'Digit7'],
  ['8', 9, 'Digit8'],
  ['9', 10, 'Digit9'],
  ['0', 11, 'Digit0'],
  ['MINUS', 12, 'Minus'],
  ['EQUALS', 13, 'Equal'],
  ['BACKSPACE', 14, 'Backspace'],
  ['TAB', 15, 'Tab'],
  ['Q', 16, 'KeyQ'],
  ['W', 17, 'KeyW'],
  ['E', 18, 'KeyE'],
  ['R', 19, 'KeyR'],
  ['T', 20, 'KeyT'],
  ['Y', 21, 'KeyY'],
  ['U', 22, 'KeyU'],
  ['I', 23, 'KeyI'],
  ['O', 24, 'KeyO'],
  ['P', 25, 'KeyP'],
  ['LBRACKET', 26, 'BracketLeft'],
  ['RBRACKET', 27, 'BracketRight'],
  ['ENTER', 28, 'Enter'],
  ['CTRL', 29, 'ControlLeft'],
  ['A', 30, 'KeyA'],
  ['S', 31, 'KeyS'],
  ['D', 32, 'KeyD'],
  ['F', 33, 'KeyF'],
  ['G', 34, 'KeyG'],
  ['H', 35, 'KeyH'],
  ['J', 36, 'KeyJ'],
  ['K', 37, 'KeyK'],
  ['L', 38, 'KeyL'],
  ['SEMICOLON', 39, 'Semicolon'],
  ['APOSTROPHE', 40, 'Quote'],
  ['GRAVE', 41, 'Backquote'],
  ['SHIFT', 42, 'ShiftLeft'],
  ['BACKSLASH', 43, 'Backslash'],
  ['Z', 44, 'KeyZ'],
  ['X', 45, 'KeyX'],
  ['C', 46, 'KeyC'],
  ['V', 47, 'KeyV'],
  ['B', 48, 'KeyB'],
  ['N', 49, 'KeyN'],
  ['M', 50, 'KeyM'],
  ['COMMA', 51, 'Comma'],
  ['PERIOD', 52, 'Period'],
  ['SLASH', 53, 'Slash'],
  ['RSHIFT', 54, 'ShiftRight'],
  ['ALT', 56, 'AltLeft'],
  ['SPACE', 57, 'Space'],
  ['F1', 59, 'F1'],
  ['F2', 60, 'F2'],
  ['F3', 61, 'F3'],
  ['F4', 62, 'F4'],
  ['F5', 63, 'F5'],
  ['F6', 64, 'F6'],
  ['F7', 65, 'F7'],
  ['F8', 66, 'F8'],
  ['F9', 67, 'F9'],
  ['F10', 68, 'F10'],
  ['F11', 87, 'F11'],
  ['F12', 88, 'F12'],
  ['RCTRL', 157, 'ControlRight'],
  ['RALT', 184, 'AltRight'],
  ['HOME', 199, 'Home'],
  ['UP', 200, 'ArrowUp'],
  ['PGUP', 201, 'PageUp'],
  ['LEFT', 203, 'ArrowLeft'],
  ['RIGHT', 205, 'ArrowRight'],
  ['END', 207, 'End'],
  ['DOWN', 208, 'ArrowDown'],
  ['PGDN', 209, 'PageDown'],
  ['INSERT', 210, 'Insert'],
  ['DELETE', 211, 'Delete'],
  ];

  const CODES = 256;
  const MOUSE_BUTTONS = 3;
  const PAD_BUTTONS = 17;
  const PAD_AXES = 4;
  const PADS_MAX = 4;
  const DEAD_ZONE = 0.15;
  // DOM MouseEvent.button to the BASIC button: 0 (left) is 1, 1 (middle) is 3, 2 (right) is 2.
  const DOM_BUTTONS = [1, 3, 2];

  const KNOWN = new Uint8Array(CODES);
  const BY_NAME = new Map();
  const BY_JS_CODE = new Map();
  for (const row of KEYS) {
    KNOWN[row[1]] = 1;
    BY_NAME.set(row[0], row[1]);
    BY_JS_CODE.set(row[2], row[1]);
  }

  function known(code) {
    return code >= 0 && code < CODES && KNOWN[code] === 1;
  }

  // scriptEvents checks the key script: a known key name (case-insensitive), an integer frame >= 0 and an
  // integer hold >= 0, where 0 counts as 1. Anything else throws before the run (P3 Part 0 §7.6).
  function scriptEvents(list) {
    if (list === undefined || list === null) return [];
    if (!Array.isArray(list)) throw new Error('wasbas: keyEvents must be an array');
    return list.map(function (ev, i) {
      const code = ev && typeof ev.key === 'string' ? BY_NAME.get(ev.key.toUpperCase()) : undefined;
      if (code === undefined) throw new Error('wasbas: unknown key in keyEvents[' + i + ']: ' + String(ev && ev.key));
      const hold = ev.hold === undefined ? 0 : ev.hold;
      if (!Number.isInteger(ev.frame) || ev.frame < 0 || !Number.isInteger(hold) || hold < 0) {
        throw new Error('wasbas: keyEvents[' + i + '] needs an integer frame >= 0 and hold >= 0');
      }
      return { frame: ev.frame, code: code, hold: hold === 0 ? 1 : hold };
    });
  }

  function installInput(host, options) {
    const opts = options || {};
    const events = scriptEvents(opts.keyEvents);
    const gamepads = typeof opts.gamepads === 'function' ? opts.gamepads : null;
    const down = new Int32Array(CODES);
    const hit = new Int32Array(CODES);
    const mouse = { x: 0, y: 0, z: 0, down: new Int32Array(MOUSE_BUTTONS + 1), hit: new Int32Array(MOUSE_BUTTONS + 1) };
    const touches = [];
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_in', name, sig, fn);
    };

    function screenW() {
      return host.gfx ? host.gfx.width : 0;
    }

    function screenH() {
      return host.gfx ? host.gfx.height : 0;
    }

    // screenCoord is a pointer coordinate in whole screen pixels, clamped to the screen; 0 while the graphics
    // screen is not open (the canvas is hidden).
    function screenCoord(v, size) {
      const g = host.gfx;
      if (!g || !g.open || !(size > 0)) return 0;
      const n = Math.floor(v);
      return n < 0 ? 0 : n >= size ? size - 1 : n;
    }

    function press(button) {
      if (mouse.down[button] !== 0) return;
      mouse.down[button] = 1;
      mouse.hit[button]++;
    }

    function padList() {
      if (!gamepads) return null;
      try {
        return gamepads() || null;
      } catch (err) {
        return null;
      }
    }

    // pad returns the n-th connected gamepad (1-based, at most PADS_MAX) or null.
    function pad(n) {
      const list = padList();
      if (!list || n < 1 || n > PADS_MAX) return null;
      let seen = 0;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p && p.connected !== false && ++seen === n) return p;
      }
      return null;
    }

    host.input = {
      // script applies the key script for the frame count frames: at start (0) and after every frame advance.
      // For each event in list order: F == frames raises the down and hit counters, F + H == frames lowers down.
      script: function (frames) {
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          if (ev.frame === frames) {
            down[ev.code]++;
            hit[ev.code]++;
          }
          if (ev.frame + ev.hold === frames) down[ev.code]--;
        }
      },
      // keyDown and keyUp take a KeyboardEvent.code; an auto-repeated keydown counts once.
      keyDown: function (jsCode) {
        const code = BY_JS_CODE.get(jsCode);
        if (code === undefined || down[code] > 0) return;
        down[code] = 1;
        hit[code]++;
      },
      keyUp: function (jsCode) {
        const code = BY_JS_CODE.get(jsCode);
        if (code !== undefined) down[code] = 0;
      },
      // allUp releases every key, mouse button and touch (the runner window lost focus).
      allUp: function () {
        down.fill(0);
        mouse.down.fill(0);
        touches.length = 0;
      },
      // pointer takes kind 'down', 'move', 'up' or 'cancel', x and y already in screen pixels, and the DOM button.
      // Touches are kept in start order; the primary touch also moves the mouse and holds button 1.
      pointer: function (kind, id, isPrimary, pointerType, x, y, button) {
        const px = Number.isFinite(x) ? x : 0;
        const py = Number.isFinite(y) ? y : 0;
        if (pointerType === 'touch') {
          let i = 0;
          while (i < touches.length && touches[i].id !== id) i++;
          if (kind === 'down' && i === touches.length) touches.push({ id: id, x: px, y: py });
          else if (kind === 'move' && i < touches.length) {
            touches[i].x = px;
            touches[i].y = py;
          } else if ((kind === 'up' || kind === 'cancel') && i < touches.length) touches.splice(i, 1);
          if (!isPrimary) return;
          mouse.x = px;
          mouse.y = py;
          if (kind === 'down') press(1);
          else if (kind === 'up' || kind === 'cancel') mouse.down[1] = 0;
          return;
        }
        mouse.x = px;
        mouse.y = py;
        const b = DOM_BUTTONS[button];
        if (kind === 'down' && b) press(b);
        else if (kind === 'up' && b) mouse.down[b] = 0;
        else if (kind === 'cancel') mouse.down.fill(0);
      },
      // wheel adds one step per event with deltaY != 0: +1 down, -1 up.
      wheel: function (deltaY) {
        if (deltaY > 0) mouse.z++;
        else if (deltaY < 0) mouse.z--;
      },
    };
    host.input.script(0);

    def('key_down', 'i', function (key) {
      return known(key) && down[key] > 0 ? -1 : 0;
    });
    def('key_hit', 'i', function (key) {
      if (!known(key) || hit[key] === 0) return 0;
      hit[key] = 0;
      return -1;
    });
    def('mouse_x', '', function () {
      return screenCoord(mouse.x, screenW());
    });
    def('mouse_y', '', function () {
      return screenCoord(mouse.y, screenH());
    });
    def('mouse_z', '', function () {
      return mouse.z | 0;
    });
    def('mouse_down', 'i', function (button) {
      return button >= 1 && button <= MOUSE_BUTTONS && mouse.down[button] > 0 ? -1 : 0;
    });
    def('mouse_hit', 'i', function (button) {
      if (button < 1 || button > MOUSE_BUTTONS || mouse.hit[button] === 0) return 0;
      mouse.hit[button] = 0;
      return -1;
    });
    def('joy_count', '', function () {
      const list = padList();
      let n = 0;
      if (list) {
        for (let i = 0; i < list.length; i++) if (list[i] && list[i].connected !== false) n++;
      }
      return n;
    });
    def('joy_down', 'ii', function (button, n) {
      if (button < 0 || button >= PAD_BUTTONS) return 0;
      const p = pad(n);
      const b = p && p.buttons ? p.buttons[button] : null;
      return b && b.pressed ? -1 : 0;
    });
    def('joy_axis', 'ii', function (axis, n) {
      if (axis < 0 || axis >= PAD_AXES) return 0;
      const p = pad(n);
      const v = p && p.axes ? Number(p.axes[axis]) : 0;
      return Number.isFinite(v) && Math.abs(v) >= DEAD_ZONE ? v : 0;
    });
    def('touch_count', '', function () {
      return touches.length;
    });
    def('touch_x', 'i', function (i) {
      return i >= 1 && i <= touches.length ? screenCoord(touches[i - 1].x, screenW()) : 0;
    });
    def('touch_y', 'i', function (i) {
      return i >= 1 && i <= touches.length ? screenCoord(touches[i - 1].y, screenH()) : 0;
    });
  }

  R.modules.input = installInput;
})();
