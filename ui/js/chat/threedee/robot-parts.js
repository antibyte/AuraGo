// Builds the four parts of one robot from a loaded GLB: rig, damage, animator and ghost pool.

import { createRig } from './robot-rig.js';
import { createAnimator } from './robot-animator.js';
import { createDamage } from './robot-damage.js';
import { createGhostPool } from './ghosts.js';

// options: { id: 'blue'|'red', size, maxGhosts, random }
export function createRobotParts(gltf, options) {
    const id = options.id === 'red' ? 'red' : 'white';
    const random = options.random || Math.random;
    const rig = createRig(gltf, { id, size: options.size });
    return {
        rig,
        damage: createDamage(rig, { random }),
        animator: createAnimator(rig, id, { random }),
        ghosts: createGhostPool(rig, options.maxGhosts)
    };
}
