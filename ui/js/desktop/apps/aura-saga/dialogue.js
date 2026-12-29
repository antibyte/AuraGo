/* AuraSaga dialogue: greetings and topics per person from the hand-written dialogue trees. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    // The dialogue tree of a person as { id, tree }, or null when the person or the tree is unknown.
    function treeOf(pack, personId) {
        if (!hasOwn(pack.people, personId)) return null;
        const treeId = pack.people[personId].dialogue;
        if (!hasOwn(pack.dialogue, treeId)) return null;
        return { id: treeId, tree: pack.dialogue[treeId] };
    }

    function seenKey(treeId, topicId) {
        return 'topic:' + treeId + '.' + topicId;
    }

    // A topic is offered when its condition holds and it is not a once topic that was already asked.
    function offered(pack, state, treeId, topic) {
        if (topic.once && state.seen && state.seen[seenKey(treeId, topic.id)]) return false;
        return !!SG.rules.test(pack, state, topic.when, NO_CTX);
    }

    function findTopic(tree, topicId) {
        const list = Array.isArray(tree.topics) ? tree.topics : [];
        for (let i = 0; i < list.length; i += 1) {
            if (list[i].id === topicId) return list[i];
        }
        return null;
    }

    function greet(pack, state, personId) {
        const found = treeOf(pack, personId);
        if (!found) return null;
        const list = Array.isArray(found.tree.greet) ? found.tree.greet : [];
        for (let i = 0; i < list.length; i += 1) {
            const entry = list[i];
            if (SG.rules.test(pack, state, entry.when, NO_CTX)) {
                return SG.pack.textKey(pack, 'greet', found.id, entry.say || 'default');
            }
        }
        return null;
    }

    function topics(pack, state, personId) {
        const found = treeOf(pack, personId);
        if (!found) return [];
        const out = [];
        const list = Array.isArray(found.tree.topics) ? found.tree.topics : [];
        list.forEach((topic) => {
            if (!offered(pack, state, found.id, topic)) return;
            const cost = topic.cost ? SG.util.clone(topic.cost) : null;
            out.push({
                id: topic.id,
                key: SG.pack.textKey(pack, 'topic', found.id, topic.id, 'label'),
                cost: cost,
                enabled: !cost || !!SG.rules.canPay(pack, state, cost)
            });
        });
        return out;
    }

    // Both the turn number and the meters may have changed since the topic was offered.
    function say(pack, draft, personId, topicId, events, before = draft) {
        const found = treeOf(pack, personId);
        if (!found) return false;
        const topic = findTopic(found.tree, topicId);
        if (!topic || !offered(pack, before, found.id, topic)) return false;
        const lines = typeof topic.lines === 'number' ? topic.lines : 1;
        for (let n = 1; n <= lines; n += 1) {
            events.push({ t: 'text', key: SG.pack.textKey(pack, 'topic', found.id, topic.id, n), speaker: personId });
        }
        if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
        draft.seen[seenKey(found.id, topic.id)] = true;
        SG.rules.apply(pack, draft, Array.isArray(topic.do) ? topic.do : [], events);
        return true;
    }

    SG.dialogue = { greet: greet, topics: topics, say: say };
})(typeof window !== 'undefined' ? window : globalThis);
