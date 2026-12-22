// SPDX-License-Identifier: MIT
// SID Studio Player library (plan 4). The Classics, Demos, Folder and Recent lists beside the Player,
// the HVSC folder browser over the user's desktop files, and the lookups for a loaded tune: the shipped
// HVSC entry (hvsc/index.json, plan 5), a shipped demo (sid-demos/demos.json, plan 5), and the user's own
// DOCUMENTS/Songlengths.md5 and STIL.txt. Loaded before synth-studio-sid-player.js in the SID bundle.
// Contract (new in plan 4): SynthStudioSidLibrary.create(viewCtx, container, {open, say, prefs, savePrefs, changed})
// -> {el, ready, render(), resolve(keys), extensions(), uploadAccept(), hvscPathFor(path), partnerFor(path),
//     openFolder(path, quiet), pickFolder(), recentChanged(), dispose()}.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidLibrary = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const LIST_LIMIT = 400;            // rows per folder listing or list tab
  const SEARCH_LIMIT = 200;          // rows per search result
  const HEADER_BATCH = 40;           // PSID headers read per folder view
  const HEADER_CACHE = 4000;
  const DOC_MAX = 8 * 1024 * 1024;   // Songlengths.md5 and STIL.txt: the model's TEXT_MAX, so a read never outruns the parser
  const SEARCH_HEADER_CAP = 2000;    // PSID headers read for one folder search
  const TUNE_MAX = 1048576;          // SD_IO_BYTES
  const SEARCH_DELAY_MS = 200;
  const FALLBACK_EXTENSIONS = ['sid', 'psid', 'rsid', 'mus', 'str', 'prg', 'p00'];
  const HEADER_EXTENSIONS = ['sid', 'psid', 'rsid'];
  const TABS = ['classics', 'demos', 'folder', 'recent'];
  const TAB_KEYS = { classics: 'sd_pl_classics', demos: 'sd_pl_demos', folder: 'sd_pl_folder_tab', recent: 'sd_pl_recent' };
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';

  const baseName = (p) => String(p || '').split('/').pop() || '';
  const dirName = (p) => String(p || '').split('/').slice(0, -1).join('/');
  const extOf = (name) => { const n = baseName(name).toLowerCase(); const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1) : ''; };
  const stemOf = (name) => { const n = baseName(name).toLowerCase(); const i = n.lastIndexOf('.'); return i > 0 ? n.slice(0, i) : n; };
  const isPlayable = (name, exts) => (Array.isArray(exts) && exts.length ? exts : FALLBACK_EXTENSIONS).includes(extOf(name));
  const normText = (s) => String(s || '').toLowerCase().replace(/_/g, ' ');
  const words = (query) => normText(query).split(/\s+/).filter(Boolean);

  // ---- pure helpers (Node-tested: scripts/test-synth-studio-sid.mjs, p4LibraryHelpers) ----------------

  // Songlengths.md5 names every tune in a comment line ("; /MUSICIANS/H/Hubbard_Rob/Commando.sid") directly
  // above its "<md5>=<lengths>" line. The Player uses it for the HVSC-wide search and to find the STIL entry
  // of a file that was opened from somewhere else.
  function parseSonglengthIndex(text) {
      const pathByMd5 = new Map();
      const paths = [];
      let pending = '';
      for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
          const line = raw.trim();
          if (!line) continue;
          if (line[0] === ';') {
              const p = line.slice(1).trim();
              pending = p[0] === '/' ? p : '';
              continue;
          }
          const m = /^([0-9a-fA-F]{32})=/.exec(line);
          if (m && pending) {
              pathByMd5.set(m[1].toLowerCase(), pending);
              paths.push(pending);
          }
          pending = '';
      }
      return { pathByMd5, paths };
  }

  // Every search word must occur; "_" counts as a space (HVSC file names use underscores).
  function matchText(text, query) {
      const list = words(query);
      if (!list.length) return true;
      const hay = normText(text);
      return list.every((w) => hay.includes(w));
  }

  function searchPaths(paths, query, limit) {
      const list = words(query);
      const max = limit > 0 ? limit : SEARCH_LIMIT;
      const items = [];
      let total = 0;
      if (!list.length) return { items, total };
      for (const p of paths || []) {
          const hay = normText(p);
          if (!list.every((w) => hay.includes(w))) continue;
          total++;
          if (items.length < max) items.push(p);
      }
      return { items, total };
  }

  // The HVSC root is the folder named C64Music, or its C64Music child folder (case-insensitive, spec 6).
  function hvscRootOf(folder, entries) {
      const f = String(folder || '').replace(/\/+$/, '');
      if (baseName(f).toLowerCase() === 'c64music') return f;
      const child = (entries || []).find((e) => e && e.isDir && String(e.name).toLowerCase() === 'c64music');
      return child ? String(child.path || (f ? f + '/' : '') + child.name) : null;
  }

  // Desktop path under the HVSC root -> HVSC path ("/MUSICIANS/..."), else null.
  function hvscPathOf(rootPath, path) {
      const r = String(rootPath || '').replace(/\/+$/, '');
      const p = String(path || '');
      if (!r || p.length <= r.length + 1) return null;
      if (p.slice(0, r.length + 1).toLowerCase() !== (r + '/').toLowerCase()) return null;
      return '/' + p.slice(r.length + 1);
  }

  // MUS+STR (Compute!'s Sidplayer stereo pairs) travel together: the glue stores the companion as
  // "<stem>.str" (plan 0 a). For anything else the first playable file wins.
  function pairMusStr(list, exts) {
      const files = (Array.isArray(list) ? list : []).filter((f) => f && f.name);
      if (!files.length) return { main: null, companion: null };
      const mus = files.find((f) => extOf(f.name) === 'mus');
      if (mus) {
          const strs = files.filter((f) => extOf(f.name) === 'str');
          const str = strs.find((f) => stemOf(f.name) === stemOf(mus.name)) || strs[0] || null;
          return { main: mus, companion: str };
      }
      return { main: files.find((f) => isPlayable(f.name, exts)) || files[0], companion: null };
  }

  function lowerKeys(map) {
      const out = new Map();
      if (map && typeof map.forEach === 'function') map.forEach((value, key) => out.set(String(key).toLowerCase(), value));
      return out;
  }

  // STIL text for an HVSC path: the file entry, then the comment of its directory (keys end in "/").
  function stilText(map, hvscPath) {
      if (!map || !hvscPath) return null;
      const p = String(hvscPath).toLowerCase();
      const file = map.get(p) || null;
      const dirKey = p.slice(0, p.lastIndexOf('/') + 1);
      const dir = dirKey ? map.get(dirKey) || null : null;
      const parts = [file, dir].filter((s) => s && String(s).trim());
      return parts.length ? parts.join('\n\n') : null;
  }

  function indexTables(index, demos) {
      const shippedByMd5 = new Map();
      for (const t of index && Array.isArray(index.tunes) ? index.tunes : []) {
          if (t && t.md5) shippedByMd5.set(String(t.md5).toLowerCase(), t);
      }
      const demosBySha = new Map();
      for (const d of Array.isArray(demos) ? demos : []) {
          if (d && d.sha256Sid) demosBySha.set(String(d.sha256Sid).toLowerCase(), d);
      }
      return { shippedByMd5, demosBySha };
  }

  // Where a loaded tune's lengths and STIL text come from, in this order: the shipped HVSC entry, a shipped
  // demo, the user's Songlengths.md5, nothing (the Player then uses its seconds field, spec 6).
  function resolveTune(tables, keys) {
      const t = tables || {};
      const k = keys || {};
      const md5 = k.md5 ? String(k.md5).toLowerCase() : '';
      const sha = k.sha256 ? String(k.sha256).toLowerCase() : '';
      const out = { lengths: [], source: 'none', stil: null, hvscPath: k.hvscPath || null, demo: null };
      const shipped = k.shipped || (md5 && t.shippedByMd5 ? t.shippedByMd5.get(md5) || null : null);
      const demo = sha && t.demosBySha ? t.demosBySha.get(sha) || null : null;
      if (shipped) {
          out.lengths = Array.isArray(shipped.lengths) ? shipped.lengths.slice() : [];
          out.source = 'shipped';
          out.hvscPath = shipped.path || out.hvscPath;
          out.stil = shipped.stil || null;
      } else if (demo) {
          out.lengths = [];
          out.lengths[demo.subtune | 0] = demo.lengthMs | 0;
          out.source = 'demo';
      } else if (md5 && t.songDb && t.songDb.has(md5)) {
          out.lengths = t.songDb.get(md5).slice();
          out.source = 'hvsc';
      }
      out.demo = demo;
      if (!out.hvscPath && md5 && t.pathByMd5) out.hvscPath = t.pathByMd5.get(md5) || null;
      if (!out.stil) out.stil = stilText(t.stil, out.hvscPath);
      return out;
  }

  // ---- the lists ---------------------------------------------------------------------------------------

  function create(viewCtx, container, hooks) {
      const v = viewCtx;
      const tr = v.tr;
      const esc = v.esc;
      const fmt = (key, vars) => (typeof v.fmt === 'function' ? v.fmt(key, vars) : tr(key, vars));
      const h = hooks || {};
      const host = v.host;
      const files = v.files;
      const Model = () => v.model || root.SynthStudioSidModel;
      const prefs = h.prefs || {};
      const say = (text, tone) => { if (typeof h.say === 'function') h.say(text, tone); };
      const persist = () => { if (typeof h.savePrefs === 'function') h.savePrefs(); };
      const changed = () => { if (typeof h.changed === 'function') h.changed(); };
      const life = new AbortController();
      const headers = new Map();        // desktop path -> {title, author, released} | null (unreadable)
      let disposed = false;
      let tab = TABS.includes(prefs.tab) ? prefs.tab : 'classics';
      let index = null;
      let demos = [];
      let exts = FALLBACK_EXTENSIONS.slice();
      let songDb = null;
      let pathIndex = null;
      let stilMap = null;
      let tables = indexTables(null, []);
      let base = '';                    // the folder the user opened, or its C64Music child
      let hvscRoot = null;              // set when base is an HVSC C64Music folder
      let dir = '';                     // the folder shown
      let entries = [];
      let listToken = 0;
      let headerToken = 0;
      let docToken = 0;
      let restored = false;
      let query = '';
      let searchTimer = 0;

      const T = (key) => esc(tr(key));
      const on = (target, type, fn) => target.addEventListener(type, fn, { signal: life.signal });
      const el = document.createElement('section');
      el.className = 'ss-sd-pl-lib';
      el.setAttribute('aria-label', tr('sd_pl_lists'));
      el.innerHTML = '<div class="ss-seg ss-sd-pl-tabs" role="tablist">'
          + TABS.map((id) => '<button type="button" role="tab" class="ss-sd-pl-tab" data-sd-pl-tab="' + id + '" aria-selected="false">' + T(TAB_KEYS[id]) + '</button>').join('')
          + '</div>'
          + '<input type="search" class="ss-field ss-sd-pl-search" data-sd-pl="search" placeholder="' + T('sd_pl_search') + '" aria-label="' + T('sd_pl_search') + '">'
          + '<nav class="ss-sd-pl-crumbs" data-sd-pl-crumbs hidden></nav>'
          + TABS.map((id) => '<div class="ss-sd-pl-list" role="tabpanel" data-sd-pl-list="' + id + '" hidden></div>').join('');
      container.appendChild(el);
      const listEl = (id) => el.querySelector('[data-sd-pl-list="' + id + '"]');
      const searchEl = el.querySelector('[data-sd-pl="search"]');
      const crumbsEl = el.querySelector('[data-sd-pl-crumbs]');

      let picked = '', playing = '';    // "<attribute>=<value>" of the clicked and of the loaded entry
      // Names and header strings are untrusted: textContent only.
      function item(attrs, title, sub) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ss-sd-pl-item';
          for (const name of Object.keys(attrs)) {
              b.setAttribute(name, attrs[name]);
              if (playing === name + '=' + attrs[name]) b.setAttribute('aria-current', 'true');
          }
          const t = document.createElement('b');
          t.textContent = title;
          b.appendChild(t);
          if (sub) {
              const s = document.createElement('small');
              s.textContent = sub;
              b.appendChild(s);
          }
          return b;
      }

      function emptyNote(text) {
          const p = document.createElement('p');
          p.className = 'ss-sd-pl-empty';
          p.textContent = text;
          return p;
      }

      function fileItem(path, name, fallbackSub) {
          const head = headers.get(path);
          if (head && head.title) return item({ 'data-sd-hvsc-item': path }, head.title, [head.author, name].filter(Boolean).join(DOT));
          return item({ 'data-sd-hvsc-item': path }, name, fallbackSub || '');
      }

      function refreshTables() {
          const t = indexTables(index, demos);
          t.songDb = songDb;
          t.pathByMd5 = pathIndex ? pathIndex.pathByMd5 : null;
          t.stil = stilMap;
          tables = t;
      }

      function resolve(keys) {
          const k = Object.assign({}, keys || {});
          if (!k.hvscPath && k.path) k.hvscPath = hvscPathOf(hvscRoot, k.path);
          return resolveTune(tables, k);
      }

      function renderClassics() {
          const box = listEl('classics');
          box.textContent = '';
          const tunes = index && Array.isArray(index.tunes) ? index.tunes : [];
          if (!tunes.length) { box.appendChild(emptyNote(tr('sd_pl_classics_empty'))); return; }
          const hits = tunes.filter((t) => matchText([t.title, t.author, t.released, t.path].join(' '), query));
          if (!hits.length) { box.appendChild(emptyNote(tr('sd_pl_no_match'))); return; }
          for (const t of hits.slice(0, LIST_LIMIT)) {
              box.appendChild(item({ 'data-sd-hvsc-item': String(t.path) }, t.title || baseName(t.path), [t.author, t.released].filter(Boolean).join(DOT)));
          }
      }

      function renderDemos() {
          const box = listEl('demos');
          box.textContent = '';
          if (!demos.length) { box.appendChild(emptyNote(tr('sd_pl_demos_empty'))); return; }
          const hits = demos.filter((d) => matchText([d.title, d.style, d.id].join(' '), query));
          if (!hits.length) { box.appendChild(emptyNote(tr('sd_pl_no_match'))); return; }
          for (const d of hits) {
              const length = d.lengthMs > 0 ? Model().formatMs(d.lengthMs) : '';
              box.appendChild(item({ 'data-sd-pl-demo': String(d.id) }, d.title || d.id, [d.style, length].filter(Boolean).join(DOT)));
          }
      }

      function renderRecent() {
          const box = listEl('recent');
          box.textContent = '';
          const list = files.recent.list();
          if (!list.length) { box.appendChild(emptyNote(tr('sd_pl_recent_empty'))); return; }
          let shown = 0;
          list.forEach((r, i) => {
              const name = r.name || baseName(r.path);
              if (!matchText(name + ' ' + r.path, query)) return;
              box.appendChild(item({ 'data-sd-pl-recent': String(i) }, name, dirName(r.path)));
              shown++;
          });
          if (!shown) box.appendChild(emptyNote(tr('sd_pl_no_match')));
          const clear = document.createElement('button');
          clear.type = 'button';
          clear.className = 'ss-key is-small ss-sd-pl-clear';
          clear.setAttribute('data-sd-pl-recent-clear', '');
          clear.textContent = tr('sd_pl_recent_clear');
          box.appendChild(clear);
      }

      function renderCrumbs() {
          crumbsEl.textContent = '';
          const show = tab === 'folder' && !!base;
          crumbsEl.hidden = !show;
          if (!show) return;
          const add = (label, path) => {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'ss-sd-pl-crumb';
              b.setAttribute('data-sd-pl-crumb', path);
              b.textContent = label;
              crumbsEl.appendChild(b);
          };
          add(baseName(base) || base, base);
          let path = base;
          const rest = dir.length > base.length ? dir.slice(base.length + 1).split('/').filter(Boolean) : [];
          for (const part of rest) {
              path = path + '/' + part;
              add(part, path);
          }
      }

      function renderFolder() {
          const box = listEl('folder');
          box.textContent = '';
          renderCrumbs();
          if (!base) { box.appendChild(emptyNote(tr('sd_pl_folder_empty'))); return; }
          if (query) { renderFolderSearch(box); searchHeaders(); return; }
          if (dir && dir !== base) box.appendChild(item({ 'data-sd-pl-dir': dirName(dir) }, '..', tr('sd_pl_up')));
          const dirs = entries.filter((e) => e.isDir);
          const tunes = entries.filter((e) => !e.isDir && isPlayable(e.name, exts));
          const shownDirs = dirs.slice(0, LIST_LIMIT);
          const shownTunes = tunes.slice(0, LIST_LIMIT);
          for (const d of shownDirs) box.appendChild(item({ 'data-sd-pl-dir': d.path }, d.name + '/', ''));
          for (const f of shownTunes) box.appendChild(fileItem(f.path, f.name, ''));
          if (!dirs.length && !tunes.length) box.appendChild(emptyNote(tr('sd_pl_folder_none')));
          const hidden = dirs.length - shownDirs.length + tunes.length - shownTunes.length;
          if (hidden > 0) box.appendChild(emptyNote(fmt('sd_pl_more', { n: hidden })));
          readHeaders(shownTunes);
      }

      // Search in the Folder tab: the shown folder (name, title, author), every header read so far, and,
      // with an HVSC root and Songlengths.md5, all HVSC paths (spec 6).
      function renderFolderSearch(box) {
          const seen = new Set();
          const hits = [];
          const add = (path) => { if (!seen.has(path)) { seen.add(path); hits.push(path); } };
          for (const e of entries) {
              if (e.isDir || !isPlayable(e.name, exts)) continue;
              const head = headers.get(e.path);
              if (matchText(e.name + ' ' + (head ? head.title + ' ' + head.author : ''), query)) add(e.path);
          }
          headers.forEach((head, path) => {
              if (head && matchText(baseName(path) + ' ' + head.title + ' ' + head.author, query)) add(path);
          });
          let more = 0;
          if (hvscRoot && pathIndex && query.length >= 2) {
              const found = searchPaths(pathIndex.paths, query, SEARCH_LIMIT);
              for (const p of found.items) add(hvscRoot + p);
              more = found.total - found.items.length;
          }
          if (!hits.length) { box.appendChild(emptyNote(tr('sd_pl_no_match'))); return; }
          const shown = hits.slice(0, SEARCH_LIMIT);
          for (const path of shown) {
              const folder = dirName(path);
              box.appendChild(fileItem(path, baseName(path), folder.length > base.length ? folder.slice(base.length + 1) : ''));
          }
          more += hits.length - shown.length;
          if (more > 0) box.appendChild(emptyNote(fmt('sd_pl_more', { n: more })));
      }

      function render() {
          if (disposed) return;
          renderCrumbs();
          if (tab === 'classics') renderClassics();
          else if (tab === 'demos') renderDemos();
          else if (tab === 'folder') renderFolder();
          else renderRecent();
      }

      function setTab(id, save) {
          if (!TABS.includes(id) || disposed) return;
          tab = id;
          if (save !== false) { prefs.tab = id; persist(); }
          for (const b of el.querySelectorAll('[data-sd-pl-tab]')) {
              const sel = b.getAttribute('data-sd-pl-tab') === id;
              b.setAttribute('aria-selected', sel ? 'true' : 'false');
              b.classList.toggle('is-on', sel);
          }
          for (const name of TABS) listEl(name).hidden = name !== id;
          if (id === 'folder' && !base && prefs.folder && !restored) {
              restored = true;
              openFolder(prefs.folder, true);
          }
          render();
      }

      function clearSearch() {
          root.clearTimeout(searchTimer);
          query = '';
          searchEl.value = '';
      }

      function remember(path, head) {
          if (headers.size >= HEADER_CACHE) headers.delete(headers.keys().next().value);
          headers.set(path, head);
      }

      async function loadHeader(f) {
          try {
              const parsed = Model().parseSidHeader(await files.read(f.path, { maxBytes: TUNE_MAX }));
              if (parsed) return { title: String(parsed.title || ''), author: String(parsed.author || ''), released: String(parsed.released || '') };
          } catch (_err) { /* unreadable: cached as null */ }
          return null;
      }

      // A search in the Folder tab reads the unread headers of the shown folder, one file at a time under the
      // header token (a new query, a folder change or a re-render cancels it), and redraws after every batch.
      async function searchHeaders() {
          const token = ++headerToken;
          const q = query;
          const shown = dir;
          const todo = entries.filter((e) => !e.isDir && HEADER_EXTENSIONS.includes(extOf(e.name)) && !headers.has(e.path)).slice(0, SEARCH_HEADER_CAP);
          let sinceDraw = 0;
          const redraw = () => {
              const box = listEl('folder');
              box.textContent = '';
              renderFolderSearch(box);
          };
          for (const f of todo) {
              if (disposed || token !== headerToken || tab !== 'folder' || query !== q || dir !== shown) return;
              const head = await loadHeader(f);
              if (disposed || token !== headerToken || tab !== 'folder' || query !== q || dir !== shown) return;
              remember(f.path, head);
              if (++sinceDraw >= HEADER_BATCH) { sinceDraw = 0; redraw(); }
          }
          if (sinceDraw > 0) redraw();
      }

      // Titles and authors come from the PSID headers, read on demand (spec 6), one file at a time.
      async function readHeaders(list) {
          const token = ++headerToken;
          const todo = list.filter((f) => HEADER_EXTENSIONS.includes(extOf(f.name)) && !headers.has(f.path)).slice(0, HEADER_BATCH);
          for (const f of todo) {
              if (disposed || token !== headerToken) return;
              const head = await loadHeader(f);
              if (disposed || token !== headerToken) return;
              remember(f.path, head);
              if (tab !== 'folder' || query) continue;
              for (const b of listEl('folder').querySelectorAll('[data-sd-hvsc-item]')) {
                  if (b.getAttribute('data-sd-hvsc-item') === f.path) { b.replaceWith(fileItem(f.path, f.name, '')); break; }
              }
          }
      }

      function sortEntries(list) {
          return list.filter((e) => e && e.name && e.name[0] !== '.').slice().sort((a, b) => {
              if (!!a.isDir !== !!b.isDir) return a.isDir ? -1 : 1;
              return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base', numeric: true });
          });
      }

      async function showDir(path, listed) {
          const token = ++listToken;
          let list = listed || null;
          if (!list) {
              try { list = await files.list(path); } catch (_err) { list = null; }
          }
          if (disposed || token !== listToken) return;
          if (!list) { say(fmt('sd_pl_err_read', { name: path }), 'error'); return; }
          dir = path;
          entries = sortEntries(list);
          if (tab === 'folder') renderFolder();
      }

      async function openFolder(path, quiet) {
          const target = String(path || '').replace(/\/+$/, '');
          if (!target || disposed) return false;
          restored = true;
          let listed;
          try {
              listed = await files.list(target);
          } catch (_err) {
              if (!quiet) say(fmt('sd_pl_err_read', { name: target }), 'error');
              return false;
          }
          if (disposed) return false;
          docToken++;                    // a loadDocuments of the previous root must not install its data or notices
          hvscRoot = hvscRootOf(target, listed);
          base = hvscRoot || target;
          songDb = null;
          pathIndex = null;
          stilMap = null;
          refreshTables();
          prefs.folder = target;
          persist();
          clearSearch();
          if (tab !== 'folder') setTab('folder');
          await showDir(base, base === target ? listed : null);
          if (hvscRoot) loadDocuments(hvscRoot, quiet);
          else changed();
          return true;
      }

      async function pickFolder() {
          let path = null;
          try { path = await files.pickFolder({ title: tr('sd_pl_folder_title') }); } catch (_err) { path = null; }
          if (path && !disposed) await openFolder(path, false);
      }

      // DOCUMENTS/Songlengths.md5 and DOCUMENTS/STIL.txt of the HVSC root (spec 6 and 11). Both files are
      // Latin-1 text. Without Songlengths.md5 the browser still works and lengths use the seconds field.
      async function loadDocuments(rootPath, quiet) {
          const token = ++docToken;
          const find = (list, name, wantDir) => (list || []).find((e) => !!e.isDir === wantDir && String(e.name).toLowerCase() === name);
          let docs = null;
          try {
              const top = await files.list(rootPath);
              const d = find(top, 'documents', true);
              docs = d ? await files.list(d.path) : null;
          } catch (_err) {
              docs = null;
          }
          if (disposed || token !== docToken) return;
          const lengthsEntry = find(docs, 'songlengths.md5', false);
          const stilEntry = find(docs, 'stil.txt', false);
          const latin1 = new TextDecoder('latin1');
          let tooLarge = '';
          const readDoc = async (entry) => {
              try {
                  return latin1.decode(await files.read(entry.path, { maxBytes: DOC_MAX }));
              } catch (err) {
                  if (err && err.code === 'file_too_large' && !tooLarge) tooLarge = String(entry.name);
                  throw err;
              }
          };
          if (lengthsEntry) {
              try {
                  const text = await readDoc(lengthsEntry);
                  if (disposed || token !== docToken) return;
                  songDb = Model().parseSonglengths(text);
                  pathIndex = parseSonglengthIndex(text);
              } catch (_err) {
                  songDb = null;
                  pathIndex = null;
              }
          }
          if (stilEntry) {
              try {
                  const text = await readDoc(stilEntry);
                  if (disposed || token !== docToken) return;
                  stilMap = lowerKeys(Model().parseStil(text));
              } catch (_err) {
                  stilMap = null;
              }
          }
          refreshTables();
          if (!quiet) {
              if (tooLarge) say(fmt('sd_pl_err_read', { name: tooLarge }), 'error');
              else if (!songDb) say(tr('sd_pl_hvsc_no_docs'));
              else say(fmt('sd_pl_hvsc_found', { n: songDb.size }) + (stilMap ? ' ' + tr('sd_pl_hvsc_stil') : ''));
          }
          changed();
      }

      // The partner of a .mus or .str file from the same desktop folder, matched by stem.
      async function partnerFor(path) {
          const ext = extOf(path);
          if (!path || (ext !== 'mus' && ext !== 'str')) return null;
          const want = ext === 'mus' ? 'str' : 'mus';
          let list;
          try { list = await files.list(dirName(path)); } catch (_err) { return null; }
          const hit = (list || []).find((e) => !e.isDir && extOf(e.name) === want && stemOf(e.name) === stemOf(path));
          if (!hit) return null;
          try {
              return { name: String(hit.name), path: String(hit.path), bytes: await files.read(hit.path, { maxBytes: TUNE_MAX }) };
          } catch (_err) {
              return null;
          }
      }

      async function loadExtensions() {
          try {
              const res = await root.fetch(host.versioned(host.ASSETS.manifest));
              const m = res && res.ok ? await res.json() : null;
              const list = m && m.engines && m.engines.sidplay && m.engines.sidplay.extensions;
              if (Array.isArray(list) && list.length) exts = list.map((e) => String(e).toLowerCase().replace(/^\./, '')).filter(Boolean);
          } catch (_err) {
              /* keep FALLBACK_EXTENSIONS */
          }
      }

      async function openClassic(path) {
          const t = (index && Array.isArray(index.tunes) ? index.tunes : []).find((x) => x.path === path);
          if (!t) return;
          let bytes;
          try { bytes = await host.fetchBytes(host.ASSETS.hvsc + t.file); } catch (_err) { say(fmt('sd_pl_err_read', { name: t.title || t.file }), 'error'); return; }
          if (!disposed) await h.open(bytes, baseName(t.path), { subtune: t.startSubtune | 0, shipped: t });
      }

      async function openDemo(id) {
          const d = demos.find((x) => String(x.id) === id);
          if (!d) return;
          let bytes;
          try { bytes = await host.fetchBytes(host.ASSETS.demos + d.sid); } catch (_err) { say(fmt('sd_pl_err_read', { name: d.sid }), 'error'); return; }
          if (!disposed) await h.open(bytes, d.sid, { subtune: d.subtune | 0 });
      }

      async function openPath(path, name) {
          let bytes;
          try {
              bytes = await files.read(path, { maxBytes: TUNE_MAX });
          } catch (err) {
              say(fmt(err && err.code === 'file_too_large' ? 'sd_pl_err_too_large' : 'sd_pl_err_read', { name }), 'error');
              return;
          }
          if (!disposed) await h.open(bytes, name, { path });
      }

      function openRecent(i) {
          const entry = files.recent.list()[i];
          if (entry && entry.path) openPath(entry.path, entry.name || baseName(entry.path));
      }

      on(el, 'click', (e) => {
          const b = e.target.closest('button');
          if (!b || !el.contains(b) || b.disabled) return;
          const key = ['data-sd-hvsc-item', 'data-sd-pl-demo', 'data-sd-pl-recent'].find((name) => b.hasAttribute(name));
          // the opened tune moves to the top of the recent list
          if (key) picked = key === 'data-sd-pl-recent' ? key + '=0' : key + '=' + b.getAttribute(key);
          if (b.hasAttribute('data-sd-pl-tab')) setTab(b.getAttribute('data-sd-pl-tab'));
          else if (b.hasAttribute('data-sd-pl-crumb')) { clearSearch(); showDir(b.getAttribute('data-sd-pl-crumb')); }
          else if (b.hasAttribute('data-sd-pl-dir')) { clearSearch(); showDir(b.getAttribute('data-sd-pl-dir')); }
          else if (b.hasAttribute('data-sd-pl-demo')) openDemo(b.getAttribute('data-sd-pl-demo'));
          else if (b.hasAttribute('data-sd-pl-recent-clear')) { files.recent.clear(); renderRecent(); }
          else if (b.hasAttribute('data-sd-pl-recent')) openRecent(Number(b.getAttribute('data-sd-pl-recent')));
          else if (b.hasAttribute('data-sd-hvsc-item')) {
              const path = b.getAttribute('data-sd-hvsc-item');
              if (b.closest('[data-sd-pl-list="classics"]')) openClassic(path);
              else openPath(path, baseName(path));
          }
      });
      on(searchEl, 'input', () => {
          root.clearTimeout(searchTimer);
          searchTimer = root.setTimeout(() => { query = searchEl.value.trim(); render(); }, SEARCH_DELAY_MS);
      });
      on(searchEl, 'keydown', (e) => {
          if (e.key !== 'Escape' || !searchEl.value) return;
          e.preventDefault();
          e.stopPropagation();
          clearSearch();
          render();
      });

      const ready = Promise.all([
          Promise.resolve().then(() => host.hvscIndex()).catch(() => null),
          Promise.resolve().then(() => host.demos()).catch(() => []),
          loadExtensions()
      ]).then(([idx, list]) => {
          if (disposed) return;
          index = idx && Array.isArray(idx.tunes) ? idx : null;
          demos = Array.isArray(list) ? list.filter((d) => d && d.id && d.sid) : [];
          refreshTables();
          render();
          changed();
      });

      function dispose() {
          if (disposed) return;
          disposed = true;
          root.clearTimeout(searchTimer);
          listToken++;
          headerToken++;
          docToken++;
          life.abort();
          el.remove();
      }

      setTab(tab, false);
      return {
          el,
          ready,
          render,
          resolve,
          extensions: () => exts.slice(),
          uploadAccept: () => exts.map((e) => '.' + e).join(','),
          hvscPathFor: (path) => hvscPathOf(hvscRoot, path),
          partnerFor,
          openFolder,
          pickFolder,
          // The player loaded a tune: mark the entry it came from (none when it came from a dialog or a drop).
          opened() {
              playing = picked;
              picked = '';
              for (const b of el.querySelectorAll('.ss-sd-pl-item')) {
                  const on = !!playing && b.getAttribute(playing.slice(0, playing.indexOf('='))) === playing.slice(playing.indexOf('=') + 1);
                  if (on) b.setAttribute('aria-current', 'true');
                  else b.removeAttribute('aria-current');
              }
          },
          recentChanged: () => { if (tab === 'recent') renderRecent(); },
          dispose
      };
  }

  return {
      create,
      TABS,
      LIST_LIMIT,
      SEARCH_LIMIT,
      HEADER_BATCH,
      DOC_MAX,
      helpers: { parseSonglengthIndex, matchText, searchPaths, hvscRootOf, hvscPathOf, pairMusStr, isPlayable, extOf, lowerKeys, stilText, indexTables, resolveTune }
  };
});
