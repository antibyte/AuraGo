// SPDX-License-Identifier: MIT
// Synth Studio Tracker files (plan 0 section g, Files). Binary reads use GET /api/desktop/download
// (raw bytes + ETag); binary writes use multipart POST /api/desktop/upload (field `path` = folder,
// field `file` = bytes with the file name) through ctx.api, which adds If-None-Match: * and runs
// the desktop Replace/Copy conflict dialog. If-Match carries the version this instance last read
// or wrote. Also: host upload and download, drag and drop, IndexedDB drafts, recent files.
// Failures reject with err.code; `tr` and `notice` are accepted for API symmetry.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerFiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const FOLDER = 'Documents/Synth Studio';
  const DB_NAME = 'aurago-synth-tracker';
  const STORE = 'drafts';
  const DRAFT_MAX = 4 * 1024 * 1024;
  const RECENT_KEY = 'aurago:synth-studio:tracker-recent';
  const RECENT_MAX = 20;
  const READ_MAX = 64 * 1024 * 1024;

  const baseName = (p) => String(p || '').split('/').pop() || '';
  const dirName = (p) => String(p || '').split('/').slice(0, -1).join('/');
  const joinPath = (dir, name) => (dir ? dir + '/' + name : name);

  function fileError(code, cause) {
      const err = new Error('tracker file: ' + code);
      err.code = code;
      if (cause) err.cause = cause;
      return err;
  }

  async function readBounded(response, limit) {
      if (!response.body || typeof response.body.getReader !== 'function') {
          const buf = await response.arrayBuffer();
          if (buf.byteLength > limit) throw fileError('file_too_large');
          return new Uint8Array(buf);
      }
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > limit) {
              try { await reader.cancel(); } catch (_err) { /* stream already closed */ }
              throw fileError('file_too_large');
          }
          chunks.push(value);
      }
      const out = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.byteLength; }
      return out;
  }

  // Optional max (default READ_MAX) caps one file; a refusal carries the file name for the caller's notice.
  async function fileBytes(file, max) {
      if (file.size > (max || READ_MAX)) { const err = fileError('file_too_large'); err.fileName = String(file.name || ''); throw err; }
      return { name: String(file.name || ''), bytes: new Uint8Array(await file.arrayBuffer()) };
  }

  let dbPromise = null;
  function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve, reject) => {
          const idb = root.indexedDB;
          if (!idb) { reject(fileError('unavailable')); return; }
          const req = idb.open(DB_NAME, 1);
          req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error || fileError('unavailable'));
          req.onblocked = () => reject(fileError('unavailable'));
      });
      dbPromise.catch(() => { dbPromise = null; });
      return dbPromise;
  }

  function inStore(mode, fn) {
      return openDb().then((db) => new Promise((resolve, reject) => {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          tx.oncomplete = () => resolve(req ? req.result : undefined);
          tx.onerror = () => reject(tx.error || fileError('draft_failed'));
          tx.onabort = () => reject(tx.error || fileError('draft_failed'));
      }));
  }

  function create(opts) {
      const o = opts || {};
      const ctx = o.ctx || {};
      const signal = o.signal || null;
      const versions = new Map(); // path -> ETag of the bytes this instance last read or wrote

      async function read(path, readOpts) {
          const limit = (readOpts && readOpts.maxBytes) || READ_MAX;
          let res;
          try {
              res = await root.fetch('/api/desktop/download?path=' + encodeURIComponent(path), { credentials: 'same-origin', cache: 'no-store', signal });
          } catch (err) {
              if (err && err.name === 'AbortError') throw err;
              throw fileError('read_failed', err);
          }
          if (!res.ok) throw fileError('read_failed');
          const bytes = await readBounded(res, limit);
          const tag = res.headers && typeof res.headers.get === 'function' ? res.headers.get('ETag') : null;
          if (tag) versions.set(path, tag);
          return bytes;
      }

      async function write(path, bytes) {
          if (ctx.readonly) throw fileError('readonly');
          if (typeof ctx.api !== 'function') throw fileError('unavailable');
          const name = baseName(path);
          if (!name) throw fileError('bad_path');
          const form = new root.FormData();
          form.append('path', dirName(path));
          form.append('file', new root.Blob([bytes], { type: 'application/octet-stream' }), name);
          const known = versions.get(path);
          const saved = await ctx.api('/api/desktop/upload', { method: 'POST', body: form, headers: known ? { 'If-Match': known } : undefined, signal });
          const at = (saved && saved.path) || path;
          const version = (saved && saved.version) || null;
          if (version) versions.set(at, version);
          return { path: at, version };
      }

      async function pickOpen(p) {
          const q = p || {};
          if (typeof ctx.openFileDialog !== 'function') return null;
          const custom = Array.isArray(q.extensions) && q.extensions.length;
          const choice = await ctx.openFileDialog({
              title: q.title, initialPath: FOLDER, multiple: !!q.multiple, signal,
              filters: [{ label: q.filterLabel || (custom ? 'Modules' : 'ProTracker MOD'), extensions: custom ? q.extensions : ['mod'] }]
          });
          if (!choice || choice.canceled) return null;
          const paths = Array.isArray(choice.paths) && choice.paths.length ? choice.paths : (choice.path ? [choice.path] : []);
          if (!paths.length) return null;
          const out = [];
          // Optional q.maxBytes caps each read (default READ_MAX); a refusal carries the file name for the caller's notice.
          const readOpts = q.maxBytes ? { maxBytes: q.maxBytes } : undefined;
          for (const path of paths) {
              try { out.push({ name: baseName(path), path, bytes: await read(path, readOpts) }); }
              catch (err) { if (err && typeof err === 'object' && !err.fileName) err.fileName = baseName(path); throw err; }
          }
          return out;
      }

      async function pickSave(p) {
          const q = p || {};
          if (ctx.readonly || typeof ctx.saveFileDialog !== 'function') return null;
          const ext = String(q.extension || 'mod').replace(/^\./, '').toLowerCase();
          const choice = await ctx.saveFileDialog({
              title: q.title, initialPath: FOLDER, defaultName: q.defaultName || 'untitled.' + ext,
              defaultExtension: '.' + ext, filters: [{ label: ext.toUpperCase(), extensions: [ext] }], signal
          });
          if (!choice || choice.canceled || !choice.path) return null;
          return choice.path;
      }

      // Hidden file input like RB-338; call inside a user gesture. Resolves null on cancel.
      function upload(p) {
          const q = p || {};
          const doc = root.document;
          if (!doc) return Promise.resolve(null);
          const dialogs = root.AuraDesktopFileDialogs;
          if (dialogs && typeof dialogs.pickFiles === 'function') {
              return dialogs.pickFiles({ multiple: !!q.multiple, accept: q.accept || '', app: 'synth-studio', initialPath: 'Music' })
                  .then((files) => (files && files.length ? Promise.all(files.map((f) => fileBytes(f, q.maxBytes))) : null));
          }
          const input = doc.createElement('input');
          input.type = 'file';
          input.hidden = true;
          input.multiple = !!q.multiple;
          if (q.accept) input.accept = q.accept;
          doc.body.appendChild(input);
          return new Promise((resolve, reject) => {
              let done = false;
              const onFocus = () => root.setTimeout(() => { if (!input.files || !input.files.length) finish([]); }, 400);
              const finish = (files) => {
                  if (done) return;
                  done = true;
                  root.removeEventListener('focus', onFocus);
                  input.remove();
                  if (!files.length) { resolve(null); return; }
                  Promise.all(files.map((f) => fileBytes(f, q.maxBytes))).then(resolve, reject);
              };
              input.addEventListener('change', () => finish(Array.from(input.files || [])), { once: true });
              input.addEventListener('cancel', () => finish([]), { once: true });
              root.addEventListener('focus', onFocus);
              if (signal) signal.addEventListener('abort', () => finish([]), { once: true });
              input.click();
          });
      }

      function download(name, bytes, mime) {
          const doc = root.document;
          if (!doc) return;
          const url = root.URL.createObjectURL(new root.Blob([bytes], { type: mime || 'application/octet-stream' }));
          const a = doc.createElement('a');
          a.href = url;
          a.download = String(name || 'download');
          a.rel = 'noopener';
          doc.body.appendChild(a);
          a.click();
          a.remove();
          root.setTimeout(() => root.URL.revokeObjectURL(url), 4000);
      }

      // Companion files next to `path`, matched case-insensitively; returns the requested names.
      async function siblings(path, names) {
          const dir = dirName(path);
          const want = new Map((names || []).map((n) => [String(n).toLowerCase(), String(n)]));
          if (!want.size) return [];
          let listed = null;
          try {
              const body = await ctx.api('/api/desktop/files?path=' + encodeURIComponent(dir), { signal });
              listed = Array.isArray(body && body.files) ? body.files : [];
          } catch (_err) {
              listed = null;
          }
          const found = [];
          if (listed) {
              for (const entry of listed) {
                  const kind = String(entry.type || '').toLowerCase();
                  if (kind === 'directory' || kind === 'folder' || entry.is_dir) continue;
                  const name = String(entry.name || baseName(entry.path));
                  if (!want.has(name.toLowerCase())) continue;
                  try { found.push({ name: want.get(name.toLowerCase()), bytes: await read(joinPath(dir, name)) }); } catch (_err) { /* unreadable: skip */ }
              }
              return found;
          }
          for (const name of want.values()) {
              try { found.push({ name, bytes: await read(joinPath(dir, name)) }); } catch (_err) { /* not there */ }
          }
          return found;
      }

      // Marks the element with data-tk-drop="1" while files hover over it. Returns off().
      function onDrop(element, handler) {
          const ac = new AbortController();
          const opt = { signal: ac.signal };
          if (signal) signal.addEventListener('abort', () => ac.abort(), { once: true });
          const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0);
          const clear = () => { delete element.dataset.tkDrop; };
          element.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); element.dataset.tkDrop = '1'; }, opt);
          element.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !element.contains(e.relatedTarget)) clear(); }, opt);
          element.addEventListener('drop', (e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
              clear();
              const files = Array.from(e.dataTransfer.files || []).filter((f) => f.size <= READ_MAX);
              if (!files.length) return;
              Promise.all(files.map((f) => fileBytes(f))).then((list) => handler(list), () => {});
          }, opt);
          return () => { clear(); ac.abort(); };
      }

      const drafts = {
          async save(windowId, bytes, name) {
              if (!bytes || bytes.length > DRAFT_MAX) return false;
              const copy = new Uint8Array(bytes);
              await inStore('readwrite', (s) => s.put({ bytes: copy.buffer, name: String(name || ''), savedAt: Date.now() }, String(windowId || 'current')));
              return true;
          },
          async load(windowId) {
              let v;
              try { v = await inStore('readonly', (s) => s.get(String(windowId || 'current'))); } catch (_err) { return null; }
              if (!v || !v.bytes) return null;
              return { bytes: new Uint8Array(v.bytes), name: String(v.name || ''), savedAt: Number(v.savedAt) || 0 };
          },
          async clear(windowId) {
              try { await inStore('readwrite', (s) => s.delete(String(windowId || 'current'))); } catch (_err) { /* nothing stored */ }
          }
      };

      const recent = {
          list() {
              try {
                  const v = JSON.parse(root.localStorage.getItem(RECENT_KEY) || '[]');
                  if (!Array.isArray(v)) return [];
                  return v.filter((e) => e && typeof e.path === 'string').slice(0, RECENT_MAX)
                      .map((e) => ({ path: e.path, name: String(e.name || baseName(e.path)), at: Number(e.at) || 0 }));
              } catch (_err) {
                  return [];
              }
          },
          add(path, name) {
              if (!path) return;
              const next = [{ path: String(path), name: String(name || baseName(path)), at: Date.now() }]
                  .concat(recent.list().filter((e) => e.path !== path)).slice(0, RECENT_MAX);
              try { root.localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch (_err) { /* storage disabled */ }
          },
          clear() {
              try { root.localStorage.removeItem(RECENT_KEY); } catch (_err) { /* storage disabled */ }
          }
      };

      return { pickOpen, upload, read, write, pickSave, download, siblings, onDrop, drafts, recent };
  }

  return { create, FOLDER, DB_NAME, STORE, DRAFT_MAX, RECENT_KEY, RECENT_MAX, READ_MAX };
});
