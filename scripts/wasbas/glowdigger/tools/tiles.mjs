// tiles.mjs - tile ids and flags shared by the builders, the validator and (by hand-kept copy) asm/game.asm
import { TILE_NAMES } from './art.mjs';
export const ID = Object.fromEntries(TILE_NAMES.map((n, i) => [n, i]));
export const TF = { SOLID: 1, ONEWAY: 2, HAZ: 4, COLLECT: 8, CONV: 16, CRUMBLE: 32, BACKDROP: 64, SPRING: 128 };
export const FLAGS = Array(32).fill(0);
FLAGS[ID.air] = TF.BACKDROP;
FLAGS[ID.rock] = TF.SOLID;
FLAGS[ID.floor] = TF.SOLID;
for (const n of ['crumble1', 'crumble2', 'crumble3']) FLAGS[ID[n]] = TF.SOLID | TF.CRUMBLE;
for (const n of ['convL', 'convR']) FLAGS[ID[n]] = TF.SOLID | TF.CONV;
for (const n of ['spikes', 'wire', 'stalactite']) FLAGS[ID[n]] = TF.HAZ;
FLAGS[ID.crystal] = TF.COLLECT;
FLAGS[ID.oneway] = TF.ONEWAY;
FLAGS[ID.spring] = TF.SOLID | TF.SPRING;
FLAGS[ID.door] = TF.SOLID;
for (let i = ID.deco1; i <= ID.deco7; i++) FLAGS[i] = TF.BACKDROP;
// hazard zones (rows inside the tile): spikes, wire, stalactite
export const HZ = { [ID.spikes]: [3, 7], [ID.wire]: [2, 5], [ID.stalactite]: [0, 4] };
// jump table: 0..7 up, 8 apex, 9..16 down (16 = terminal), 17..24 spring launch
export const JTAB = [-6, -5, -5, -4, -3, -2, -2, -1, 0, 1, 2, 2, 3, 4, 5, 5, 6, -8, -7, -6, -5, -4, -3, -2, -1];
export const W = 32, H = 21;
