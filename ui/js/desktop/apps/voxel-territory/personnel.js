// Fictional casting. A roster slot belongs to a person across both legs,
// regardless of class, survival, team size or the uniform currently worn.
const allies = [
    'Rook', 'Moss', 'Pierce', 'Hollis', 'Cass', 'Ward', 'Ash', 'Byrd',
    'Reed', 'Doyle', 'Walsh', 'Hale', 'Finch', 'Stone', 'Pike', 'Lane',
].map((name, slot) => ({ name, appearance: slot % 3 }));

const alpine = [
    ['Hahn', 0], ['Linde', 3], ['Bauer', 2], ['Berg', 4],
    ['Kraus', 3], ['Fuchs', 2], ['Winter', 0], ['Eck', 4],
    ['Beck', 2], ['Dietz', 0], ['Voss', 4], ['Haas', 3],
    ['Roth', 0], ['Stark', 4], ['Wolff', 2], ['Kern', 3],
].map(([name, appearance]) => ({ name, appearance }));

// The three North African sites include an Italian-led Libyan detachment.
// The foundry's second squad includes one additional German reservist.
const northAfrica = alpine.slice();
northAfrica[1] = { name: 'Rossi', appearance: 4 };
northAfrica[5] = { name: 'Idris', appearance: 5 };
northAfrica[10] = { name: 'Salim', appearance: 6 };
northAfrica[15] = { name: 'Faraj', appearance: 1 };
const foundry = alpine.slice();
foundry[13] = { name: 'Weber', appearance: 1 };

export function personnel(index, team) {
    if (!team) return allies;
    return index < 3 ? northAfrica : index === 4 ? foundry : alpine;
}
