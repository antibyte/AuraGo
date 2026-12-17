// Build an optional file:// preview of the same packaged game. The Desktop
// still uses the normal adapter and verified, lazily loaded resource set.
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const locale = process.argv[2] || 'de';
if (!/^[a-z]{2}$/.test(locale)) throw Error('Expected a two-letter desktop locale');
const base = '/3d/voxel-territory/';
const vendor = '/js/vendor/voxel-territory/';
const read = (path) => fs.readFile('ui' + path, 'utf8');
const words = Object.fromEntries(
    Object.entries(JSON.parse(await read('/lang/desktop/' + locale + '.json'))).filter(([key]) =>
        key.startsWith('voxel_territory.'),
    ),
);
const manifest = JSON.parse(await read(vendor + 'manifest.json'));
const assets = {};
async function embed(path, type, hash) {
    const bytes = await fs.readFile('ui' + path);
    if (createHash('sha256').update(bytes).digest('hex') !== hash) throw Error('Stale preview asset ' + path);
    assets[path] = [type, bytes.toString('base64')];
}
for (const [file, entry] of Object.entries(manifest.files)) await embed(vendor + file, 'text/javascript', entry.sha256);
for (const [file, entry] of Object.entries(manifest.audio)) await embed(base + file, 'audio/ogg', entry.sha256);
await embed(base + 'kit.json', 'application/json', manifest.kit);
await embed(base + 'portraits.webp', 'image/webp', manifest.portraits);
await embed(base + 'posters.webp', 'image/webp', manifest.posters);
await embed(base + 'newspapers.webp', 'image/webp', manifest.newspapers);
let css = await read('/css/desktop-app-voxel-territory.css');
for (const [path, type] of [
    ['/fonts/BarlowCondensed-SemiBold.ttf', 'font/ttf'],
    ['/fonts/special-elite-latin-400-normal.woff2', 'font/woff2'],
    ['/img/desktop-icons/voxel-territory.svg', 'image/svg+xml'],
]) {
    css = css.replace(path, 'data:' + type + ';base64,' + (await fs.readFile('ui' + path)).toString('base64'));
}
const notices = [
    'Voxel Territory  /  AuraGo contributors · antibyte',
    await read(vendor + 'LICENSE.txt'),
    await read(base + 'music/LICENSE.md'),
    await read(base + 'radio/LICENSE.md'),
    await read(base + 'pain/CREDITS.md'),
    await read(base + 'foley/CREDITS.md'),
    'Special Elite by Astigmatic. https://fonts.google.com/specimen/Special+Elite',
    await read('/fonts/BarlowCondensed-LICENSE.txt'),
    await fs.readFile('licences/texts/Apache-2.0.txt', 'utf8'),
].join('\n\n');
const js = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const output = 'ui/reports/voxel-territory/Voxel-Territory.html';
const page = `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8"><title>Voxel Territory</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body,main{margin:0;width:100%;height:100%;overflow:hidden;background:#182624;color:#eddcb2}
dialog{background:#152323;color:#e8e1c5;max-width:76vw;max-height:70vh}pre{white-space:pre-wrap;overflow-wrap:anywhere}
#credits{position:fixed;bottom:6px;right:9px;cursor:pointer;background:#172522aa;color:#e5dfc9;border:none;font:14px VTHead,sans-serif}
${css}</style></head>
<body><main id="host"></main><button hidden id="credits">©</button><dialog><form method="dialog"><button>×</button></form><pre></pre></dialog>
<script>${await read('/js/desktop/apps/voxel-territory.js')}</script>
<script type="module">
const assets=${js(assets)}, words=${js(words)}, urls=new Map();
window.AuraLazyAssets={versionedURL(path){
    if(!urls.has(path)){
        const [type,data]=assets[path];
        // An opaque file origin can reject a module worker at a blob:null URL.
        if(path.endsWith('/simulation.js'))return 'data:'+type+';base64,'+data;
        const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type});
        urls.set(path,URL.createObjectURL(blob));
    }
    return urls.get(path);
}};
const credits=document.querySelector('#credits');
document.querySelector('pre').textContent=${js(notices)};
credits.onclick=()=>document.querySelector('dialog').showModal();
const app=window.VoxelTerritoryApp, host=document.querySelector('#host');
new MutationObserver(()=>{credits.hidden=!host.querySelector('.vt-lobby')}).observe(host,{childList:true,subtree:true});
await app.render(host,'preview',{t:key=>words[key]||key,isActive:()=>!document.querySelector('dialog').open});
window.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    app.dispose('preview');
    for(const url of urls.values())URL.revokeObjectURL(url);
});
</script></body></html>`;
await fs.mkdir('ui/reports/voxel-territory', { recursive: true });
await fs.writeFile(output, page);
console.log(output, Buffer.byteLength(page), 'bytes');
