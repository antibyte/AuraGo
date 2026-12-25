import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { illustrations, rect } from './illustrations.mjs';
import { svg } from './ink.mjs';
import { decodePNG } from '../lib/png.mjs';
import { NAMES, nameKey } from '../lib/names.mjs';

const dir = join(import.meta.dirname, '../masters/motion');
const read = file => fs.readFileSync(join(dir,file));
const hash = data => createHash('sha256').update(data).digest('hex');
function verified(file, sha256) {
  const bytes = read(file);
  if (hash(bytes) !== sha256) throw Error('Changed motion master: '+file);
  return bytes;
}
function item(kind, slug, tags, usage, fields) {
  const id = kind+'.'+slug;
  return {id,kind,name:id,name_key:nameKey(id),tags:[...new Set([...tags,...NAMES[id]])],usage_example:usage,...fields};
}

export function addMotionLibrary(entries,put,thumb) {
  const sources = new Map(JSON.parse(read('index.json')).map(e=>[e.id,e]));
  if (illustrations.length!==100 || sources.size!==100) throw Error('Expected 100 layered props');
  for (const {id,tags,layers} of illustrations) {
    const source = sources.get(id);
    if (source?.source!==hash(layers.map(l=>svg(l.body)).join(''))) throw Error('Repaint '+id+' with motion/paint.mjs');
    const texture = 'textures/props/'+id+'.png', file = 'props/'+id+'.json';
    const bytes = verified(id+'.png', source.sha256);
    put(texture,bytes);
    const motion = layers.map(({body,...track},i)=>({rect:rect(i+1),...track}));
    put(file,{viewbox:[0,0,120,120],image:{file:texture,rect:rect(0)},motion});
    entries.push(item('prop',id,['animated','animiert',...tags],{do:'show',item:'prop.'+id,at:'right',entry:'pop'},
      {file,animated:true,resources:[texture],thumb:thumb('prop.'+id,decodePNG(bytes),rect(0)),anchor:{x:.5,y:.91},size:{h:.22}}));
  }

  const sounds = JSON.parse(read('sounds/index.json'));
  if (new Set(sounds.map(e=>e.sha256)).size!==100 || sounds.length!==100 || sounds.filter(e=>e.loop).length!==20)
    throw Error('Expected 80 distinct effects and 20 ambient loops');
  for (const {id,tags,loop,take,sources,sha256} of sounds) {
    const file = 'sfx/'+id+'.wav';
    put(file,verified('sounds/'+id+'.wav',sha256));
    if (!sources.length || sources.some(s=>s.license!=='CC0-1.0' || !s.author || !s.page)) throw Error('Incomplete credits: '+id);
    const source = {kind:'recording',basis:[...new Set(sources.map(s=>s.author))].join(', ')+' (CC0-1.0)',url:sources[0].page};
    const labels = loop ? ['loop','ambience','atmosphere','Umgebung','Atmosphäre'] : ['effect','Effekt'];
    entries.push(item('sfx',id,[...labels,...tags],{do:'sfx',sound:'sfx.'+id},
      {file,thumb:'',align:'onset',impact_ms:take.impact_ms,source,takes:[{file,...take}],
        ...(loop ? {loop:true,hit:{over_db:-6,dip_db:0}} : {})}));
  }
}
