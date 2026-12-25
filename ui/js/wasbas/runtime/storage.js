// WasBas storage (P4c Part 0 sections 8.2-8.5; P4b-29, P4b-30). Classic script loaded after qb-screen.js: the 13
// imports of module "wb_io" on the program's store {data, files}. data holds SaveData values by key; files holds
// the QB text files of OPEN, PRINT #, WRITE #, INPUT #, LINE INPUT #, EOF, LOF, FREEFILE and KILL. DOM-free, so
// Node loads it through vm. The store comes from options.store ({version, data, files}: the IDE's copy; anything
// else is an empty store) and lives in memory only. This file never touches a file system, the network or browser
// storage, and a name is only ever a Map key. host.storage.snapshot() hands the committed store to the runner,
// which posts it to the IDE (wb:store, Part K). The name rule, the quota, the unit counts, the error numbers and
// their order mirror internal/wasbas/host/storage.go and files.go exactly (P4c Part J contract).
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const MAX_UNITS = 1048576; // quota: UTF-16 units over every data key and value, file name and content
  const KEY_MAX = 64; // longest data key and file name, in units
  const FILES = 255; // QB file numbers are 1..255
  const ZONE = 14; // the PRINT # comma zone
  const INPUT = 1;
  const APPEND = 3;

  function fail(number, stmt) {
    throw new R.WasBasRuntimeError(number, stmt);
  }

  // fileName returns the stored form of a QB file name, or null (error 64): without leading and trailing spaces
  // (U+0020 only), 1..64 units of A-Z a-z 0-9 _ - ., not starting with '.', in lower case. Go: StoreFileName.
  function fileName(name) {
    let i = 0;
    let j = name.length;
    while (i < j && name.charCodeAt(i) === 32) i++;
    while (j > i && name.charCodeAt(j - 1) === 32) j--;
    if (j - i < 1 || j - i > KEY_MAX || name.charCodeAt(i) === 46) return null;
    let out = '';
    for (let k = i; k < j; k++) {
      let c = name.charCodeAt(k);
      if (c >= 65 && c <= 90) c += 32;
      else if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 45 || c === 46)) return null;
      out += String.fromCharCode(c);
    }
    return out;
  }

  // validKey reports whether a data key has 1..64 units (else error 5).
  function validKey(key) {
    return key.length >= 1 && key.length <= KEY_MAX;
  }

  // createStore copies src.data and src.files into Maps. An entry whose value is not a String, whose data key does
  // not have 1..64 units or whose file name is not in stored form is dropped; the quota is not checked (Go:
  // loadStore). stored counts the committed units, pending the units the open writers add over their base.
  function createStore(src) {
    const st = { data: new Map(), files: new Map(), stored: 0, pending: 0, open: new Array(FILES + 1).fill(null), changes: 0 };
    const data = src && typeof src.data === 'object' && src.data !== null ? src.data : {};
    for (const key of Object.keys(data)) {
      const value = data[key];
      if (typeof value !== 'string' || !validKey(key)) continue;
      st.data.set(key, value);
      st.stored += key.length + value.length;
    }
    const files = src && typeof src.files === 'object' && src.files !== null ? src.files : {};
    for (const name of Object.keys(files)) {
      const text = files[name];
      if (typeof text !== 'string' || fileName(name) !== name) continue;
      st.files.set(name, text);
      st.stored += name.length + text.length;
    }
    return st;
  }

  // over reports whether growing the store by delta units passes the quota. Only growth can fail.
  function over(st, delta) {
    return delta > 0 && st.stored + st.pending + delta > MAX_UNITS;
  }

  // using reports whether a slot has the file open; writers limits the check to OUTPUT and APPEND slots.
  function using(st, name, writers) {
    for (let n = 1; n <= FILES; n++) {
      const f = st.open[n];
      if (f && f.name === name && (!writers || f.mode !== INPUT)) return true;
    }
    return false;
  }

  // slot returns the file open as num, or throws 52 for a number outside 1..255 or not open; dir 'r' or 'w' throws
  // 54 for the wrong direction.
  function slot(st, num, stmt, dir) {
    const f = num >= 1 && num <= FILES ? st.open[num] : null;
    if (!f) fail(52, stmt);
    if ((dir === 'r' && f.mode !== INPUT) || (dir === 'w' && f.mode === INPUT)) fail(54, stmt);
    return f;
  }

  // add appends text to the writer f, or throws 61 when that passes the quota.
  function add(st, f, text, stmt) {
    const p = Math.max(0, f.name.length + f.text.length + text.length - f.base);
    if (over(st, p - f.pend)) fail(61, stmt);
    f.text += text;
    st.pending += p - f.pend;
    f.pend = p;
  }

  // close empties slot n; a writer's text becomes the file's content (P4b-30). It never fails or grows the store.
  function close(st, n) {
    const f = st.open[n];
    if (!f) return;
    st.open[n] = null;
    if (f.mode === INPUT) return;
    st.pending -= f.pend;
    st.stored += f.name.length + f.text.length - f.base;
    st.files.set(f.name, f.text);
    st.changes++;
  }

  // readLine returns the text from pos to the next LF without a CR right before it, and the position after the LF.
  function readLine(t, pos) {
    let end = t.indexOf('\n', pos);
    if (end < 0) end = t.length;
    const next = end < t.length ? end + 1 : end;
    if (end > pos && t.charCodeAt(end - 1) === 13) end--;
    return { item: t.slice(pos, end), pos: next };
  }

  // readItem reads one INPUT # item from pos, or returns null at the end. Go: scanItem, whose comment has the rules.
  function readItem(t, pos, numeric) {
    while (pos < t.length && (t.charCodeAt(pos) === 32 || t.charCodeAt(pos) === 13 || t.charCodeAt(pos) === 10)) pos++;
    if (pos >= t.length) return null;
    let item;
    if (t.charCodeAt(pos) === 34) {
      let end = t.indexOf('"', pos + 1);
      if (end < 0) end = t.length;
      item = t.slice(pos + 1, end);
      pos = Math.min(end + 1, t.length);
    } else {
      let end = pos;
      while (end < t.length) {
        const c = t.charCodeAt(end);
        if (c === 44 || c === 13 || c === 10 || (numeric && c === 32)) break;
        end++;
      }
      let k = end;
      while (k > pos && t.charCodeAt(k - 1) === 32) k--;
      item = t.slice(pos, k);
      pos = end;
    }
    while (pos < t.length && t.charCodeAt(pos) === 32) pos++;
    if (pos < t.length && t.charCodeAt(pos) === 44) {
      pos++;
    } else if (pos < t.length && t.charCodeAt(pos) === 13) {
      pos++;
      if (pos < t.length && t.charCodeAt(pos) === 10) pos++;
    } else if (pos < t.length && t.charCodeAt(pos) === 10) {
      pos++;
    }
    return { item: item, pos: pos };
  }

  // plain turns a Map into a fresh plain object; defineProperty keeps a key such as "__proto__" an own property.
  function plain(map) {
    const out = {};
    for (const [key, value] of map) Object.defineProperty(out, key, { value: value, enumerable: true, writable: true, configurable: true });
    return out;
  }

  function installStorage(host, options) {
    if (!host.imports.wb_io) host.imports.wb_io = {};
    const st = createStore(options ? options.store : null);
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_io', name, sig, fn);
    };

    def('open', 'siit', function (name, mode, num, stmt) {
      if (mode < INPUT || mode > APPEND) fail(5, stmt);
      if (num < 1 || num > FILES) fail(52, stmt);
      if (st.open[num]) fail(55, stmt);
      const n = fileName(name);
      if (n === null) fail(64, stmt);
      const exists = st.files.has(n);
      if (mode === INPUT) {
        if (using(st, n, true)) fail(55, stmt);
        if (!exists) fail(53, stmt);
        st.open[num] = { name: n, mode: mode, text: st.files.get(n), pos: 0, base: 0, pend: 0 };
        return;
      }
      if (using(st, n, false)) fail(55, stmt);
      const base = exists ? n.length + st.files.get(n).length : 0;
      const text = mode === APPEND && exists ? st.files.get(n) : '';
      const p = Math.max(0, n.length + text.length - base);
      if (over(st, p)) fail(61, stmt);
      st.pending += p;
      st.open[num] = { name: n, mode: mode, text: text, pos: 0, base: base, pend: p };
    });
    def('close', 'i', function (num) {
      if (num === 0) {
        for (let n = 1; n <= FILES; n++) close(st, n);
      } else if (num >= 1 && num <= FILES) {
        close(st, num);
      }
    });
    def('write', 'ist', function (num, text, stmt) {
      add(st, slot(st, num, stmt, 'w'), text, stmt);
    });
    def('zone', 'it', function (num, stmt) {
      const f = slot(st, num, stmt, 'w');
      const col = f.text.length - f.text.lastIndexOf('\n') - 1;
      add(st, f, ' '.repeat(ZONE - (col % ZONE)), stmt);
    });
    def('read_line', 'it', function (num, stmt) {
      const f = slot(st, num, stmt, 'r');
      if (f.pos >= f.text.length) fail(62, stmt);
      const r = readLine(f.text, f.pos);
      f.pos = r.pos;
      return host.writeStr(r.item);
    });
    def('read_item', 'iit', function (num, numeric, stmt) {
      const f = slot(st, num, stmt, 'r');
      const r = readItem(f.text, f.pos, numeric !== 0);
      if (r === null) fail(62, stmt);
      f.pos = r.pos;
      return host.writeStr(r.item);
    });
    def('eof', 'it', function (num, stmt) {
      const f = slot(st, num, stmt, 'r');
      return f.pos >= f.text.length ? -1 : 0;
    });
    def('lof', 'it', function (num, stmt) {
      return slot(st, num, stmt, '').text.length;
    });
    def('freefile', 't', function (stmt) {
      for (let n = 1; n <= FILES; n++) {
        if (!st.open[n]) return n;
      }
      return fail(67, stmt);
    });
    def('kill', 'st', function (name, stmt) {
      const n = fileName(name);
      if (n === null) fail(64, stmt);
      if (using(st, n, false)) fail(55, stmt);
      if (!st.files.has(n)) fail(53, stmt);
      st.stored -= n.length + st.files.get(n).length;
      st.files.delete(n);
      st.changes++;
    });
    def('save_data', 'sst', function (key, value, stmt) {
      if (!validKey(key)) fail(5, stmt);
      const old = st.data.has(key) ? key.length + st.data.get(key).length : 0;
      const delta = key.length + value.length - old;
      if (over(st, delta)) fail(61, stmt);
      st.data.set(key, value);
      st.stored += delta;
      st.changes++;
    });
    def('load_data', 's', function (key) {
      // Only the IDE's dedicated preview opts into a transient, read-only parameter stream.
      if (key === 'fx' && options?.effectValues) return host.writeStr(options.effectValues());
      const value = st.data.get(key);
      return host.writeStr(value === undefined ? '' : value);
    });
    def('delete_data', 'st', function (key, stmt) {
      if (!validKey(key)) fail(5, stmt);
      if (!st.data.has(key)) return;
      st.stored -= key.length + st.data.get(key).length;
      st.data.delete(key);
      st.changes++;
    });

    // host.storage is the runner's view (Part K): changes counts committed changes, units() is the quota measure,
    // snapshot() a fresh {version: 1, data, files} of the committed store, closeAll() CLOSE 0 at the end of a run.
    host.storage = {
      get changes() {
        return st.changes;
      },
      units: function () {
        return st.stored + st.pending;
      },
      snapshot: function () {
        return { version: 1, data: plain(st.data), files: plain(st.files) };
      },
      closeAll: function () {
        for (let n = 1; n <= FILES; n++) close(st, n);
      },
    };
  }

  R.storeFileName = fileName;
  R.STORE_MAX_UNITS = MAX_UNITS;
  R.modules.storage = installStorage;
})();
