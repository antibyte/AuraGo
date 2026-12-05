// AuraSaga AI suite: ai-client, flow-input and flow-ai. Later parts fill it; for now it checks that the stubs load.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['ai-client', 'flow-input', 'flow-ai'];

await check('the AI modules load and own their namespaces', () => {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    assert.equal(typeof SG.aiClient, 'object');
    assert.equal(typeof SG.flowInput, 'object');
    assert.equal(typeof SG.flowAi, 'object');
});

summary();
