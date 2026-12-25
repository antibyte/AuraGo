import { describe, expect, it, test } from 'vitest';
import { find } from './satellites';

const all = [{ id: 'hubble', seen: 3 }, { id: 'iss', seen: 5 }];

describe('find', () => {
    it('returns the satellite', () => {
        expect(find(all, 'hubble').seen).toBe(3);
    });
    it('names an unknown satellite (with "quotes" & $signs)', () => {
        expect(() => find(all, 'mir')).toThrow('unknown satellite: mir');
    });
    it.each([['hubble', 3], ['iss', 5]])('knows %s', (id, seen) => {
        expect(find(all, id as string).seen).toBe(seen);
    });
});

test('fails on purpose', () => {
    expect(find(all, 'iss').seen).toBe(4);
});

test.skip('is skipped', () => {});
