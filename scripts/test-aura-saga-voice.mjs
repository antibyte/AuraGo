// AuraSaga voice suite: audio-voice and narrator. Later parts fill it; for now it checks that the stubs load.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['audio-voice', 'narrator'];

await check('the voice modules load and own their namespaces', () => {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    assert.equal(typeof SG.audioVoice, 'object');
    assert.equal(typeof SG.narrator, 'object');
});

summary();
