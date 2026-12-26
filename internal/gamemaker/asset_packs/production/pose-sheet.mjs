// Emit complete native RGBA cells in manifest order for the packer.
import { readFileSync } from 'node:fs';
import { actor } from './actors.mjs';
import { creature } from './creatures.mjs';
import { machine } from './machines.mjs';
import { effect } from './effects.mjs';
import { card } from './cards.mjs';

const definition = JSON.parse(readFileSync(0,'utf8'));
const renderers = { actor, creature, machine, effect, card };
for (const asset of definition.assets) {
    if (!asset.renderer) continue;
    const assembly = definition.assemblies?.find(a => a.id === asset.entity);
    const part = assembly?.parts.find(p => p.asset_id === asset.id);
    for (let i=0; i<asset.pose_count; i++) {
        try {
            const g = renderers[asset.renderer](asset,i,asset.pose_count,assembly);
            process.stdout.write(g.rgba(part?.x,part?.y));
        } catch (error) {
            throw Error(asset.id + ' frame ' + i, {cause:error});
        }
    }
}
