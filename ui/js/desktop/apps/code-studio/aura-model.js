/* Code Studio, Aura: what a turn of the chat is, without DOM access - the events of the stream folded into parts (text, steps,
   questions, notes), a stored conversation as turns, the wording of the steps, the split of an answer into finished blocks and
   its growing end, and where a link of the answer may lead. Runs in the code-studio bundle (window.CodeStudioAuraModel) and under node
   (aura-model.test.cjs). Labels are { key, text, vars } for tr(). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioAuraModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_SUBJECT = 160;
    const MAX_DETAIL = 4000;
    const SHORT_SUBJECT = 40; // is to be read whole in the line of its step
    const LABEL_CHARACTERS = 160; // The server names a checkpoint after the first characters of the message.
    const RUNNING_STATES = ['proposed', 'accepted', 'started'];
    const FAILED_STATES = ['failed', 'blocked', 'unknown', 'needs_setup'];
    const FILE_TOOLS = ['virtual_desktop_files', 'code_studio_workspace', 'filesystem', 'file_editor', 'file_reader_advanced'];
    const SHELL_TOOLS = ['execute_shell', 'execute_remote_shell', 'execute_python', 'execute_sandbox'];

    /* ---- A turn ---- */

    // status: running, done, stopped, failed, interrupted. interrupted is for a stored turn without an answer; closed then says
    // that the window went away during it. parts: { id, kind: 'text' | 'steps' | 'question' | 'note' | 'file', ... } in their
    // order. heard: the server has answered with anything at all, so the turn has begun there. tokens: null | { count, estimated }.
    function newTurn() {
        return { status: 'running', parts: [], error: null, preparing: '', thinking: false, heard: false, tokens: null, subjects: [], nextId: 1 };
    }

    function lastPart(turn) { return turn.parts[turn.parts.length - 1] || null; }

    function addPart(turn, part) {
        turn.parts.push(Object.assign({ id: turn.nextId++ }, part));
        return lastPart(turn);
    }

    function payloadOf(event) {
        const payload = event.payload || event;
        if (typeof payload !== 'string') return payload;
        try { return JSON.parse(payload) || {}; } catch (_) { return {}; }
    }

    function detailOf(event) {
        const detail = event.detail === undefined ? event.message : event.detail;
        return typeof detail === 'string' ? detail : '';
    }

    // One event of the stream changes the turn. Returns the part it changed, null when there is nothing new to see.
    function reduceTurn(turn, event) {
        turn.heard = true;
        switch (event && (event.event || event.type)) {
            case 'llm_stream_delta': return addText(turn, event);
            case 'llm_stream_done': return closeText(turn, event);
            case 'tool_call': return nameStep(turn, detailOf(event));
            case 'agent_action': return addStep(turn, payloadOf(event));
            case 'question_user': return addQuestion(turn, event);
            case 'budget_warning':
            case 'budget_blocked': return addNote(turn, detailOf(event));
            case 'final_response': return finalText(turn, detailOf(event));
            case 'token_update': return countTokens(turn, payloadOf(event));
            // That Aura thinks is worth a line, what she thinks is not.
            case 'thinking_block':
            case 'model_progress': turn.thinking = true; return null;
            case 'image': case 'audio': case 'video': case 'document': case 'stl': return addFile(turn, event);
            default: return null;
        }
    }

    function addText(turn, event) {
        if (event.tool_name) turn.preparing = String(event.tool_name);
        const content = typeof event.content === 'string' ? event.content : '';
        if (!content) return null;
        let part = lastPart(turn);
        if (!part || part.kind !== 'text' || part.closed) {
            if (!content.trim()) return null;
            part = addPart(turn, { kind: 'text', text: '', closed: false });
        }
        turn.preparing = '';
        turn.thinking = false;
        part.text += content;
        return part;
    }

    // Every answer of the model brings one, with the sum of the turn so far.
    function countTokens(turn, { is_final: final, session_total: sum, total_tokens: last, is_estimated: estimated }) {
        const count = Number(sum) || Number(last) || 0;
        if (final && count > 0) turn.tokens = { count, estimated: !!estimated || !!(turn.tokens && turn.tokens.estimated) };
        return null;
    }

    // Something Aura would show or play in the chat of the desktop. Here it is its name: nothing is loaded because of an answer.
    function addFile(turn, event) {
        let data = payloadOf(event);
        if (data === event) data = payloadOf({ payload: detailOf(event) || '{}' });
        const name = [data.title, data.filename, data.name, fileName(data.path || data.web_path || data.url)].find(value => typeof value === 'string' && value.trim());
        return name ? addPart(turn, { kind: 'file', text: name.trim().slice(0, MAX_SUBJECT) }) : null;
    }

    function closeText(turn, event) {
        const part = lastPart(turn);
        if (part && part.kind === 'text') part.closed = true;
        if (event.finish_reason === 'error') turn.error = { code: String(event.code || ''), text: String(event.error || '') };
        return part;
    }

    function addNote(turn, text) {
        if (!text || turn.parts.some(part => part.kind === 'note' && part.text === text)) return null;
        return addPart(turn, { kind: 'note', text });
    }

    // The stored answer of the turn: it is complete and clean, the streamed text may lack its end or hold a discarded attempt.
    function finalText(turn, text) {
        const answer = visibleText(text);
        if (!answer) return null;
        const bare = value => value.replace(/\s+/g, '');
        const part = lastPart(turn);
        const known = turn.parts.find(item => item.kind === 'text' && bare(visibleText(item.text)) === bare(answer));
        if (known || bare(turnText(turn)) === bare(answer)) return known || part;
        if (!part || part.kind !== 'text') return addPart(turn, { kind: 'text', text: answer, closed: true });
        part.text = answer;
        part.closed = true;
        return part;
    }

    // The end of the stream. complete says whether the server finished it; without that the connection broke.
    // A turn that was stopped ends on the server as a failed one; here it is what the user wanted.
    function endTurn(turn, { complete = true, stopped = false, error = null } = {}) {
        turn.preparing = '';
        turn.thinking = false;
        if (stopped) turn.error = null;
        else if (error) turn.error = error;
        if (!turn.error && !stopped && !complete) turn.error = { code: 'connection_lost', text: '' };
        turn.status = stopped ? 'stopped' : turn.error ? 'failed' : 'done';
        turn.parts.forEach(part => {
            if (part.kind === 'text') part.closed = true;
            if (part.kind === 'steps') part.steps.forEach(step => { if (step.state === 'running' || step.state === 'waiting') step.state = 'cancelled'; });
            if (part.kind === 'question' && part.state === 'open') part.state = 'closed';
        });
        return turn;
    }

    // The words of the turn, without steps: for copying and for what comes after the turn.
    function turnText(turn) {
        return turn.parts.filter(part => part.kind === 'text').map(part => visibleText(part.text)).filter(Boolean).join('\n\n');
    }

    /* ---- A stored conversation ---- */

    // The server takes a message that begins with a slash for a command. In backticks the first word reaches the model.
    function sentText(text) {
        return String(text || '').replace(/^\s*(\/\S+)/, (_, word) => (word.includes('`') ? `"${word}"` : '`' + word + '`'));
    }

    function shownText(text) { return String(text || '').replace(/^`(\/[^`\s]+)`/, '$1'); }

    function checkpointLabel(text) { return Array.from(sentText(text).trim().split(/\s+/).join(' ')).slice(0, LABEL_CHARACTERS).join(''); }

    const STOP_NOTE = /^\s*\u23f9\ufe0f?\s*Stopped\.\s*$/;

    // messages: [{ role, content }] as the server keeps them. Steps are not kept, so none are shown. checkpoints: the states before
    // the turns, in any order. cuts: the numbers of the turns whose window was closed or loaded again while they ran, from 1.
    function storedTurns(messages, checkpoints = [], cuts = []) {
        const turns = [];
        (Array.isArray(messages) ? messages : []).forEach(({ role, content, timestamp }) => {
            if (role === 'user') {
                turns.push(Object.assign(newTurn(), { heard: true, status: 'interrupted', text: shownText(content), at: Date.parse(timestamp) || 0, checkpointId: '' }));
                return;
            }
            const turn = turns[turns.length - 1];
            if (role !== 'assistant' || !turn) return;
            if (STOP_NOTE.test(content)) turn.status = 'stopped';
            else if (visibleText(content)) {
                addPart(turn, { kind: 'text', text: String(content), closed: true });
                turn.status = 'done';
            }
        });
        cuts.map(number => turns[number - 1]).filter(Boolean).forEach(turn => Object.assign(turn, { status: 'interrupted', closed: true })); // The words of a half answer are kept.
        // Both lists run in the order of time; a turn can lack its checkpoint, and an old checkpoint its turn.
        let next = 0;
        const time = checkpoint => Date.parse(checkpoint.created_at) || 0;
        [...checkpoints].sort((a, b) => time(a) - time(b)).forEach(checkpoint => {
            const at = turns.findIndex((turn, index) => index >= next && checkpointLabel(turn.text) === String(checkpoint.label || '').trim());
            if (at < 0) return;
            turns[at].checkpointId = checkpoint.id;
            next = at + 1;
        });
        return turns;
    }

    // What this page has seen of a conversation knows more than what is stored: the steps, how it ended. The stored list knows
    // what other windows have added. known, stored and began are lists of turns, the text of one of this page is in user.text.
    // began: those that were sent while the stored list was read. It may have them already.
    function mergeTurns(known, stored, began = []) {
        const same = (turn, other) => sentText(turn.user.text).trim() === sentText(other.text).trim();
        const others = stored.slice();
        began.slice().reverse().forEach(turn => { if (others.length && same(turn, others[others.length - 1])) others.pop(); });
        const kept = known.filter(turn => turn.heard);
        let shared = 0;
        while (shared < kept.length && shared < others.length && same(kept[shared], others[shared])) shared += 1;
        const whole = shared === kept.length || shared === others.length;
        return [...(whole ? [...known, ...others.slice(kept.length)] : others), ...began];
    }

    // The conversations by day: [{ id: 'today' | 'yesterday' | 'older', items }], without empty groups.
    function conversationGroups(list, now = new Date()) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        const groups = { today: [], yesterday: [], older: [] };
        list.forEach(item => {
            const at = Date.parse(item.last_active_at || item.created_at) || 0;
            groups[at >= day.getTime() ? 'today' : at >= before.getTime() ? 'yesterday' : 'older'].push(item);
        });
        return Object.keys(groups).filter(id => groups[id].length).map(id => ({ id, items: groups[id] }));
    }

    /* ---- Text of the model ---- */

    // Models without native tool calls write them into the text, and some leave marks behind. Neither is an answer. Code that
    // the user asked for stays: a call in a code block goes only when the turn ran it (see addStep).
    function visibleText(text) {
        return String(text || '')
            .replace(/<(think|thinking)>[\s\S]*?(<\/\1>|$)/gi, '')
            .replace(/<((?:minimax:)?tool_call|invoke)\b[^>]*>[\s\S]*?(<\/\1>|$)/gi, '')
            .replace(/<\/?(?:minimax:)?tool_call[^>]*>/gi, '')
            .replace(/<\/?external_data\b[^>]*>/gi, '')
            .replace(/<done\s*\/?>/gi, '')
            .replace(/^\s*\{\s*"(?:action|tool|tool_call|tool_name)"\s*:[\s\S]*$/, '')
            .trim();
    }

    function withoutCall(text) {
        return text.replace(/(?:^|\n)(?:```(?:json)?\s*)?\{\s*"(?:action|tool|tool_call|tool_name)"\s*:[\s\S]*$/, '').trimEnd();
    }

    // Finished blocks never change again, so each is drawn once; only the end is drawn anew while it grows. A block ends at an
    // empty line, unless the next line continues a list, and code is a block of its own. known: the last result for the same
    // text when it was shorter; then only what came after its finished blocks is read.
    function splitMarkdown(source, known = null) {
        const text = String(source || '').replace(/\r\n?/g, '\n');
        const goesOn = !!known && text.startsWith(known.text);
        const closed = goesOn ? known.closed.slice() : [];
        let start = goesOn ? known.start : 0; // where the block at hand begins
        const lines = text.slice(start).split('\n');
        let at = start;
        let block = [];
        let fence = '';
        let gap = false;
        let list = false;
        for (const [index, line] of lines.entries()) {
            const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
            const from = at;
            at += line.length + 1;
            if (!fence && !line.trim()) {
                gap = block.length > 0;
                if (gap) block.push(line);
                continue;
            }
            if (!fence && gap) {
                // The last line may still be on its way: a mark without its text can become an item.
                const item = /^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(line) || (index === lines.length - 1 && /^\s*(?:[-*+]|\d{1,9}[.)]?)?$/.test(line));
                if (!(list && (item || /^\s{2,}\S/.test(line)))) {
                    closed.push(block.join('\n').trimEnd());
                    block = [];
                    list = false;
                }
            }
            gap = false;
            if (mark && !fence && block.length && !list) {
                closed.push(block.join('\n').trimEnd());
                block = [];
            }
            if (!block.length) {
                start = from;
                list = /^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(line);
            }
            block.push(line);
            if (mark && !fence) fence = mark[1];
            else if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) {
                fence = '';
                if (list || index === lines.length - 1) continue; // The last line may still get more signs.
                closed.push(block.join('\n'));
                block = [];
                start = at;
            }
        }
        return { closed, tail: block.join('\n').trimEnd(), text, start };
    }

    // The code of a block that is still being written, { info, code }, or null when the text ends with something else. What may
    // become the closing mark is not shown yet.
    function growingCode(tail) {
        const open = /^ {0,3}(`{3,}|~{3,})([^\n`]*)(?:\n|$)/.exec(tail);
        if (!open) return null;
        const code = tail.slice(open[0].length);
        const last = code.lastIndexOf('\n') + 1;
        const closing = new RegExp(`^ {0,3}${open[1][0]}+\\s*$`).test(code.slice(last));
        return { info: open[2].trim(), code: closing ? code.slice(0, Math.max(0, last - 1)) : code };
    }

    // The growing end without half a mark: a word becomes bold with its first letter, not with the closing stars.
    function healTail(tail) {
        if (/^\s*(`{3,}|~{3,})/.test(tail) || /\n\s*(`{3,}|~{3,})/.test(tail)) return tail;
        const at = tail.lastIndexOf('\n') + 1;
        let line = tail.slice(at).replace(/!?\[([^\]\n]*)\]\([^)\n]*$/, '$1').replace(/(^|\s)!?\[([^\]\n]*)$/, '$1$2');
        if ((line.match(/`/g) || []).length % 2) line = /`$/.test(line) ? line.slice(0, -1) : line + '`';
        const words = line.replace(/`[^`]*`/g, '');
        if ((words.match(/\*\*/g) || []).length % 2) line = /\*\*$/.test(line) ? line.slice(0, -2) : line.replace(/\*$/, '').trimEnd() + '**';
        else if (/(^|\s)\*$/.test(line) && line.trim() !== '*') line = line.slice(0, -1);
        return tail.slice(0, at) + line;
    }

    // The code blocks of an answer that are complete.
    function codeBlocks(text) {
        const found = [];
        let fence = '';
        let body = null;
        String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(line => {
            const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
            if (body && mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) {
                found.push(body.join('\n').trimEnd());
                body = null;
            } else if (body) body.push(line);
            else if (mark) { fence = mark[1]; body = []; }
        });
        return found;
    }

    // What stands behind the opening marks of a code block: the language as a file ending, and a file name when there is one.
    const LANGUAGE_ENDINGS = {
        javascript: 'js', typescript: 'ts', python: 'py', python3: 'py', golang: 'go', rust: 'rs', bash: 'sh', shell: 'sh', zsh: 'sh', console: 'sh', 'shell-session': 'sh',
        powershell: 'ps1', yaml: 'yml', markdown: 'md', 'c++': 'cpp', jsonc: 'json', json5: 'json', svg: 'xml', patch: 'diff', text: 'txt', plaintext: 'txt', plain: 'txt', wasbas: 'bas'
    };

    const LANGUAGE_FILES = { dockerfile: 'Dockerfile', docker: 'Dockerfile', makefile: 'Makefile', make: 'Makefile' };

    function codeInfo(info) {
        const text = String(info || '').trim();
        const path = (/(?:^|[\s:="'])((?:[\w@.-]+\/)*[\w@.-]*\w\.\w{1,8})(?=$|[\s"'])/.exec(text) || [])[1] || '';
        const word = path && text === path ? '' : ((/^[\w+#-]+/.exec(text) || [])[0] || '').toLowerCase();
        const known = map => (Object.hasOwn(map, word) ? map[word] : '');
        return { word, path, name: path || known(LANGUAGE_FILES) || (word ? 'x.' + (known(LANGUAGE_ENDINGS) || word) : '') };
    }

    /* ---- Links ---- */

    // Where a link of an answer leads: { kind: 'web' | 'mail', url }, { kind: 'file', path, line }, or null for nowhere.
    function linkTarget(href) {
        const value = String(href || '').trim();
        if (!value || value.startsWith('#') || value.startsWith('//') || /[\u0000-\u001f]/.test(value)) return null;
        const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
        if (scheme && !/^[^/]+\.\w+:\d+$/.test(value)) {
            const name = scheme[1].toLowerCase();
            if (name !== 'http' && name !== 'https' && name !== 'mailto') return null;
            try { return { kind: name === 'mailto' ? 'mail' : 'web', url: new URL(value).href }; } catch (_) { return null; }
        }
        let path = value;
        try { path = decodeURIComponent(value); } catch (_) { /* a stray percent sign belongs to the name */ }
        const place = /^(.*?)(?:#L(\d+)(?:-L?\d+)?|:(\d+)(?::\d+)?)?$/.exec(path);
        path = place[1].replace(/[?#].*$/, '');
        if (!path || /\\|\u0000/.test(path) || path.split('/').includes('..')) return null;
        if (path.startsWith('/') && !path.startsWith('/workspace/')) return null;
        return { kind: 'file', path, line: Number(place[2] || place[3]) || 0 };
    }

    /* ---- Steps ---- */

    function addQuestion(turn, event) {
        let question = payloadOf(event);
        if (question === event && event.detail) question = payloadOf({ payload: event.detail });
        if (!question || !question.question) return null;
        const id = String(question.question_id || '');
        if (turn.parts.some(part => part.kind === 'question' && part.questionId === id)) return null;
        const options = (Array.isArray(question.options) ? question.options : []).map(option => ({
            value: String(option.value || option.label || ''), label: String(option.label || option.value || ''), description: String(option.description || '')
        })).filter(option => option.value);
        return addPart(turn, {
            kind: 'question', state: 'open', questionId: id, sessionId: String(question.session_id || ''), text: String(question.question), options,
            freeText: !!question.allow_free_text || !options.length, seconds: Number(question.timeout_seconds) || 120, answer: ''
        });
    }

    // The event with the arguments names what the step works on; the step itself arrives in an event of its own.
    function nameStep(turn, detail) {
        const call = subjectOfCall(detail);
        if (!call) return null;
        for (let index = turn.parts.length - 1; index >= 0; index -= 1) {
            const part = turn.parts[index];
            if (part.kind !== 'steps') continue;
            const step = part.steps.find(item => item.tool === call.tool && !item.named && item.state === 'running');
            if (step) {
                Object.assign(step, { named: true, subject: step.subject || call.subject, operation: step.operation || call.operation });
                return part;
            }
        }
        turn.subjects.push(call);
        return null;
    }

    function subjectOfCall(detail) {
        const text = String(detail || '').trim();
        if (!text.startsWith('{')) return null;
        let call;
        try { call = JSON.parse(text); } catch (_) { return null; }
        const args = Object.assign({}, call, typeof call.params === 'object' ? call.params : null, typeof call.parameters === 'object' ? call.parameters : null);
        const first = names => names.map(name => args[name]).find(value => typeof value === 'string' && value.trim()) || '';
        const tool = first(['action', 'tool', 'tool_name']);
        if (!tool) return null;
        const names = SHELL_TOOLS.includes(tool) || args.operation === 'run_command' ? ['command', 'code'] : ['path', 'file_path', 'query', 'pattern', 'url', 'name'];
        return { tool, operation: first(['operation']), subject: first(names).trim().slice(0, MAX_SUBJECT) };
    }

    // target: what the step works on, { kind: 'path' | 'command' | 'query', text }, already without credentials. An older server
    // says it in subject, or only in the event with the arguments.
    function addStep(turn, action) {
        const id = String(action.id || '');
        if (!id) return null;
        const state = RUNNING_STATES.includes(action.state) ? 'running' : action.state === 'needs_human_approval' ? 'waiting'
            : FAILED_STATES.includes(action.state) ? 'failed' : action.state === 'cancelled' || action.state === 'deferred' ? 'cancelled' : 'done';
        let part = turn.parts.find(item => item.kind === 'steps' && item.steps.some(step => step.id === id));
        if (!part) {
            const last = lastPart(turn);
            if (last && last.kind === 'text') {
                last.closed = true;
                last.text = withoutCall(last.text);
                if (!visibleText(last.text)) turn.parts.pop();
            }
            part = lastPart(turn);
            if (!part || part.kind !== 'steps') part = addPart(turn, { kind: 'steps', steps: [] });
            const tool = String(action.tool_name || '');
            const waiting = turn.subjects.findIndex(call => call.tool === tool);
            const call = waiting >= 0 ? turn.subjects.splice(waiting, 1)[0] : null;
            part.steps.push({
                id, tool, operation: String(action.operation || (call && call.operation) || ''), kind: '', subject: String(action.subject || (call && call.subject) || ''),
                named: !!call, state, error: '', result: '', ms: 0
            });
        }
        turn.preparing = '';
        turn.thinking = false;
        const step = part.steps.find(item => item.id === id);
        step.state = state;
        const { target } = action;
        if (target && typeof target.text === 'string' && target.text.trim()) Object.assign(step, { kind: String(target.kind || ''), subject: target.text.trim(), named: true });
        if (action.operation) step.operation = String(action.operation);
        if (action.duration_ms) step.ms = Number(action.duration_ms) || 0;
        if (action.result) step.result = String(action.result).replace(/^Tool Output:\s*/i, '');
        if (state === 'failed') {
            step.error = firstLine(action.error || action.result);
            step.result = String(action.error || action.result || '').replace(/^Tool Output:\s*/i, '');
        }
        return part;
    }

    function firstLine(text) {
        const line = String(text || '').replace(/^Tool Output:\s*/i, '').split('\n').map(value => value.trim()).find(Boolean) || '';
        try {
            const body = JSON.parse(line);
            return String(body.error || body.message || body.status || '').slice(0, MAX_SUBJECT);
        } catch (_) { return line.slice(0, MAX_SUBJECT); }
    }

    // What a step does, as one word for the wording and for what belongs together.
    function stepVerb(step) {
        const operation = step.operation;
        if (step.kind === 'command') return 'run';
        if (SHELL_TOOLS.includes(step.tool) || operation === 'run_command') return 'run';
        if (FILE_TOOLS.includes(step.tool)) {
            if (/^(read|get|head|tail|excerpt)/.test(operation) || step.tool === 'file_reader_advanced') return 'read';
            if (/search|grep|find/.test(operation)) return 'search';
            if (/^(list|status|tree)/.test(operation)) return 'list';
            if (/delete|remove/.test(operation)) return 'delete';
            if (operation) return 'write';
        }
        if (step.tool === 'activate_agent_skill') return 'skill';
        if (/search|scrape|web/.test(step.tool)) return 'web';
        if (/memory|remember/.test(step.tool)) return 'memory';
        if (step.kind === 'query') return 'search';
        return 'other';
    }

    function fileName(path) { return String(path || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop(); }

    // Neighbours that did the same with files become one line: "store.go und router.go gelesen".
    function stepLines(steps) {
        const lines = [];
        steps.forEach(step => {
            const verb = stepVerb(step);
            const last = lines[lines.length - 1];
            const joins = ['read', 'write', 'delete', 'list'].includes(verb) && step.state !== 'failed' && step.state !== 'waiting';
            if (last && joins && last.verb === verb && last.joins) {
                if (step.state === 'running' || last.state === 'running') last.state = 'running';
                last.steps.push(step);
                last.ms += step.ms;
                return;
            }
            lines.push({ id: step.id, verb, joins, state: step.state, steps: [step], ms: step.ms, error: step.error });
        });
        return lines.map(line => Object.assign(line, { label: lineLabel(line) }));
    }

    function lineLabel({ verb, steps, state }) {
        const now = state === 'running' || state === 'waiting';
        const subject = steps[0].subject;
        const names = [...new Set(steps.map(step => fileName(step.subject)).filter(Boolean))];
        const files = (id, one, two, many, bare) => {
            if (!names.length) return { key: `codeStudio.auraStep${id}`, text: bare };
            if (names.length === 1) return { key: `codeStudio.auraStep${id}One`, text: one, vars: { file: names[0] } };
            if (names.length === 2) return { key: `codeStudio.auraStep${id}Two`, text: two, vars: { file: names[0], other: names[1] } };
            return { key: `codeStudio.auraStep${id}Many`, text: many, vars: { count: names.length } };
        };
        switch (verb) {
            case 'read': return now ? files('Reading', 'Reading {{file}}', 'Reading {{file}} and {{other}}', 'Reading {{count}} files', 'Reading files')
                : files('Read', '{{file}} read', '{{file}} and {{other}} read', '{{count}} files read', 'Files read');
            case 'write': return now ? files('Writing', 'Changing {{file}}', 'Changing {{file}} and {{other}}', 'Changing {{count}} files', 'Changing files')
                : files('Written', '{{file}} changed', '{{file}} and {{other}} changed', '{{count}} files changed', 'Files changed');
            case 'delete': return now ? files('Deleting', 'Deleting {{file}}', 'Deleting {{file}} and {{other}}', 'Deleting {{count}} files', 'Deleting files')
                : files('Deleted', '{{file}} deleted', '{{file}} and {{other}} deleted', '{{count}} files deleted', 'Files deleted');
            case 'list': return now ? { key: 'codeStudio.auraStepListing', text: 'Looking through the folders' } : { key: 'codeStudio.auraStepListed', text: 'Looked through the folders' };
            case 'run': return subject ? { key: '', text: '', code: subject.split('\n')[0] } : { key: 'codeStudio.auraStepRun', text: 'Command run' };
            case 'search': return subject ? { key: 'codeStudio.auraStepSearch', text: 'Searched for “{{query}}”', vars: { query: subject } } : { key: 'codeStudio.auraStepSearchBare', text: 'Searched the files' };
            case 'web': return { key: 'codeStudio.auraStepWeb', text: 'Looked it up on the web' };
            case 'memory': return { key: 'codeStudio.auraStepMemory', text: 'Looked into the memory' };
            case 'skill': return { key: 'codeStudio.auraStepSkill', text: 'Skill {{name}} loaded', vars: { name: subject || '' } };
            default: {
                const name = steps[0].tool.replace(/_/g, ' ');
                return subject ? { key: 'codeStudio.auraStepToolAt', text: 'Tool {{name}}: {{target}}', vars: { name, target: subject } } : { key: 'codeStudio.auraStepTool', text: 'Tool {{name}} used', vars: { name } };
            }
        }
    }

    // What stands behind a line of the steps, to be opened: [{ path, text }]. path is a file that can be opened, text what the step
    // was about and what it brought, unless the line says it already. All of it is text from outside.
    function stepDetails(line) {
        let room = MAX_DETAIL;
        const take = value => {
            const text = Array.from(String(value || '').trim()).slice(0, room).join('');
            room -= Array.from(text).length;
            return text;
        };
        return line.steps.map(step => {
            const isFile = (step.kind === 'path' && !['delete', 'list'].includes(line.verb)) || (!step.kind && ['read', 'write'].includes(line.verb));
            const path = isFile ? step.subject : '';
            const inLine = ['run', 'search'].includes(line.verb) && step.subject.length <= SHORT_SUBJECT && !step.subject.includes('\n');
            const about = isFile || inLine ? '' : take(step.subject);
            const result = step.result.trim() === step.error || /^\s*\{\s*"status"\s*:\s*"\w+"\s*\}\s*$/.test(step.result) ? '' : take(step.result);
            return { path, text: [about, result].filter(Boolean).join('\n') };
        }).filter(item => item.path || item.text);
    }

    // All steps of the turn in one line: how many, and how many of them failed.
    function stepSum(turn) {
        const steps = turn.parts.filter(part => part.kind === 'steps').flatMap(part => part.steps);
        return { count: steps.length, failed: steps.filter(step => step.state === 'failed').length };
    }

    // What the turn does right now, for the line at its end: '' when a step, the text or a question shows it already.
    function turnActivity(turn) {
        if (turn.status !== 'running') return '';
        const part = lastPart(turn);
        if (part && part.kind === 'question' && part.state === 'open') return '';
        if (part && part.kind === 'steps' && part.steps.some(step => step.state === 'running' || step.state === 'waiting')) return '';
        if (part && part.kind === 'text' && !part.closed && !turn.preparing && !turn.thinking) return '';
        return turn.preparing ? 'preparing' : 'thinking';
    }

    return {
        newTurn, reduceTurn, endTurn, turnText, sentText, shownText, checkpointLabel, storedTurns, mergeTurns, conversationGroups, visibleText, splitMarkdown, growingCode, healTail,
        codeBlocks, codeInfo, linkTarget, subjectOfCall, stepLines, stepDetails, stepSum, turnActivity
    };
});
