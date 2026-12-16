// Exterior IDs are -2 minus the block index. Keep the remaining
// ladders addressable after retirement, including during cut replay.
export const liftTag = (site, frame) => -2 - site.blocks.length - frame;

// World-space rung centres shared by the mesh builders and the pose sampler.
// Only this small numeric record crosses the worker boundary during a climb.
export function ladderLayout(l) {
    const well = !!l.well, deck = !!l.deck;
    const facing = well ? l.side : deck || l.side > 0 ? -1 : 1;
    const top = well ? 0 : l.levels.at(-1);
    const first = well ? 0.36 - 16 * 0.302 : facing < 0 ? 0.29 : 0.26;
    const pitch = well ? 0.302 : facing < 0 ? 0.29 : 0.28;
    const end = well ? 0.36 : deck || l.side ? top : top + 0.63;
    const count = 1 + Math.floor((end - first) / pitch + 1e-6);
    const x = l.x + facing * (well ? 1.327 : deck ? 0.27 : facing < 0 ? 0.3 : 0.48);
    return {
        x, z: l.z, facing, first, pitch, count,
        returnLength: well ? 0.78 : l.side ? Math.abs(l.exitX - x) : 0,
        last: first + (count - 1) * pitch,
        top, rail: well || l.side ? 0.46 : deck ? 0.44 : 0.48,
    };
}
