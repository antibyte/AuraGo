/* Right-sidebar panels of the Notes app that need the note index: tasks, backlinks and outgoing links.
   Outline, info and assistant stay in notes.js. Rows use data-note-path (opens the note), data-create-wiki
   (creates the missing note) and data-attachment-path (opens an attachment), handled by the app's click handler. */
(function () {
    'use strict';
    const DIR = 'Documents/Notes';
    const generations = new WeakMap(), unlinkedOpen = new WeakMap();
    const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const basename = path => String(path || '').split('/').pop();
    const folderOf = path => { const parts = String(path || '').split('/'); parts.pop(); const rel = parts.join('/'); return rel.startsWith(DIR + '/') ? rel.slice(DIR.length + 1) : rel === DIR ? '' : rel; };
    const noteName = path => basename(path).replace(/\.md$/i, '');
    // A new render of the same container invalidates every async step of the previous one.
    function begin(container) { const gen = (generations.get(container) || 0) + 1; generations.set(container, gen); return () => generations.get(container) === gen && container.isConnected; }

    function stripFrontmatter(content) { return window.NotesFrontmatter ? window.NotesFrontmatter.strip(String(content || '')) : String(content || ''); }

    // Lines of a note that contain a link resolving to target (code blocks skipped), trimmed for display.
    function contexts(content, from, target, index, limit = 3) {
        const lines = stripFrontmatter(content).split('\n'), found = [];
        let fence = '';
        for (const raw of lines) {
            const line = raw.replace(/\r$/, ''), trimmed = line.trim(), mark = /^(```+|~~~+)/.exec(trimmed);
            if (mark) { fence = !fence ? mark[1][0] : trimmed[0] === fence ? '' : fence; continue; }
            if (fence || !trimmed) continue;
            let hit = false;
            for (const match of line.matchAll(/(!?)\[\[([^\[\]\n]{1,500})\]\]/g)) if (index.resolve(from, match[2], !!match[1], 'wiki') === target) { hit = true; break; }
            if (!hit) for (const match of line.matchAll(/(!?)\[[^\]\n]*\]\(([^)\s]+)/g)) if (index.resolve(from, match[2].replace(/^<|>$/g, ''), !!match[1], 'markdown') === target) { hit = true; break; }
            if (hit) { found.push(trimmed.length > 180 ? trimmed.slice(0, 177) + '…' : trimmed); if (found.length >= limit) break; }
        }
        return found;
    }

    // One context line as safe HTML: everything is escaped; wikilinks show their display text, light inline marks are stripped,
    // #tags become small chips. Links resolving to `target` (the note whose backlinks are shown) are emphasised.
    const INLINE = /(!?)\[\[([^\[\]\n]{1,500})\]\]|(!?)\[([^\]\n]*)\]\(([^)\s]+)[^)]*\)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|==([^=\n]+)==|\*([^*\n]+)\*|(^|[\s(])#([\p{L}\p{N}_\/-]*[\p{L}_\/-][\p{L}\p{N}_\/-]*)/gu;
    function contextHtml(line, from, target, index, esc = escapeHTML) {
        const text = String(line == null ? '' : line);
        let out = '', pos = 0;
        const resolves = (value, embed, kind) => { try { return !!index && !!target && index.resolve(from, value, !!embed, kind) === target; } catch (_) { return false; } };
        for (const m of text.matchAll(INLINE)) {
            out += esc(text.slice(pos, m.index));
            pos = m.index + m[0].length;
            if (m[2] !== undefined) {
                const parsed = window.NotesIndex ? window.NotesIndex.parseWikiValue(m[2]) : {target: m[2], subpath: '', alias: ''};
                const shown = (parsed.alias || (parsed.target ? parsed.target + (parsed.subpath ? ' › ' + parsed.subpath : '') : parsed.subpath) || m[2]).trim();
                out += '<span class="notes-context-link' + (resolves(m[2], m[1], 'wiki') ? ' is-current' : '') + '">' + esc(shown) + '</span>';
            } else if (m[5] !== undefined) {
                const href = m[5].replace(/^<|>$/g, '');
                out += '<span class="notes-context-link' + (resolves(href, m[3], 'markdown') ? ' is-current' : '') + '">' + esc(m[4] || href) + '</span>';
            } else if (m[13] !== undefined) {
                out += esc(m[12]) + '<span class="notes-context-tag">#' + esc(m[13]) + '</span>';
            } else {
                out += esc(m[6] ?? m[7] ?? m[8] ?? m[9] ?? m[10] ?? m[11]);
            }
        }
        return out + esc(text.slice(pos));
    }

    function row(esc, attrs, title, sub, extra = '') {
        return '<button type="button" class="notes-link-row" ' + attrs + '><span class="notes-link-main"><strong>' + esc(title) + '</strong>' + extra + '</span>' + (sub ? '<span class="notes-link-sub">' + esc(sub) + '</span>' : '') + '</button>';
    }

    // opts: {tr, esc, index, path, request, signal}
    // Identity of what the backlinks list shows: the linking notes with their modified time and mention count.
    function backlinksSignature(index, path) {
        if (!path || !index) return '';
        return path + '\n' + index.backlinks(path).map(item => [item.path, index.note?.(item.path)?.modified || '', item.count].join('|')).join('\n');
    }
    function backlinks(container, opts) {
        const alive = begin(container), esc = opts.esc || escapeHTML, tr = opts.tr, index = opts.index, path = opts.path;
        if (!path || !index) { container.textContent = ''; return; }
        const linked = index.backlinks(path);
        container.innerHTML = '<section class="notes-linked" data-linked><h3>' + esc(tr('linked_mentions')) + ' <span class="notes-count">' + linked.length + '</span></h3>' +
            (linked.length ? linked.map(item => '<div class="notes-link-item" data-linked-item="' + esc(item.path) + '">' + row(esc, 'data-note-path="' + esc(item.path) + '"', item.title || noteName(item.path), folderOf(item.path), '<span class="notes-count" title="' + esc(tr('mentions_count', {count: item.count})) + '">' + item.count + '</span>') + '<div class="notes-link-contexts" data-contexts></div></div>').join('') : '<p class="notes-muted">' + esc(tr('no_backlinks')) + '</p>') + '</section>' +
            '<details class="notes-unlinked" data-unlinked><summary>' + esc(tr('unlinked_mentions')) + '</summary><div data-unlinked-body></div></details>';
        // Context lines are fetched lazily, one note at a time; opts.cache keeps them per (target, note, modified, count).
        const cache = opts.cache, show = (item, lines) => {
            const host = [...container.querySelectorAll('[data-linked-item]')].find(el => el.dataset.linkedItem === item.path)?.querySelector('[data-contexts]');
            if (host) host.innerHTML = lines.map(line => '<p class="notes-link-context">' + contextHtml(line, item.path, path, index, esc) + '</p>').join('');
        };
        (async () => {
            for (const item of linked) {
                if (!alive()) return;
                const key = cache ? [path, item.path, index.note?.(item.path)?.modified || '', item.count].join('|') : '';
                if (key && cache.has(key)) { show(item, cache.get(key)); continue; }
                try {
                    const note = await opts.request('/api/desktop/notes?path=' + encodeURIComponent(item.path), {signal: opts.signal});
                    if (!alive()) return;
                    const lines = contexts(note.content, item.path, path, index);
                    if (key) { cache.set(key, lines); if (cache.size > 200) cache.delete(cache.keys().next().value); }
                    show(item, lines);
                } catch (error) { if (error?.name === 'AbortError') return; }
            }
        })();
        const details = container.querySelector('[data-unlinked]'), body = container.querySelector('[data-unlinked-body]');
        let loaded = false;
        const kept = unlinkedOpen.get(container);
        details.addEventListener('toggle', async () => {
            unlinkedOpen.set(container, {path, open: details.open});
            if (!details.open || loaded) return;
            loaded = true;
            const title = String(opts.title || noteName(path)).trim();
            if (!title) return;
            body.innerHTML = '<p class="notes-muted">' + esc(tr('loading')) + '</p>';
            try {
                const result = await opts.request('/api/desktop/notes?' + new URLSearchParams({q: title, limit: '30'}), {signal: opts.signal});
                if (!alive()) return;
                const skip = new Set([path, ...linked.map(item => item.path)]);
                const hits = (result.notes || []).filter(note => !skip.has(note.path)).slice(0, 12);
                body.innerHTML = hits.length ? hits.map(note => '<div class="notes-link-item">' + row(esc, 'data-note-path="' + esc(note.path) + '"', note.title || noteName(note.path), folderOf(note.path)) + (note.snippet ? '<div class="notes-link-contexts"><p class="notes-link-context">' + esc(note.snippet) + '</p></div>' : '') + '</div>').join('') : '<p class="notes-muted">' + esc(tr('no_unlinked')) + '</p>';
            } catch (error) { if (alive() && error?.name !== 'AbortError') { loaded = false; body.innerHTML = '<p class="notes-muted">' + esc(tr('request_failed')) + '</p>'; } }
        });
        // A refresh of the same note keeps the section open.
        if (kept && kept.path === path && kept.open) details.open = true;
    }

    // opts: {tr, esc, index, path, content, icon, insert}
    function outgoing(container, opts) {
        const alive = begin(container), esc = opts.esc || escapeHTML, tr = opts.tr, index = opts.index;
        if (!opts.path || !index) { container.textContent = ''; return; }
        const seen = new Set(), items = [];
        const {links, related} = index.linkSuggestions(opts.path, opts.content || '');
        for (const link of links) {
            const key = link.kind + '|' + link.value + '|' + link.embed;
            if (!seen.has(key)) { seen.add(key); items.push(link); }
        }
        if (!alive()) return;
        const resolved = items.filter(link => link.path), missing = items.filter(link => !link.path);
        const embedTag = link => link.embed ? '<span class="notes-tag-chip">' + esc(tr('embed')) + '</span>' : '';
        const label = link => window.NotesIndex ? (window.NotesIndex.parseWikiValue(link.value).target || link.value) : link.value;
        container.innerHTML = !items.length ? '<p class="notes-muted">' + esc(tr('no_outgoing')) + '</p>' :
            '<section data-resolved><h3>' + esc(tr('resolved_links')) + ' <span class="notes-count">' + resolved.length + '</span></h3>' +
            resolved.map(link => {
                const isNote = /\.md$/i.test(link.path), note = index.note(link.path);
                return row(esc, (isNote ? 'data-note-path="' : 'data-attachment-path="') + esc(link.path) + '"', isNote ? (note?.title || noteName(link.path)) : basename(link.path), folderOf(link.path), embedTag(link));
            }).join('') + '</section>' +
            (missing.length ? '<section data-unresolved><h3>' + esc(tr('unresolved_links')) + ' <span class="notes-count">' + missing.length + '</span></h3>' +
                missing.map(link => row(esc, 'data-unresolved-link data-create-wiki="' + esc(link.value) + '" title="' + esc(tr('create_note_hint')) + '"', label(link), tr('create_note'), embedTag(link))).join('') + '</section>' : '');
        if (!related.length) return;
        const section = document.createElement('section');
        section.className = 'notes-related';
        section.innerHTML = '<h3>' + esc(tr('suggest_links')) + '</h3>';
        for (const item of related) {
            const line = document.createElement('div');
            line.className = 'notes-related-row';
            line.innerHTML = row(esc, 'data-note-path="' + esc(item.path) + '" title="' + esc(item.path) + '"',
                item.title, item.reasons.slice(0, 3).join(' · '));
            if (opts.insert) {
                const add = document.createElement('button');
                add.type = 'button';
                add.className = 'notes-related-insert';
                add.title = tr('palette_link') + ' · ' + item.title;
                add.setAttribute('aria-label', add.title);
                add.innerHTML = opts.icon('plus');
                add.addEventListener('click', () => { if (alive()) opts.insert(item); });
                line.append(add);
            }
            section.append(line);
        }
        container.append(section);
    }

    // Store dates in portable Markdown, independent of the UI language or time zone.
    function taskDate(text) {
        const match = /(?:^|\s)(?:@|📅\s?)(\d{4}-\d{2}-\d{2})$/u.exec(text);
        if (!match || NotesTemplates.shiftDay(match[1], 0) !== match[1]) return {label: text, date: ''};
        return {label: text.slice(0, match.index).trim() || text, date: match[1]};
    }

    function taskGroup(done, date, today) {
        if (done) return 'done';
        if (!date) return 'undated';
        return date < today ? 'overdue' : date === today ? 'today' : 'future';
    }

    function taskPanel({tr, icon, getState, activate, append}) {
        const esc = escapeHTML, pageSize = 60;
        const panel = document.createElement('div');
        panel.className = 'notes-tasks';
        const segment = (name, keys) => '<div class="notes-task-segment">' + keys.map(key =>
            '<button type="button" data-' + name + '="' + key + '">' + esc(tr(key)) + '</button>').join('') + '</div>';
        const input = (attr, key, type) => '<input data-' + attr + ' type="' + type + '" autocomplete="off" placeholder="' +
            esc(tr(key)) + '" aria-label="' + esc(tr(key)) + '">';
        panel.innerHTML = segment('scope', ['task_here', 'all_notes']) +
            '<div class="notes-task-progress"><span data-progress role="status"></span><progress aria-label="' + esc(tr('task_panel')) + '"></progress></div>' +
            '<form class="notes-task-compose"><div>' + input('capture', 'task_new', 'text') +
            '<button type="submit" title="' + esc(tr('task_new')) + '" aria-label="' + esc(tr('task_new')) + '">' + icon('plus') + '</button></div>' +
            '<div class="notes-task-date">' + ['today','tomorrow'].map(key =>
                '<button type="button" data-day="' + key + '">' + esc(tr('task_' + key)) + '</button>').join('') +
            input('due', 'task_due', 'date') + '</div></form>' +
            input('query', 'task_search', 'search') + segment('filter', ['task_open', 'task_today', 'task_done']) +
            '<p class="notes-muted" data-warning role="status" hidden></p><div data-rows></div>' +
            '<p class="notes-muted" data-task-tip>' + esc(tr('task_shortcut')) + '</p>';
        const find = sel => panel.querySelector(sel);
        const form = find('form'), capture = find('[data-capture]'), due = find('[data-due]'), query = find('[data-query]');
        const results = find('[data-rows]'), warning = find('[data-warning]');
        const todayKey = () => NotesTemplates.formatDate(new Date(), 'YYYY-MM-DD');
        const formatter = new Intl.DateTimeFormat(document.documentElement.lang || 'en', {day:'numeric', month:'short', year:'numeric'});
        let scope = 'task_here', filter = 'task_open', limit = pageSize, visible = [], path, pending = false;
        const tomorrowKey = () => NotesTemplates.shiftDay(todayKey(), 1);
        function dates() {
            form.querySelectorAll('[data-day]').forEach(button => button.setAttribute('aria-pressed',
                String(due.value === (button.dataset.day === 'today' ? todayKey() : tomorrowKey()))));
        }
        function update() {
            if (!panel.isConnected) return;
            const state = getState(), all = scope === 'all_notes';
            const today = todayKey(), tomorrow = tomorrowKey();
            if (path !== state.path) {
                path = state.path;
                form.reset();
                if (!all) { limit = pageSize; query.value = ''; }
            }
            dates();
            form.hidden = all || state.readonly;
            find('[data-task-tip]').hidden = state.readonly;
            form.querySelectorAll('input,button').forEach(el => { el.disabled = state.busy; });
            query.hidden = !all && state.tasks.length < 6 && !query.value;
            panel.querySelectorAll('[data-scope],[data-filter]').forEach(button =>
                button.setAttribute('aria-pressed', String(button.dataset.scope === scope || button.dataset.filter === filter)));
            const terms = query.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
            const groups = {overdue: [], today: [], future: [], undated: [], done: []};
            let total = 0, done = 0, partial = false;
            function collect(note, active) {
                const tasks = note.tasks || [];
                if (note.task_count > tasks.length) partial = true;
                tasks.forEach((task, index) => {
                    if (terms.length) {
                        const haystack = (task.text + ' ' + note.title + ' ' + note.path).toLocaleLowerCase();
                        if (!terms.every(term => haystack.includes(term))) return;
                    }
                    total++;
                    if (task.done) done++;
                    const {label, date} = taskDate(task.text), group = taskGroup(task.done, date, today);
                    if ((filter === 'task_done') !== task.done || (filter === 'task_today' && group !== 'today' && group !== 'overdue')) return;
                    groups[group].push({task, index, label, date, path:note.path, title:note.title, version:note.task_version, active});
                });
            }
            if (!all || (!path.startsWith('Trash/') && !path.startsWith(NotesTemplates.TEMPLATE_DIR + '/'))) collect(state, true);
            if (all) for (const note of state.notes) {
                if (note.path !== path && !note.path.startsWith(NotesTemplates.TEMPLATE_DIR + '/') && !note.path.startsWith('Trash/')) collect(note, false);
            }
            find('[data-progress]').textContent = tr('task_progress', {done, total});
            find('progress').max = total || 1;
            find('progress').value = done;
            warning.hidden = !partial && (!all || state.ready);
            warning.textContent = partial ? tr('task_limit') : tr('request_failed');
            const focused = document.activeElement, focusIndex = focused?.closest('[data-task-row]')?.dataset.taskRow;
            visible = [];
            let html = '', count = 0;
            for (const [group, items] of Object.entries(groups)) {
                count += items.length;
                if (!items.length || visible.length >= limit) continue;
                if (group === 'overdue' || group === 'future') items.sort((a, b) => a.date.localeCompare(b.date));
                html += '<section class="notes-task-group" data-group="' + group + '"><h3>' + esc(tr('task_' + group)) +
                    '<span class="notes-count">' + items.length + '</span></h3>';
                for (const item of items) {
                    if (visible.length >= limit) break;
                    const {label, date, task} = item;
                    const dateLabel = !date ? '' : date === tomorrow ? tr('task_tomorrow') :
                        date === today ? tr('task_today') : formatter.format(new Date(date + 'T12:00:00'));
                    const disabled = pending || state.busy;
                    const location = folderOf(item.path);
                    html += '<div class="notes-task-row" data-task-row="' + visible.length + '">' +
                        '<label><input type="checkbox" aria-label="' + esc(label) + '"' + (task.done ? ' checked' : '') +
                        (disabled || state.readonly ? ' disabled' : '') + '></label>' +
                        '<button type="button" title="' + esc(item.path) + '"' + (disabled ? ' disabled' : '') + '>' +
                        '<span class="notes-task-label">' + esc(label) + '</span>' +
                        (all ? '<small>' + esc((location ? location + ' / ' : '') + (item.title || noteName(item.path))) + '</small>' : '') +
                        (dateLabel && group !== 'today' ? '<time datetime="' + date + '">' + esc(dateLabel) + '</time>' : '') +
                        '</button></div>';
                    visible.push(item);
                }
                html += '</section>';
            }
            if (!count) html = '<p class="notes-task-empty">' + icon('check-square') + '<span>' +
                esc(total || terms.length ? tr('task_none') : tr('task_empty')) + '</span></p>';
            if (count > limit) html += '<button type="button" data-more>' + esc(tr('load_more')) + '</button>';
            results.innerHTML = html;
            if (focusIndex !== undefined) {
                const index = Math.min(Number(focusIndex), visible.length - 1);
                const next = find('[data-task-row="' + index + '"] ' + (focused.matches('input') ? 'input' : 'button'));
                (next || find('[data-filter][aria-pressed=true]')).focus({preventScroll:true});
            }
        }
        form.addEventListener('submit', event => {
            event.preventDefault();
            const text = capture.value.trim();
            if (!text || !append(text + (due.value ? ' @' + due.value : ''))) return;
            form.reset();
            filter = 'task_open';
            query.value = '';
            update();
            capture.focus();
        });
        due.addEventListener('input', dates);
        query.addEventListener('input', () => { limit = pageSize; update(); });
        panel.addEventListener('click', async event => {
            const button = event.target.closest('button, input[type=checkbox]');
            if (!button || button.disabled) return;
            const {day, filter:pick, scope:source, more} = button.dataset;
            if (day) {
                const value = day === 'today' ? todayKey() : tomorrowKey();
                due.value = due.value === value ? '' : value;
                dates();
                capture.focus();
            } else if (pick || source) {
                if (source) { scope = source; query.value = ''; }
                if (pick) filter = pick;
                limit = pageSize;
                update();
            } else if (more !== undefined) {
                limit += pageSize;
                update();
            } else if (button.closest('[data-task-row]') && !pending) {
                const position = Number(button.closest('[data-task-row]').dataset.taskRow);
                const item = visible[position], keepFocus = button.type === 'checkbox' && document.activeElement === button;
                pending = true;
                try { await activate(item, button.type === 'checkbox'); }
                finally {
                    pending = false;
                    update();
                    if (keepFocus && panel.isConnected && document.activeElement === document.body) {
                        const next = find('[data-task-row="' + Math.min(position, visible.length - 1) + '"] input');
                        (next || find('[data-filter][aria-pressed=true]')).focus({preventScroll:true});
                    }
                }
            }
        });
        return {mount(container) { if (panel.parentNode !== container) container.replaceChildren(panel); update(); }, update};
    }

    window.NotesPanels = {backlinks, backlinksSignature, outgoing, contexts, contextHtml, taskPanel, taskDate, taskGroup};
})();
