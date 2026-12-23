/* Code Studio, Aura: what a turn of the chat is, without DOM access - the events of the stream folded into parts (text, steps,
   questions, notes), the wording of the steps, the split of an answer into finished blocks and its growing end, and where a
   link of the answer may lead. Runs in the code-studio bundle (window.CodeStudioAuraModel) and under node
   (aura-model.test.cjs). Labels are { key, text, vars } for tr(). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioAuraModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_SUBJECT = 160;
    const RUNNING_STATES = ['proposed', 'accepted', 'started'];
    const FAILED_STATES = ['failed', 'blocked', 'unknown', 'needs_setup'];
    const FILE_TOOLS = ['virtual_desktop_files', 'code_studio_workspace', 'filesystem', 'file_editor', 'file_reader_advanced'];
    const SHELL_TOOLS = ['execute_shell', 'execute_remote_shell', 'execute_python', 'execute_sandbox'];

    /* ---- A turn ---- */

    // status: running, done, stopped, failed. parts: { id, kind: 'text' | 'steps' | 'question' | 'note', ... } in their order.
    function newTurn() {
        return { status: 'running', parts: [], error: null, preparing: '', subjects: [], nextId: 1 };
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
        switch (event && (event.event || event.type)) {
            case 'llm_stream_delta': return addText(turn, event);
            case 'llm_stream_done': return closeText(turn, event);
            case 'tool_call': return nameStep(turn, detailOf(event));
            case 'agent_action': return addStep(turn, payloadOf(event));
            case 'question_user': return addQuestion(turn, event);
            case 'budget_warning':
            case 'budget_blocked': return addNote(turn, detailOf(event));
            case 'final_response': return finalText(turn, detailOf(event));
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
        part.text += content;
        return part;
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
        const same = value => visibleText(value).replace(/\s+/g, ' ') === answer.replace(/\s+/g, ' ');
        const known = turn.parts.find(part => part.kind === 'text' && same(part.text));
        if (known) return known;
        const part = lastPart(turn);
        if (!part || part.kind !== 'text') return addPart(turn, { kind: 'text', text: answer, closed: true });
        part.text = answer;
        part.closed = true;
        return part;
    }

    // The end of the stream. complete says whether the server finished it; without that the connection broke.
    function endTurn(turn, { complete = true, stopped = false, error = null } = {}) {
        turn.preparing = '';
        if (error) turn.error = error;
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
    // empty line outside of a code block, unless the next line continues a list.
    function splitMarkdown(source) {
        const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
        const closed = [];
        let block = [];
        let fence = '';
        let gap = false;
        let list = false;
        for (const [index, line] of lines.entries()) {
            const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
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
            if (!block.length) list = /^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(line);
            block.push(line);
            if (mark && !fence) fence = mark[1];
            else if (mark && fence && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = '';
        }
        return { closed, tail: block.join('\n').trimEnd() };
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
            part.steps.push({ id, tool, operation: String(action.operation || (call && call.operation) || ''), subject: String(action.subject || (call && call.subject) || ''), named: !!call, state, error: '', ms: 0 });
        }
        turn.preparing = '';
        const step = part.steps.find(item => item.id === id);
        step.state = state;
        if (action.operation) step.operation = String(action.operation);
        if (action.duration_ms) step.ms = Number(action.duration_ms) || 0;
        if (state === 'failed') step.error = firstLine(action.error || action.result);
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
            default: return { key: 'codeStudio.auraStepTool', text: 'Tool {{name}} used', vars: { name: steps[0].tool.replace(/_/g, ' ') } };
        }
    }

    // What the turn does right now, for the line at its end: '' when a step, the text or a question shows it already.
    function turnActivity(turn) {
        if (turn.status !== 'running') return '';
        const part = lastPart(turn);
        if (part && part.kind === 'question' && part.state === 'open') return '';
        if (part && part.kind === 'steps' && part.steps.some(step => step.state === 'running' || step.state === 'waiting')) return '';
        if (part && part.kind === 'text' && !part.closed && !turn.preparing) return '';
        return turn.preparing ? 'preparing' : 'thinking';
    }

    return {
        newTurn, reduceTurn, endTurn, turnText, visibleText, splitMarkdown, healTail, codeBlocks, codeInfo, linkTarget, subjectOfCall, stepLines, turnActivity
    };
});
