export interface Satellite {
    id: string;
    seen: number;
}

export function find(all: Satellite[], id: string): Satellite {
    const found = all.find((satellite) => satellite.id === id);
    if (!found) throw new Error(`unknown satellite: ${id}`);
    return found;
}
