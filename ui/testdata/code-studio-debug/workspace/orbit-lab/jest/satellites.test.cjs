const find = (all, id) => all.find((satellite) => satellite.id === id);
const all = [{ id: 'hubble', seen: 3 }, { id: 'iss', seen: 5 }];

describe('find', () => {
    it('returns the satellite', () => {
        expect(find(all, 'hubble').seen).toBe(3);
    });
    it('fails on purpose', () => {
        expect(find(all, 'iss').seen).toBe(4);
    });
    it.skip('is skipped', () => {});
});
