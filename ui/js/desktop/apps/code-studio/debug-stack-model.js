/* Processes, threads and callers as rows. Package D3. Nothing here asks or draws.
     threadName(adapter, { id, name }) -> { name, mark }     mark: what tells it from others with the same name, '' when nothing does
     processName(name) -> { name, mark }                     'main.js [1001]' -> main.js and its number
     stackKey(session, thread)                               the key of a stack
     stackRows(facts) -> [row]
       facts   adapter
               processes  [{ id, name, stops, threads: [{ id, name }] }], only those that run a program
               stopped    { session, thread } whose callers stand at the top, or null
               stacks     Map stackKey -> { frames, total, note }     what has been read. total 0: nobody knows it
               open       Set of the keys of rows that the user has opened, shut: of those that were closed
               filter     what the threads are searched for
               focus      { session, thread, frame }
               isOwn(frame) -> bool      is it code of the user?
       row     { key, kind, level, parent, open, size, place, … }
               'process'  process, name, mark, halted  a heading, only when there is more than one
               'others'   count, all, process          the threads that did not stop
               'filter'   process
               'thread'   process, thread, name, mark
               'frame'    frame, own, chosen, process, thread
               'fold'     count                        callers in libraries
               'more'     process, thread, start       there are further callers
               'note'     note                         null while it is being read, '' for nothing, 'running', else why
     stackText(frames, placeOf) -> text                for the clipboard */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugStackModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const PAGE = 20;          // callers at once
    const FILTER_FROM = 200;  // threads
    const FOLD_FROM = 3;      // shorter runs of library code take no more room than the row that would hide them

    const stackKey = (session, thread) => `${session} ${thread}`;

    // Delve writes "* [Go 1] main.main (Thread 1001)"; the star is the one that has stopped.
    function threadName(adapter, { id, name }) {
        const found = adapter === 'go' ? /^\*?\s*\[Go (\d+)\]\s*(.*?)(?:\s*\(Thread \d+\))?$/.exec(name) : null;
        if (found) return { name: found[2] || String(id), mark: found[1] };
        return processName(name || String(id));
    }

    function processName(name) {
        const found = /^(.+?)\s*\[(?:pid\s*)?([^\]]+)\]$/i.exec(name);
        return found ? { name: found[1], mark: found[2] } : { name, mark: '' };
    }

    // The first caller of each run through a library says where it goes, the others are behind one row.
    function foldsOf(frames, isOwn, isChosen) {
        const parts = [];
        for (let at = 0; at < frames.length;) {
            let end = at;
            while (end < frames.length && !isOwn(frames[end])) end++;
            const run = frames.slice(at, end);
            if (run.length >= FOLD_FROM && !run.slice(1).some(isChosen)) parts.push(run[0], { fold: run.slice(1) });
            else parts.push(...run);
            if (end < frames.length) parts.push(frames[end]);
            at = end + 1;
        }
        return parts;
    }

    function stackRows({ adapter, processes, stopped, stacks, open, shut, filter = '', focus, isOwn }) {
        const rows = [];
        const push = row => { rows.push(row); return row.key; };
        const isOpen = (key, first) => (first ? !shut.has(key) : open.has(key));

        function callers(process, thread, level, parent) {
            const key = stackKey(process.id, thread);
            const stack = stacks.get(key);
            if (!stack || !stack.frames.length) {
                push({ key: `${key} note`, kind: 'note', level, parent, note: stack ? stack.note : null });
                return;
            }
            const isChosen = frame => !!focus.frame && focus.session === process.id && focus.thread === thread && focus.frame.index === frame.index;
            const show = frame => push({ key: `${key} ${frame.index}`, kind: 'frame', level, parent, frame, own: isOwn(frame), chosen: isChosen(frame), process, thread });
            foldsOf(stack.frames, isOwn, isChosen).forEach(part => {
                if (!part.fold) {
                    show(part);
                    return;
                }
                // By name: when the program goes on, the same callers have other numbers.
                const fold = `${key} fold ${part.fold[0].name}`;
                const opened = open.has(fold);
                push({ key: fold, kind: 'fold', level, parent, count: part.fold.length, open: opened });
                if (opened) part.fold.forEach(show);
            });
            const { length } = stack.frames;
            if (stack.note) push({ key: `${key} note`, kind: 'note', level, parent, note: stack.note });
            else if (stack.total ? stack.total > length : length % PAGE === 0) push({ key: `${key} more`, kind: 'more', level, parent, process, thread, start: length });
        }

        function threadsOf(process, own, level, parent) {
            const others = process.threads.filter(({ id }) => id !== own);
            if (!others.length) return;
            const key = `${process.id} others`;
            const all = own === undefined;
            const opened = isOpen(key, all && others.length <= PAGE);
            push({ key, kind: 'others', level, parent, count: others.length, all, process, open: opened });
            if (!opened) return;
            const many = others.length >= FILTER_FROM;
            if (many) push({ key: `${process.id} filter`, kind: 'filter', level: level + 1, parent: key, process });
            const wanted = many ? filter.trim().toLowerCase() : '';
            const found = others.map(thread => ({ thread: thread.id, ...threadName(adapter, thread) })).filter(({ name, mark }) => !wanted || name.toLowerCase().includes(wanted) || mark === wanted);
            if (!found.length) push({ key: `${process.id} none`, kind: 'note', level: level + 1, parent: key, note: '' });
            found.forEach(({ thread, name, mark }) => {
                const row = `${stackKey(process.id, thread)} thread`;
                push({ key: row, kind: 'thread', level: level + 1, parent: key, process, thread, name, mark, open: open.has(row) });
                if (open.has(row)) callers(process, thread, level + 2, row);
            });
        }

        const isHere = process => !!stopped && stopped.session === process.id;
        // Where something has stopped comes first, the others keep their order.
        [...processes].sort((a, b) => Number(isHere(b)) - Number(isHere(a))).forEach(process => {
            const here = isHere(process);
            const thread = here ? stopped.thread : process.stops.length ? process.stops[0].thread : undefined;
            let level = 1;
            let parent = '';
            if (processes.length > 1) {
                const key = `${process.id} process`;
                const opened = isOpen(key, here);
                parent = push({ key, kind: 'process', level, parent, process, ...processName(process.name), open: opened, halted: process.stops.length > 0 });
                if (!opened) return;
                level = 2;
                if (!process.stops.length && process.threads.length < 2) {
                    push({ key: `${process.id} note`, kind: 'note', level, parent, note: 'running' });
                    return;
                }
            }
            if (thread !== undefined) callers(process, thread, level, parent);
            threadsOf(process, thread, level, parent);
        });

        // Which of how many, for whoever hears the list instead of seeing it.
        const groups = new Map();
        rows.forEach(row => {
            const group = groups.get(row.parent) || [];
            groups.set(row.parent, group);
            group.push(row);
            row.place = group.length;
        });
        rows.forEach(row => { row.size = groups.get(row.parent).length; });
        return rows;
    }

    const stackText = (frames, placeOf) => frames.map(frame => [frame.name, placeOf(frame)].filter(Boolean).join('  ')).join('\n');

    return { PAGE, stackKey, threadName, processName, stackRows, stackText };
});
