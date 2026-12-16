#!/usr/bin/env node
// Generates ui/js/desktop/apps/homepage-studio-icons.js from the Lucide subset in
// assets/storymaker/icons/lucide.json (ISC, see assets/storymaker/icons/LICENSE.txt).
//
// The output is a file format: a saved page may name any icon id, and parse()
// re-serializes byte for byte. So the data is append-only. On a later run the
// generator reads the existing output, keeps every entry exactly as it is,
// appends new ids at the end and fails when path data of an existing id differs.
//
// Usage: node scripts/gen-homepage-studio-icons.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'assets/storymaker/icons/lucide.json');
const target = join(root, 'ui/js/desktop/apps/homepage-studio-icons.js');

// Ids that must exist in lucide.json (without the "icon." prefix). The pinned
// subset uses the newer Lucide names (circle-question-mark, undo-2, expand ...).
const lucide = `
arrow-up arrow-down arrow-left arrow-right arrow-up-right arrow-down-right arrow-left-right arrow-right-left
arrow-big-right arrow-down-to-line arrow-up-from-line arrow-right-to-line chevron-right chevrons-right
circle-arrow-right square-arrow-right corner-down-right move move-horizontal move-right expand shrink
undo-2 rotate-cw refresh-cw repeat iteration-cw monitor tablet smartphone monitor-smartphone zoom-in grid-3x3 magnet
upload download archive package file-archive eye eye-off save send rocket globe earth plus minus x trash copy clipboard
clipboard-check lock lock-open layers settings sliders-horizontal palette pipette link unlink pencil pen pen-tool
eraser highlighter search info circle-question-mark circle-exclamation-point triangle-exclamation-point circle-check
circle-x check square circle triangle diamond hexagon list list-ordered list-checks quote layout-dashboard hand mouse
crosshair focus component blocks shapes captions file-text newspaper equal circle-dot app-window table kanban
star heart phone phone-call mail mail-open map map-pin map-pinned compass navigation calendar calendar-check clock
timer alarm-clock hourglass camera image film video mic headphones eighth-notes shopping-bag shopping-cart store
credit-card wallet banknote coins receipt ticket gift percent tag truck car bus bike plane train-front ship
leaf sprout flower-2 tree-pine mountain sun moon cloud snowflake droplet flame umbrella wind coffee utensils chef-hat
salad carrot apple wheat briefcase building landmark house school factory users user circle-user contact handshake
award medal trophy crown shield shield-check badge-check gem graduation-cap book book-open library lightbulb brain
sparkles sparkle wand-sparkles zap party-popper thumbs-up message-circle message-square megaphone bell bookmark flag
target rss share-2 at-sign external-link wifi cpu code terminal database server laptop printer wrench hammer ruler
scale stethoscope pill heart-pulse microscope baby dog cat bird fish paw-print dumbbell bed bath sofa lamp
armchair shirt backpack tent anchor activity chart-line chart-bar chart-pie trending-up trending-down atom
flask-conical gauge face-slightly-smiling
`.trim().split(/\s+/);

// Icons for editor controls that the pinned lucide.json subset lacks (24 grid, stroke 2, round caps).
// Ids must not exist in lucide.json. Provenance, per id (also written to the NOTICE file):
//  - 'lucide': the geometry reproduces the icon of the same name from the full Lucide set
//    (https://lucide.dev, ISC), written down from the published icon, not drawn by us. Where Lucide lists
//    the icon as Feather-derived (see feather list in assets/storymaker/icons/LICENSE.txt) the MIT text applies too.
//  - 'own': drawn for this project from simple geometry (lines and rectangles); no upstream icon was copied.
//    They follow the Lucide grid and stroke convention only.
const provenance = {
    lucide: ['chevron-up', 'chevron-down', 'chevron-left', 'redo-2', 'rotate-ccw', 'history', 'zoom-out', 'menu',
        'text-align-start', 'text-align-center', 'text-align-end', 'type', 'heading', 'bold', 'italic', 'underline',
        'flip-horizontal', 'flip-vertical', 'mouse-pointer', 'scissors', 'play', 'group', 'panel-left', 'panel-right', 'columns-2'],
    own: ['ellipsis', 'grip-vertical', 'align-left', 'align-center-h', 'align-right', 'align-top', 'align-center-v',
        'align-bottom', 'distribute-h', 'distribute-v', 'bring-to-front', 'send-to-back', 'ungroup']
};
const circle = (cx, cy, r) => `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;
const custom = {
    'chevron-up': ['m18 15-6-6-6 6'],
    'chevron-down': ['m6 9 6 6 6-6'],
    'chevron-left': ['m15 18-6-6 6-6'],
    'redo-2': ['m15 14 5-5-5-5', 'M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13'],
    'rotate-ccw': ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
    history: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5', 'M12 7v5l4 2'],
    'zoom-out': [circle(11, 11, 8), 'm21 21-4.3-4.3', 'M8 11h6'],
    ellipsis: ['M12 12h.01', 'M19 12h.01', 'M5 12h.01'],
    'grip-vertical': ['M9 5h.01', 'M9 12h.01', 'M9 19h.01', 'M15 5h.01', 'M15 12h.01', 'M15 19h.01'],
    menu: ['M4 5h16', 'M4 12h16', 'M4 19h16'],
    'text-align-start': ['M21 5H3', 'M15 12H3', 'M17 19H3'],
    'text-align-center': ['M21 5H3', 'M17 12H7', 'M19 19H5'],
    'text-align-end': ['M21 5H3', 'M21 12H9', 'M21 19H7'],
    'align-left': ['M3 3v18', 'M7 6h13v4H7Z', 'M7 14h8v4H7Z'],
    'align-center-h': ['M12 3v18', 'M5 6h14v4H5Z', 'M8 14h8v4H8Z'],
    'align-right': ['M21 3v18', 'M4 6h13v4H4Z', 'M9 14h8v4H9Z'],
    'align-top': ['M3 3h18', 'M6 7v13h4V7Z', 'M14 7v8h4V7Z'],
    'align-center-v': ['M3 12h18', 'M6 5v14h4V5Z', 'M14 8v8h4V8Z'],
    'align-bottom': ['M3 21h18', 'M6 4v13h4V4Z', 'M14 9v8h4V9Z'],
    'distribute-h': ['M3 3v18', 'M21 3v18', 'M9 7h6v10H9Z'],
    'distribute-v': ['M3 3h18', 'M3 21h18', 'M7 9v6h10V9Z'],
    'bring-to-front': ['M8 8h12v12H8Z', 'M4 16V4h12v4'],
    'send-to-back': ['M4 4h12v12H4Z', 'M8 20h12V8h-4'],
    group: ['M3 7V5a2 2 0 0 1 2-2h2', 'M17 3h2a2 2 0 0 1 2 2v2', 'M21 17v2a2 2 0 0 1-2 2h-2', 'M7 21H5a2 2 0 0 1-2-2v-2', 'M8 8h3v3H8Z', 'M13 13h3v3h-3Z'],
    ungroup: ['M4 4h7v7H4Z', 'M13 13h7v7h-7Z'],
    type: ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'],
    heading: ['M6 12h12', 'M6 20V4', 'M18 20V4'],
    bold: ['M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8'],
    italic: ['M19 4h-9', 'M14 20H5', 'M15 4 9 20'],
    underline: ['M6 4v6a6 6 0 0 0 12 0V4', 'M4 20h16'],
    'flip-horizontal': ['M8 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h3', 'M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3', 'M12 20v2', 'M12 14v2', 'M12 8v2', 'M12 2v2'],
    'flip-vertical': ['M21 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3', 'M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3', 'M4 12H2', 'M10 12H8', 'M16 12h-2', 'M22 12h-2'],
    'mouse-pointer': ['M12.586 12.586 19 19', 'M3.688 3.037a.497.497 0 0 0-.651.651l6.5 15.999a.501.501 0 0 0 .947-.062l1.569-6.083a2 2 0 0 1 1.448-1.479l6.124-1.579a.5.5 0 0 0 .063-.947z'],
    scissors: [circle(6, 6, 3), circle(6, 18, 3), 'M8.12 8.12 12 12', 'M20 4 8.12 15.88', 'M14.8 14.8 20 20'],
    'panel-left': ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M9 3v18'],
    'panel-right': ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M15 3v18'],
    'columns-2': ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M12 3v18'],
    play: ['M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z']
};

const fail = message => { console.error('gen-homepage-studio-icons: ' + message); process.exit(1); };

const lib = JSON.parse(readFileSync(source, 'utf8'));
const byId = new Map(lib.icons.map(icon => [icon.id.replace(/^icon\./, ''), icon.paths]));
const wanted = new Map();
const missing = [];
for (const id of lucide) {
    if (!byId.has(id)) missing.push(id);
    else wanted.set(id, byId.get(id));
}
if (missing.length) fail('ids missing from lucide.json: ' + missing.join(', '));
for (const [id, paths] of Object.entries(custom)) {
    if (byId.has(id)) fail('custom id exists in lucide.json, remove it from the custom table: ' + id);
    if (wanted.has(id)) fail('duplicate id: ' + id);
    wanted.set(id, paths);
}
const bad = [...wanted.keys()].filter(id => !/^[a-z0-9-]{1,48}$/.test(id));
if (bad.length) fail('invalid ids: ' + bad.join(', '));

const marker = /\/\*data\*\/([\s\S]*?)\/\*end\*\//;
let existing = {};
if (existsSync(target)) {
    const found = readFileSync(target, 'utf8').match(marker);
    if (!found) fail('existing output has no data block');
    existing = JSON.parse(found[1]);
}
for (const [id, paths] of Object.entries(existing)) {
    if (wanted.has(id) && JSON.stringify(wanted.get(id)) !== JSON.stringify(paths)) {
        fail('refusing to change path data of existing icon: ' + id);
    }
}
const first = Object.keys(existing).length === 0;
const ids = Object.keys(existing);
const fresh = [...wanted.keys()].filter(id => !(id in existing));
if (first) fresh.sort();
const data = { ...existing };
for (const id of fresh) { data[id] = wanted.get(id); ids.push(id); }

const lines = ids.map(id => JSON.stringify(id) + ':' + JSON.stringify(data[id]));
const body = '{\n' + lines.join(',\n') + '\n}';

const noticeName = 'homepage-studio-icons.NOTICE.txt';
const noticeTarget = join(dirname(target), noticeName);
const upstream = readFileSync(join(root, 'assets/storymaker/icons/LICENSE.txt'), 'utf8').replace(/\r\n/g, '\n');
const isc = upstream.slice(upstream.indexOf('ISC License'), upstream.indexOf('\n---\n')).trim();
const mit = upstream.slice(upstream.indexOf('The MIT License (MIT)')).trim();
const featherAll = upstream.match(/derived from the Feather project:\n\n([^\n]+)/)[1].split(/,\s*/);
const lucideIds = ids.filter(id => byId.has(id));
const feather = lucideIds.filter(id => featherAll.includes(id));
const customCheck = Object.keys(custom).filter(id => !provenance.lucide.includes(id) && !provenance.own.includes(id));
if (customCheck.length) fail('custom icons without provenance: ' + customCheck.join(', '));
const featherCustom = provenance.lucide.filter(id => featherAll.includes(id));
const notice = [
    'Homepage Studio icons (ui/js/desktop/apps/homepage-studio-icons.js, generated by scripts/gen-homepage-studio-icons.mjs).',
    '',
    'Source of the path data: ' + lucideIds.length + ' icons copied from the Lucide subset in assets/storymaker/icons/lucide.json',
    '(lucide-static 1.82.0, https://lucide.dev; the same icons and notices as ui/img/storymaker/icons/NOTICE.txt), plus ' +
        Object.keys(custom).length + ' editor icons listed below.',
    'Lucide is ISC licensed. Some Lucide icons derive from Feather (Cole Bemis), MIT licensed. Both texts follow.',
    '',
    isc,
    '',
    '---',
    '',
    'Icons in this subset that Lucide lists as derived from the Feather project (MIT applies to them as well):',
    '',
    feather.concat(featherCustom).sort().join(', '),
    '',
    mit,
    '',
    '---',
    '',
    'Editor icons that are not part of the pinned lucide.json subset, with their origin:',
    '',
    'Reproduced from the Lucide icon of the same name (ISC; MIT as well for those marked Feather-derived):',
    provenance.lucide.map(id => id + (featherAll.includes(id) ? ' (Feather-derived)' : '')).join(', '),
    '',
    'Drawn for this project from plain lines and rectangles on the Lucide grid (no upstream icon copied):',
    provenance.own.join(', '),
    ''
].join('\n');

const output = `/* Homepage Studio icon subset. GENERATED by scripts/gen-homepage-studio-icons.mjs, do not edit.
   Append-only: saved pages name icons by id, so existing path data never changes.

   The paths come from Lucide (https://lucide.dev, ISC licence); some Lucide icons derive from Feather
   (Cole Bemis, MIT). Copyright notices, both licence texts, the list of Feather-derived icons in this
   file and the origin of the extra editor icons are in homepage-studio-icons.NOTICE.txt next to this file. */
(function () {
    'use strict';

    const data = /*data*/${body}/*end*/;

    const ids = Object.keys(data);
    const has = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(data, id);
    const encode = text => encodeURIComponent(text).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    const num = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback;

    // 24x24 outline, black, for CSS mask-image. Percent-encoded, so the value
    // contains no markup characters, quotes, hashes or whitespace.
    function url(id) {
        if (!has(id)) return '';
        const paths = data[id].map(d => "<path d='" + d + "'/>").join('');
        const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='2' " +
            "stroke-linecap='round' stroke-linejoin='round'>" + paths + '</svg>';
        return 'url("data:image/svg+xml,' + encode(svg) + '")';
    }

    // Inline markup for the editor UI. Colour follows the text colour.
    function svg(id, options) {
        if (!has(id)) return '';
        const o = options || {};
        const size = num(o.size, 18), stroke = num(o.stroke, 1.8);
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
            'stroke="currentColor" stroke-width="' + stroke + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            data[id].map(d => '<path d="' + d + '"/>').join('') + '</svg>';
    }

    window.HomepageStudioIcons = { ids, has, url, svg };
})();
`;
writeFileSync(target, output.replace(/\r\n/g, '\n'));
writeFileSync(noticeTarget, notice);
console.log('icons: ' + ids.length + ' (' + fresh.length + ' new) -> ' + target);
