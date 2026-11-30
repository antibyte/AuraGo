/* AuraGo desktop pet - maps agent events and replies to a pet reaction.
 *
 * Pure helpers for pet-runtime.js: they only read the event payload and return a
 * reaction id (thinking, working, editing, testing, waiting, waving, success,
 * error, celebrating) or an empty string. Nothing here touches the DOM or the pet
 * state; pet-runtime.js plays the reaction. Exposed as window.PetReactions.
 */
(function () {
    'use strict';

    function eventDetail(data) {
        if (!data) return '';
        const payload = data.payload && typeof data.payload === 'object' ? data.payload : data;
        return String(payload.tool_name || payload.toolName || data.detail || data.message || '').toLowerCase();
    }

    function toolActivityReaction(data) {
        const detail = eventDetail(data);
        if (detail.includes('test') || detail.includes('pytest') || detail.includes('go test') || detail.includes('npm test')) return 'testing';
        if (detail.includes('write') || detail.includes('edit') || detail.includes('patch') || detail.includes('code')) return 'editing';
        if (detail.includes('wait') || detail.includes('sleep')) return 'waiting';
        return 'working';
    }

    function agentActionStateReaction(data) {
        const payload = data && data.payload && typeof data.payload === 'object' ? data.payload : data || {};
        const state = String(payload.state || payload.action_state || payload.actionState || '').toLowerCase();
        if (state === 'succeeded' || state === 'sanitized') return 'success';
        if (state === 'failed' || state === 'blocked' || state === 'cancelled') return 'error';
        if (state === 'started' || state === 'accepted') return toolActivityReaction(payload);
        if (state === 'proposed') return 'thinking';
        return '';
    }

    function petReactionForAgentEvent(data) {
        if (!data) return '';
        const event = data.event || data.type || '';
        if (event === 'thinking' || event === 'workflow_plan') return 'thinking';
        if (event === 'thinking_block') return data.state === 'stop' ? 'waiting' : 'thinking';
        if (event === 'tool_start') return toolActivityReaction(data);
        if (event === 'tool_end') return 'success';
        if (event === 'agent_action') return agentActionStateReaction(data);
        if (event === 'co_agent_spawn') return 'working';
        if (event === 'coding') return 'editing';
        if (event === 'error_recovery' || event === 'error') return 'error';
        if (event === 'question_user') return 'waving';
        if (event === 'final_response' || event === 'done') return 'success';
        return '';
    }

    function classifyAgentResponseReaction(text) {
        const message = String(text || '').toLowerCase();
        if (!message) return 'idle';
        if (/[?？]$/.test(message.trim())) return 'waving';
        if (message.includes('error') || message.includes('failed') || message.includes('fehler') || message.includes('problem')) return 'error';
        if (message.includes('done') || message.includes('fixed') || message.includes('fertig') || message.includes('erledigt') || message.includes('success')) return 'celebrating';
        return 'success';
    }

    window.PetReactions = {
        petReactionForAgentEvent,
        classifyAgentResponseReaction
    };
})();
