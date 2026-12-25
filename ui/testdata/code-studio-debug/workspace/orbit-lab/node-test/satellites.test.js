import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';

describe('find', () => {
    it('adds', () => assert.equal(1 + 1, 2));
    it('fails on purpose', () => assert.equal(1 + 1, 3));
});
test('is skipped', { skip: true }, () => {});
