// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-files.js
// Synth Studio SID files (plan 0 section g, Files). pickOpen, pickSave, read, write, upload and download
// delegate to SynthStudioTrackerFiles.create({ctx, signal}) (reuse rule: main-thread bundle code only).
// This module adds folder picking, folder listing, drag and drop, IndexedDB drafts and recent files.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidFiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const FOLDER = 'Documents/Synth Studio';
  const DB_NAME = 'aurago-synth-sid';
  const STORE = 'drafts';
  const DRAFT_MAX = 1048576;
  const RECENT_KEY = 'aurago:synth-studio:sid-recent';
  const RECENT_MAX = 20;
  const READ_MAX = 1048576;

  const baseName = (p) => String(p || '').split('/').pop() || '';

  function fileError(code, cause) {
      const err = new Error('sid file: ' + code);
      err.code = code;
      if (cause) err.cause = cause;
      return err;
  }

  async function fileBytes(file) {
      if (file.size > READ_MAX) throw fileError('file_too_large');
      return { name: String(file.name || ''), bytes: new Uint8Array(await file.arrayBuffer()) };
  }

  let dbPromise = null;
  function openDb() {
      if (dbPromise) return dbPromise;
      const p = new Promise((resolve, reject) => {
          const idb = root.indexedDB;
          if (!idb) { reject(fileError('unavailable')); return; }
          let rejected = false;
          const req = idb.open(DB_NAME, 1);
          req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
          req.onsuccess = () => {
              const db = req.result;
              if (rejected) { try { db.close(); } catch (_err) { /* already closed */ } return; } // a late open after onblocked rejected
              // another tab upgrades the database: release it and forget the cached handle so a later open works
              db.onversionchange = () => { try { db.close(); } catch (_err) { /* already closed */ } if (dbPromise === p) dbPromise = null; };
              resolve(db);
          };
          req.onerror = () => { rejected = true; reject(req.error || fileError('unavailable')); };
          req.onblocked = () => { rejected = true; reject(fileError('unavailable')); };
      });
      dbPromise = p;
      p.catch(() => { if (dbPromise === p) dbPromise = null; });
      return p;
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
      const TF = root.SynthStudioTrackerFiles;
      if (!TF || typeof TF.create !== 'function') throw fileError('unavailable');
      const tk = TF.create({ ctx, signal });

      async function pickFolder(p) {
          if (typeof ctx.openFileDialog !== 'function') return null;
          const choice = await ctx.openFileDialog({ mode: 'select-folder', initialPath: FOLDER, title: p && p.title });
          if (!choice || choice.canceled) return null;
          return (choice.folder && choice.folder.path) || choice.path || null;
      }

      // Response of GET /api/desktop/files: {status, files:[{name, path, type:'file'|'directory', …}]}.
      async function list(path) {
          if (typeof ctx.api !== 'function') throw fileError('unavailable');
          const body = await ctx.api('/api/desktop/files?path=' + encodeURIComponent(String(path || '')), signal ? { signal } : undefined);
          const entries = Array.isArray(body && body.files) ? body.files : [];
          return entries.map((e) => {
              const kind = String(e.type || '').toLowerCase();
              return { name: String(e.name || baseName(e.path)), path: String(e.path || ''), isDir: kind === 'directory' || kind === 'folder' || !!e.is_dir };
          });
      }

      // Marks the element with data-sd-drop="1" while files hover over it. Returns off().
      // Optional onReject(names) hears the dropped files over READ_MAX (they are not read).
      function onDrop(element, handler, onReject) {
          const ac = new AbortController();
          const opt = { signal: ac.signal };
          const onAbort = () => ac.abort();
          if (signal) signal.addEventListener('abort', onAbort, { once: true });
          const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0);
          const clear = () => { delete element.dataset.sdDrop; };
          element.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); element.dataset.sdDrop = '1'; }, opt);
          element.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !element.contains(e.relatedTarget)) clear(); }, opt);
          element.addEventListener('drop', (e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
              clear();
              const dropped = Array.from(e.dataTransfer.files || []);
              const picked = dropped.filter((f) => f.size <= READ_MAX);
              if (typeof onReject === 'function' && picked.length < dropped.length) {
                  try { onReject(dropped.filter((f) => f.size > READ_MAX).map((f) => String(f.name || ''))); } catch (_err) { /* a notice must not break the drop */ }
              }
              if (!picked.length) return;
              Promise.all(picked.map(fileBytes)).then((all) => handler(all), () => {});
          }, opt);
          return () => { clear(); ac.abort(); if (signal) signal.removeEventListener('abort', onAbort); };
      }

      const drafts = {
          async save(windowId, draft) {
              const d = draft || {};
              if (!d.bytes || typeof d.bytes !== 'object') return false;
              const copy = new Uint8Array(d.bytes); // also accepts an ArrayBuffer, which has no .length
              if (copy.length > DRAFT_MAX) return false;
              const settings = d.settings && typeof d.settings === 'object' ? JSON.parse(JSON.stringify(d.settings)) : {};
              await inStore('readwrite', (s) => s.put({ bytes: copy.buffer, name: String(d.name || ''), settings, savedAt: Date.now() }, String(windowId || 'current')));
              return true;
          },
          // Returns a Promise (IndexedDB is asynchronous); see plan 2a notes.
          async load(windowId) {
              let v;
              try { v = await inStore('readonly', (s) => s.get(String(windowId || 'current'))); } catch (_err) { return null; }
              if (!v || !v.bytes) return null;
              return { bytes: new Uint8Array(v.bytes), name: String(v.name || ''), settings: v.settings || {}, savedAt: Number(v.savedAt) || 0 };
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

      return {
          pickOpen: (q) => tk.pickOpen(q), pickSave: (q) => tk.pickSave(q), read: (p, q) => tk.read(p, q), write: (p, b) => tk.write(p, b),
          upload: (q) => tk.upload(q), download: (n, b, m) => tk.download(n, b, m),
          pickFolder, list, onDrop, drafts, recent
      };
  }

  return { create, FOLDER, DB_NAME, STORE, DRAFT_MAX, RECENT_KEY, RECENT_MAX, READ_MAX };
});
