// Development only. Bake original SVG artwork into independently movable transparent layers.
// The first cell is the complete poster, so thumbnail consumers need no animation engine.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync, mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { svg } from './ink.mjs';
import { illustrations, cell, rect } from './illustrations.mjs';
import { encodePNG } from '../lib/png.mjs';

const dir = join(import.meta.dirname,'../masters/motion');
const check = process.argv.includes('--check');
const pack = [];
const hash = data => createHash('sha256').update(data).digest('hex');
function publish(file, bytes) {
  const name = join(dir, file);
  if (existsSync(name) && readFileSync(name).equals(bytes)) return;
  if (check) throw Error('Stale motion master: '+file);
  writeFileSync(name+'.tmp',bytes);
  renameSync(name+'.tmp',name);
}
mkdirSync(dir,{recursive:true});
const sheet = createCanvas(1400,140*Math.ceil(illustrations.length/10)), proof = sheet.getContext('2d');
for (const [i,{id,layers}] of illustrations.entries()) {
  if (layers.length<2 || layers.length>5 || !layers.some(l=>l.seconds)) throw Error(id);
  const canvas = createCanvas(3*cell, Math.ceil((layers.length+1)/3)*cell);
  const ctx = canvas.getContext('2d');
  for (const [index,layer] of layers.entries()) {
    const image = await loadImage(Buffer.from(svg(layer.body)));
    ctx.drawImage(image,...rect(index+1));
    ctx.drawImage(image,...rect(0));
  }
  const pixels = Buffer.from(ctx.getImageData(0,0,canvas.width,canvas.height).data);
  const bytes = encodePNG({width:canvas.width,height:canvas.height,pixels});
  publish(id+'.png',bytes);
  pack.push({id,source:hash(layers.map(l=>svg(l.body)).join('')),sha256:hash(bytes)});
  const x = i%10*140, y = Math.floor(i/10)*140;
  proof.fillStyle = (i+Math.floor(i/10))%2 ? '#f6f0dc':'#e0eaf8';
  proof.fillRect(x,y,140,140);
  proof.drawImage(canvas,...rect(0),x+6,y,128,128);
  proof.fillStyle = '#283250';
  proof.font = '12px Arial';
  proof.textAlign = 'center';
  proof.fillText(id,x+70,y+134);
}
publish('index.json',Buffer.from(JSON.stringify(pack,null,2)+'\n'));
if (process.argv.includes('--sheet')) {
  const reports = join(import.meta.dirname,'../../../ui/reports/storymaker-raster');
  mkdirSync(reports,{recursive:true});
  writeFileSync(join(reports,'motion.png'),sheet.toBuffer('image/png'));
}
console.log('Painted '+pack.length+' layered illustrations.');
