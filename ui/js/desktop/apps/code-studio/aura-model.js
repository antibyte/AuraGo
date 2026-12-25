/* Code Studio, Aura: what a turn of the chat is, without DOM access - the events of the stream folded into parts (text, steps,
   questions, notes), how it ends, and the wording of the steps. The text itself is read by aura-text-model.js, whose functions
   are here as well; stored conversations are in aura-history-model.js. Runs in the code-studio bundle
   (window.CodeStudioAuraModel) and under node (aura-model.test.cjs). Labels are { key, text, vars } for tr(). */
(function (root, factory) {
    'use strict';
    const api = factory(root.CodeStudioAuraTextModel);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    root.CodeStudioAuraModel = api;
})(window, TEXT => {
    'use strict';

    const MAX_SUBJECT = 160;
    const MAX_DETAIL = 4000;
    const SHORT_SUBJECT = 40; // is to be read whole in the line of its step
    const MAX_OPTIONS = 50; // answers of a question that are shown
    // Before the first call of a tool the agent reads the rules for it and then calls it again. That is no step of the work.
    const RULES_LOADED = /^\{"status":"blocked","code":"task_rules_loaded"/; // the event may cut the rest
    const RUNNING_STATES = ['proposed', 'accepted', 'started'];
    const FAILED_STATES = ['failed', 'blocked', 'unknown', 'needs_setup'];
    const FILE_TOOLS = ['virtual_desktop_files', 'code_studio_workspace', 'filesystem', 'file_editor', 'file_reader_advanced'];
    const SHELL_TOOLS = ['execute_shell', 'execute_remote_shell', 'execute_python', 'execute_sandbox'];
    const { visibleText, withoutCall } = TEXT;

    /* ---- A turn ---- */

    // status: running, done, stopped, failed, interrupted. interrupted is for a stored turn without an answer; closed then says
    // that the window went away during it. parts: { id, kind: 'text' | 'steps' | 'question' | 'note' | 'file', ... } in their
    // order. heard: the server has answered with anything at all, so the turn has begun there. unseen: this page has not seen its end.
    // tokens: null | { count, estimated }.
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

    function addNote(turn, words) {
        if (!words || turn.parts.some(part => part.kind === 'note' && part.text === words)) return null;
        return addPart(turn, { kind: 'note', text: words });
    }

    // The stored answer of the turn: it is complete and clean, the streamed text may lack its end or hold a discarded attempt.
    function finalText(turn, stored) {
        const answer = visibleText(stored);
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
        turn.unseen = !complete && !turn.error; // What it said as its last word may still come from the store.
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

    // The server takes a message that begins with a slash for a command. In backticks the first word reaches the model.
    function sentText(words) {
        return String(words || '').replace(/^\s*(\/\S+)/, (_, word) => (word.includes('`') ? `"${word}"` : '`' + word + '`'));
    }

    function shownText(words) { return String(words || '').replace(/^`(\/[^`\s]+)`/, '$1'); }

    /* ---- Questions and steps ---- */

    function addQuestion(turn, event) {
        let question = payloadOf(event);
        if (question === event && event.detail) question = payloadOf({ payload: event.detail });
        if (!question || !question.question) return null;
        const id = String(question.question_id || '');
        if (turn.parts.some(part => part.kind === 'question' && part.questionId === id)) return null;
        const options = (Array.isArray(question.options) ? question.options : []).filter(option => option && typeof option === 'object').map(option => ({
            value: String(option.value || option.label || ''), label: String(option.label || option.value || ''), description: String(option.description || '')
        })).filter(option => option.value);
        return addPart(turn, {
            kind: 'question', state: 'open', questionId: id, sessionId: String(question.session_id || ''), text: String(question.question),
            options: options.slice(0, MAX_OPTIONS), more: Math.max(0, options.length - MAX_OPTIONS), freeText: !!question.allow_free_text || !options.length, seconds: Number(question.timeout_seconds) || 120, answer: ''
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
        if (state === 'failed' && RULES_LOADED.test(bareResult(action.error || action.result))) {
            part.steps.splice(part.steps.indexOf(step), 1);
            if (!part.steps.length) turn.parts.splice(turn.parts.indexOf(part), 1);
            return null;
        }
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

    const bareResult = text => String(text || '').replace(/^Tool Output:\s*/i, '');

    // {} for what is no object.
    function parsed(text) {
        try { return Object(JSON.parse(bareResult(text))); } catch (_) { return {}; }
    }

    function firstLine(text) {
        const line = bareResult(text).split('\n').map(value => value.trim()).find(Boolean) || '';
        const { error, message, status } = parsed(line);
        return String(error || message || status || line).slice(0, MAX_SUBJECT);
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
            const joins = ['read', 'write', 'delete', 'list'].includes(verb) && !['failed', 'waiting', 'cancelled'].includes(step.state);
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

    // What was not done must not read as if it was. Nobody knows how far a cancelled step has come. null: the words for all fit.
    function undoneLabel({ verb, steps: [{ subject }], state }) {
        const file = fileName(subject);
        const label = (bare, named) => (file ? { ...named, vars: { file } } : bare);
        if (!['read', 'write', 'delete', 'list', 'skill'].includes(verb)) return null;
        if (state === 'cancelled') return label({ key: 'codeStudio.auraStepCancelled', text: 'Cancelled' }, { key: 'codeStudio.auraStepCancelledOne', text: '{{file}}: cancelled' });
        switch (verb) {
            case 'read': return label({ key: 'codeStudio.auraStepNotRead', text: 'Files not read' }, { key: 'codeStudio.auraStepNotReadOne', text: '{{file}} not read' });
            case 'write': return label({ key: 'codeStudio.auraStepNotWritten', text: 'Files not changed' }, { key: 'codeStudio.auraStepNotWrittenOne', text: '{{file}} not changed' });
            case 'delete': return label({ key: 'codeStudio.auraStepNotDeleted', text: 'Files not deleted' }, { key: 'codeStudio.auraStepNotDeletedOne', text: '{{file}} not deleted' });
            case 'list': return { key: 'codeStudio.auraStepNotListed', text: 'Folders not looked through' };
            default: return { key: 'codeStudio.auraStepNoSkill', text: 'Skill {{name}} not loaded', vars: { name: subject } };
        }
    }

    function lineLabel(line) {
        const { verb, steps, state } = line;
        const undone = ['failed', 'cancelled'].includes(state) && undoneLabel(line);
        if (undone) return undone;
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
        ...TEXT, newTurn, addPart, reduceTurn, finalText, endTurn, turnText, sentText, shownText, subjectOfCall, stepLines, stepDetails, stepSum, turnActivity
    };
});
