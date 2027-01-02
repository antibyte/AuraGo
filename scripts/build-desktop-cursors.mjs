// Original AuraGo vector artwork. Run with --check to verify the shipped assets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const palettes = {
  amiga: { ink: '#101823', edge: '#ffffff', top: '#ffffff', bottom: '#b9c4d2', accent: '#f06428', bg: '#2769b0', pixel: true },
  cyberpunk: { ink: '#061723', edge: '#b9ffff', top: '#fff778', bottom: '#d5be12', accent: '#29e6ff', bg: '#070b18' },
  black_gloss: { ink: '#07090f', edge: '#e0e8ff', top: '#c8d3e7', bottom: '#171e2e', accent: '#ffffff', bg: '#101116' },
  crazy: { ink: '#17110d', edge: '#fffdf7', top: '#fffdf7', bottom: '#e0d2ae', accent: '#ffd21f', bg: '#c60065' },
  lollipop: { ink: '#842e62', edge: '#ffffff', top: '#fff9fd', bottom: '#ffb8d9', accent: '#c2186b', bg: '#fff4f9' },
  organic: { ink: '#29180f', edge: '#f6e8cc', top: '#d5ad67', bottom: '#70472c', accent: '#ffe8ac', bg: '#22160f' },
  electronic_dreams: { ink: '#14264f', edge: '#fff6e0', top: '#fff6e0', bottom: '#f3dfb2', accent: '#ffcf66', bg: '#17428f' },
  windows_xp: { ink: '#102c62', edge: '#ffffff', top: '#f9fcff', bottom: '#70a9ed', accent: '#ffcf4c', bg: '#164a91' },
  green_slime: { ink: '#103d1e', edge: '#f3ffd3', top: '#c7ff52', bottom: '#4f9d20', accent: '#fff179', bg: '#15361d' },
  voxel_world: { ink: '#0b3a3c', edge: '#fff6df', top: '#fffaf0', bottom: '#e3cf9f', accent: '#b5822a', bg: '#0f4a4b' },
  dimension: { ink: '#122447', edge: '#eafcff', top: '#ffffff', bottom: '#71c9fc', accent: '#6756d8', bg: '#152847' },
  giger: { ink: '#14130f', edge: '#fffaf0', top: '#fffdf8', bottom: '#cbc3b2', accent: '#ff9a3c', bg: '#171613' },
  orbit: { ink: '#10151e', edge: '#eef3fa', top: '#f8f3ea', bottom: '#a9b8cc', accent: '#c4702c', bg: '#0c1017' }
};
const arrows = {
  amiga: 'M4 3H7V6H10V9H13V12H16V15H19V18H13V21H16V27H12V23H9V19H7V23H4Z',
  cyberpunk: 'M4 3L25 20L16 21L12 29L4 3Z',
  black_gloss: 'M4 3L25 20L16 21L21 29L16 32L11 23L5 28Z',
  crazy: '',
  lollipop: 'M4 3Q7 2 10 6L25 19Q27 22 23 22L17 22L21 29Q22 33 18 33Q16 33 15 30L11 24L6 28Q3 30 4 25Z',
  organic: 'M4 3C17 4 29 12 25 22C22 28 15 25 12 22L8 29C7 20 3 13 4 3Z',
  electronic_dreams: '',
  windows_xp: 'M4 3L27 19L18 21L14 31L4 3Z',
  green_slime: 'M4 3Q10 7 15 12L27 21L18 22L12 31L9 22L4 3Z',
  voxel_world: 'M4 3L27 21.5H17.5L22.3 32.5L16.3 35.2L11.6 24.3L4 30.5Z',
  dimension: 'M4 3L29 21L18 22L22 33L17 36L12 24L4 31Z',
  giger: '',
  orbit: 'M4 3L4 32L11.5 25L16.5 36L21 34L16 23.5H26.5Z'
};
const shapes = {
  pointer: 'M16 4C16 1 21 1 21 4V13C22 10 26 11 26 14C28 12 31 14 31 17C34 16 36 18 35 22L32 31Q30 35 25 35H20Q17 35 15 32L8 22C6 19 9 16 12 19L16 23Z',
  text: 'M12 5H28V9H23V31H28V35H12V31H17V9H12Z',
  grab: 'M13 17V9C13 6 17 6 17 9V16V5C17 2 22 2 22 5V16V8C22 5 27 5 27 8V18V12C27 9 32 9 32 12V25C32 32 28 35 21 35C17 35 14 33 12 29L6 21C4 18 7 15 10 18L13 22Z',
  grabbing: 'M10 17C8 12 12 9 15 13C14 8 20 7 21 12C22 8 27 9 27 14C30 11 34 14 32 19L30 29Q28 34 21 34Q13 34 10 28L6 21C4 17 8 15 11 19Z',
  move: 'M20 3L27 11H23V17H29V13L37 20L29 27V23H23V29H27L20 37L13 29H17V23H11V27L3 20L11 13V17H17V11H13Z',
  'ew-resize': 'M3 20L12 11V17H28V11L37 20L28 29V23H12V29Z',
  'ns-resize': 'M20 3L29 12H23V28H29L20 37L11 28H17V12H11Z'
};
// Diagonals share the precise centre/hotspot of the horizontal resize cursor.
shapes['nesw-resize'] = shapes['ew-resize'];
shapes['nwse-resize'] = shapes['ew-resize'];
// The waiting cursor of the harbour theme is a ship's wheel.
const shipWheel = `${Array.from({ length: 8 }, (_, i) => `<path d="M18.6 4.5H21.4V13H18.6Z" transform="rotate(${i * 45} 20 20)"/>`).join('')}<path fill-rule="evenodd" d="M20 8.5A11.5 11.5 0 1 0 20 31.5A11.5 11.5 0 1 0 20 8.5ZM20 12.5A7.5 7.5 0 1 1 20 27.5A7.5 7.5 0 1 1 20 12.5Z"/><circle cx="20" cy="20" r="3.6"/>`;
// The night sketchbook draws with a fountain pen, measures with dimension arrows and waits with a sleepy moon.
const penAt = body => `<g transform="translate(4 3) rotate(-37)">${body}</g>`;
const sketch = {
  default: penAt('<path d="M0 0C1.8 7.5 6.6 10.5 6.6 17.5L4.4 24H-4.4L-6.6 17.500C-6.6 10.5-1.8 7.5 0 0Z"/><path d="M-4.4 24H4.4V28.4H-4.4Z"/><path d="M-3.9 28.4H3.9L3.3 38.500Q0 40.2-3.3 38.500Z"/>'),
  'ew-resize': '<path d="M2.400 10.500H4.600V29.500H2.400ZM35.400 10.500H37.600V29.500H35.400ZM6.600 20L14.500 13V18H25.500V13L33.400 20L25.500 27V22H14.500V27Z"/>',
  wait: '<path d="M24.500 5.200A15.200 15.200 0 1 0 34.800 25.700A12.200 12.200 0 0 1 24.500 5.200Z"/><path d="M29 6.500H36L30.200 13.500H36.500" fill="none"/>'
};
sketch['ns-resize'] = `<g transform="rotate(90 20 20)">${sketch['ew-resize']}</g>`;
sketch['nesw-resize'] = sketch['nwse-resize'] = sketch['ew-resize'];
const sketchDetails = {
  default: penAt('<path d="M-4.400 24H4.400V28.400H-4.400Z" fill="#e8675a"/><path d="M-3.900 28.400H3.900L3.300 38.500Q0 40.200-3.300 38.500Z" fill="#3f72c4"/><path d="M0 0C1 4.300 2.900 6.900 4.500 9.600H-4.500C-2.900 6.900-1 4.300 0 0Z" fill="#1c4c9c" stroke="none"/><path d="M0 9.600V14.800M2.400 21.800L5.600 17.600M.6 21.800L5 15.400M1.300 36.900V30.800" stroke-width=".9"/><circle cx="0" cy="16.200" r="1.500" fill="#14264f" stroke="none"/>'),
  pointer: '<path d="M17.600 28.600L31.600 27.600" stroke="#e8675a" stroke-width="3"/><path d="M26 25L30.500 19.500M23.500 25L30.500 16.500" stroke-width=".9"/>',
  'not-allowed': '<path d="M11 11L29 29" stroke="#e8675a" stroke-width="3.200"/>',
  wait: '<path d="M13 28.500L20.500 32.500M11 25L23.500 31.600M10.200 21.300L26 29.600" stroke-width=".9"/><path d="M12.500 18.500Q14.200 20.300 16.200 18.900" stroke-width="1.300"/>',
  text: '<path d="M18.500 14H20M18.500 17H21.500M18.500 20H20M18.500 23H21.500M18.500 26H20" stroke-width=".9"/>',
  move: '<circle cx="20" cy="20" r="2.200" fill="#e8675a"/>',
  'ew-resize': '<path d="M20 18V22" stroke="#e8675a" stroke-width="2"/>'
};
sketchDetails.grab = sketchDetails.grabbing = '<path d="M14.500 28.800L29.500 28" stroke="#e8675a" stroke-width="3"/><path d="M24.500 25L29.500 19M22 25L29 17" stroke-width=".9"/>';
sketchDetails['nesw-resize'] = sketchDetails['nwse-resize'] = sketchDetails['ns-resize'] = sketchDetails['ew-resize'];
// The paper theatre points with a pair of scissors, stretches a moustache and waits with an alarm clock.
const ringAt = x => `<path fill-rule="evenodd" d="M${x} 25.4A5.4 5.4 0 1 0 ${x} 36.2A5.4 5.4 0 1 0 ${x} 25.4ZM${x} 28.300A2.500 2.500 0 1 1 ${x} 33.300A2.500 2.500 0 1 1 ${x} 28.300Z"/>`;
const cutout = {
  default: penAt(`${ringAt(-6.4)}${ringAt(6.4)}<path d="M0 0C2.800 6 3.900 12 3.300 19L7 26.200L3.200 27.600L0 22L-3.200 27.600L-7 26.200L-3.300 19C-3.900 12-2.800 6 0 0Z"/>`),
  'ew-resize': '<path d="M1.500 20L8.500 13.500V26.500ZM38.500 20L31.500 13.500V26.500Z"/><path d="M20 17.500C21.500 13.500 26 13 29 16.800C30.500 18.700 32 19 33.500 18.300V22.500C29.500 27.600 24 26.200 20 22.800C16 26.200 10.500 27.600 6.500 22.500V18.300C8 19 9.500 18.700 11 16.800C14 13 18.500 13.500 20 17.500Z"/>',
  wait: '<path d="M11.500 31L8.500 36M28.500 31L31.500 36" stroke-width="3.400"/><path d="M6.500 12.500A6 6 0 0 1 16.500 7.500ZM33.500 12.500A6 6 0 0 0 23.500 7.500Z"/><path d="M18.500 5.500H21.500V9.500H18.500Z"/><circle cx="20" cy="21.500" r="12"/>'
};
cutout['ns-resize'] = `<g transform="rotate(90 20 20)">${cutout['ew-resize']}</g>`;
cutout['nesw-resize'] = cutout['nwse-resize'] = cutout['ew-resize'];
const cutoutDetails = {
  default: penAt('<path d="M0 3.500V18M-1.700 9V17M1.700 9V17" stroke-width=".8"/><circle cx="0" cy="21" r="1.900" fill="#ffd21f" stroke-width="1"/><g stroke="#ff2f92" stroke-width="1.900"><circle cx="-6.400" cy="30.800" r="3.900"/><circle cx="6.400" cy="30.800" r="3.900"/></g>'),
  pointer: '<path d="M15.600 28.500L32.800 28L31 35Q24 36.500 17 34.800Z" fill="#ff2f92"/><path d="M19.500 29V34.500M23.500 29V35M27.500 29V34.800" stroke-width=".9"/><path d="M18.500 5.500V14M21 24.500V20M25 24.500V19.500M29 24.500V20.500" stroke-width=".9"/>',
  'not-allowed': '<path d="M11 11L29 29" stroke="#ff2f92" stroke-width="3.200"/>',
  wait: '<circle cx="20" cy="21.500" r="8.800" fill="#fffdf7"/><path d="M20 14.300V15.800M20 27.200V28.700M12.800 21.500H14.300M25.700 21.500H27.200" stroke-width="1"/><path d="M20 21.500V16.500M20 21.500L24 24" stroke="#ff2f92" stroke-width="1.900"/>',
  text: '<path d="M18.700 12H21.300M18.700 15H21.300M18.700 18H21.300M18.700 22H21.300M18.700 25H21.300M18.700 28H21.300" stroke-width=".8"/>',
  move: '<path d="M12.500 20Q20 13.500 27.500 20Q20 26.500 12.500 20Z" fill="#fffdf7"/><circle cx="20" cy="20" r="2.900" fill="#ff2f92" stroke-width="1"/><circle cx="20" cy="20" r="1.100" fill="#17110d" stroke="none"/>',
  'ew-resize': '<path d="M3.800 20L7.300 16.800V23.200ZM36.200 20L32.700 16.800V23.200Z" fill="#ff2f92" stroke="none"/><path d="M20 17.500C21.500 13.500 26 13 29 16.800C30.500 18.700 32 19 33.500 18.300V22.500C29.500 27.600 24 26.200 20 22.800C16 26.200 10.500 27.600 6.500 22.500V18.300C8 19 9.500 18.700 11 16.800C14 13 18.500 13.500 20 17.500Z" fill="#17110d" stroke="none"/><path d="M21.500 19.500Q25 15.500 29.500 21M22 21.500Q26 18.800 30 22.800M18.500 19.500Q15 15.500 10.500 21M18 21.500Q14 18.800 10 22.800" stroke="#fffdf7" stroke-width=".8"/>'
};
cutoutDetails.grab = '<path d="M11.500 27.500L31.700 27L29 34Q21 36.500 14.500 33.500Z" fill="#ff2f92"/><path d="M16 28V33.500M20 28V34.800M24 28V34.800M28 27.500V34" stroke-width=".9"/><path d="M17 23V17M22 23V16.500M27 23V18" stroke-width=".9"/>';
cutoutDetails.grabbing = '<path d="M11 27.500L30.200 27L28.500 33.500Q21 36 13.500 33Z" fill="#ff2f92"/><path d="M15.500 28V33.500M19.500 28V34.500M23.500 28V34.500M27.500 27.500V33.800" stroke-width=".9"/><path d="M15.500 23V14M21 23V13M27 23V15" stroke-width=".9"/>';
cutoutDetails['nesw-resize'] = cutoutDetails['nwse-resize'] = cutoutDetails['ew-resize'];
cutoutDetails['ns-resize'] = `<g transform="rotate(90 20 20)">${cutoutDetails['ew-resize']}</g>`;
// The dock points with the pearl glider seen from above, pulls with a pair of thorned claws and waits with an iris hatch.
const blades = turn => Array.from({ length: 6 }, (_, i) => `<path d="${turn}" transform="rotate(${i * 60} 20 20)"/>`).join('');
const dock = {
  default: penAt('<path d="M0 0C3.600 5.200 6.600 9.800 8 15C11 17 13 20.400 13.800 25.200C10.600 23.400 7.400 23.200 4.400 24.800C3.800 30 2 34.400 0 39.500C-2 34.400-3.800 30-4.400 24.800C-7.400 23.200-10.600 23.400-13.800 25.200C-13 20.400-11 17-8 15C-6.600 9.800-3.600 5.200 0 0Z"/>'),
  'ew-resize': '<path d="M1.500 20C7 17.800 10 14.600 12 10C12.800 14.600 14.200 16.800 17 16.800H23C25.800 16.800 27.200 14.600 28 10C30 14.600 33 17.800 38.500 20C33 22.200 30 25.400 28 30C27.200 25.400 25.800 23.200 23 23.200H17C14.200 23.200 12.800 25.400 12 30C10 25.400 7 22.200 1.500 20Z"/>',
  move: '<path d="M20 1.500C22 7.200 23.600 9.600 28 11.500C25 12.300 23.300 13.500 23.200 16.800C26.500 16.700 27.700 15 28.500 12C30.400 16.400 32.800 18 38.500 20C32.800 22 30.400 23.600 28.500 28C27.700 25 26.500 23.300 23.200 23.200C23.300 26.500 25 27.700 28 28.500C23.600 30.400 22 32.800 20 38.500C18 32.800 16.400 30.400 12 28.500C15 27.700 16.700 26.500 16.800 23.200C13.500 23.300 12.300 25 11.500 28C9.600 23.600 7.200 22 1.500 20C7.200 18 9.600 16.400 11.500 12C12.300 15 13.500 16.700 16.800 16.800C16.700 13.500 15 12.300 12 11.500C16.400 9.600 18 7.200 20 1.500Z"/>',
  wait: `${blades('M18 7.500Q20 1.500 23.500 2.500Q21.800 4.500 22 7.500Z')}<circle cx="20" cy="20" r="13"/>`
};
dock['ns-resize'] = `<g transform="rotate(90 20 20)">${dock['ew-resize']}</g>`;
dock['nesw-resize'] = dock['nwse-resize'] = dock['ew-resize'];
const gills = '<path d="M17.500 18.500V21.500M20 18.300V21.700M22.500 18.500V21.500" stroke="#f07a1c" stroke-width="1.500"/>';
const joints = '<path d="M17 9.500Q19 11 21 9.500M17 14Q19 15.500 21 14M22.500 17Q24 18.200 25.700 17M27.300 19.200Q29 20.200 30.700 19" stroke-width=".9"/><path d="M16.500 27.300L31.500 26.500M17.500 30.300L30.700 29.600" stroke="#f07a1c" stroke-width="1.700"/>';
const fist = '<path d="M15.500 20V15.500M21.300 20V14.500M27 20.500V16" stroke-width=".9"/><path d="M13.500 27.300L29.500 26.500M14.800 30.300L28.800 29.600" stroke="#f07a1c" stroke-width="1.700"/>';
const dockDetails = {
  default: penAt('<path d="M0 5.500C2 8 2.900 10.500 2.700 13C2.400 15.400 1.300 16.800 0 17.300C-1.300 16.800-2.400 15.400-2.700 13C-2.900 10.500-2 8 0 5.500Z" fill="#221a14" stroke-width=".8"/><path d="M-.9 9.200Q-1.600 11-1.400 12.800" stroke="#ffe9c8" stroke-width=".9"/><path d="M5 17.400L5.600 21M7.700 18.200L8.500 21.400M10 20L10.900 22.600M-5 17.400L-5.600 21M-7.700 18.200L-8.500 21.400M-10 20L-10.900 22.600" stroke="#f07a1c" stroke-width="1.500"/><path d="M0 21V32" stroke-width=".9"/>'),
  pointer: joints, grab: joints, grabbing: fist,
  text: '<path d="M18.300 12.500H21.700M18.300 15.500H21.700M18.300 24.500H21.700M18.300 27.500H21.700" stroke-width=".9"/><path d="M18.600 20H21.400" stroke="#f07a1c" stroke-width="2.200"/>',
  'not-allowed': '<path d="M11 11L29 29" stroke="#f0501c" stroke-width="3.200"/>',
  wait: `<circle cx="20" cy="20" r="9.600" fill="#221a14" stroke-width="1"/><circle cx="20" cy="20" r="4.200" fill="#ffb04a" stroke="none"/>${blades('M20 10.600Q24.800 12.400 23.900 17.600')}<circle cx="20" cy="20" r="1.700" fill="#fff3d6" stroke="none"/>`,
  move: '<circle cx="20" cy="20" r="2.700" fill="#f07a1c" stroke-width="1"/>',
  'ew-resize': gills
};
dockDetails['ns-resize'] = `<g transform="rotate(90 20 20)">${gills}</g>`;
dockDetails['nesw-resize'] = dockDetails['nwse-resize'] = gills;
const drawings = { electronic_dreams: [sketch, sketchDetails], crazy: [cutout, cutoutDetails], giger: [dock, dockDetails] };
const roles = ['default', 'pointer', 'text', 'grab', 'grabbing', 'move', 'ew-resize', 'ns-resize', 'nesw-resize', 'nwse-resize', 'not-allowed', 'wait'];
const outputs = new Map();

function artwork(id, role, suffix = '') {
  const p = palettes[id], g = 'material' + suffix;
  const defs = `<defs><linearGradient id="${g}" x1="0" y1="0" x2=".65" y2="1"><stop stop-color="${p.top}"/><stop offset=".43" stop-color="${p.top}"/><stop offset=".48" stop-color="${p.bottom}"/><stop offset="1" stop-color="${p.bottom}"/></linearGradient></defs>`;
  const fill = p.pixel ? p.top : `url(#${g})`;
  const [drawn, drawnDetails] = drawings[id] || [];
  let geometry;
  if (drawn && drawn[role]) geometry = drawn[role];
  else if (role === 'not-allowed') geometry = '<circle cx="20" cy="20" r="12"/><path d="M11 11L29 29" fill="none"/>';
  else if (role === 'wait' && id === 'voxel_world') geometry = shipWheel;
  else if (role === 'wait') geometry = '<path d="M20 5A15 15 0 1 1 5 20H11A9 9 0 1 0 20 11Z"/>';
  else geometry = `<path d="${role === 'default' ? arrows[id] : shapes[role]}"/>`;
  const rotate = role === 'nesw-resize' ? ' transform="rotate(-45 20 20)"' : role === 'nwse-resize' ? ' transform="rotate(45 20 20)"' : '';
  // A light outer contour and dark inner edge keep the silhouette readable on any wallpaper.
  const silhouette = `<g${rotate} stroke-linejoin="${p.pixel ? 'miter' : 'round'}" stroke-linecap="round"><g fill="${fill}" stroke="${p.edge}" stroke-width="4">${geometry}</g><g fill="${fill}" stroke="${p.ink}" stroke-width="1.7">${geometry}</g></g>`;
  if (drawn) return defs + silhouette + `<g${rotate} fill="none" stroke="${p.ink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${drawnDetails[role]}</g>`;
  let detail = '';
  if (role === 'default') {
    const details = {
      amiga: '<path d="M6 7V19H8V12L13 17H16Z"/>',
      cyberpunk: '<path d="M8 9L20 18H14L12 23Z" fill="none"/><path d="M7 20L9 26M19 11L25 16" fill="none"/>',
      black_gloss: '<path d="M7 8L19 18H13L9 22Z" fill="#ffffff" opacity=".55" stroke="none"/>',
      lollipop: '<path d="M8 10L18 20M8 17L14 23M16 25L20 30" fill="none" stroke-width="2.5"/>',
      organic: '<path d="M7 7Q15 13 20 21M12 12L19 11M15 16L14 21" fill="none"/>',
      windows_xp: '<path d="M7 8L18 16L13 17L11 23Z" fill="none"/><path d="M19 25H27M23 21V29" stroke-width="1.7"/>',
      green_slime: '<path d="M10 12Q13 8 17 12Q21 16 24 12M13 22Q17 26 22 22" fill="none" stroke-width="2"/><circle cx="25" cy="10" r="2" stroke="none"/>',
      // A brass line along the lit edge and a brass block on the shaft, like the corner stones of the windows.
      voxel_world: '<path d="M7.2 9.6L18.6 18.8H13.4L7.2 24Z" fill="none" stroke-width="1.4"/><path d="M16 27.4L18.2 26.4L19.2 28.7L17 29.7Z" stroke-width=".8"/>',
      dimension: '<path d="M7 9L18 18L11 21Z" fill="none"/><circle cx="12" cy="17" r="1.5" stroke="none"/>',
      // A small tilted orbit ring across the upper body, with an amber satellite on it.
      orbit: '<ellipse cx="10.4" cy="19" rx="5.3" ry="2.1" transform="rotate(-28 10.4 19)" fill="none" stroke-width="1.4"/><circle cx="13" cy="15.9" r="1.6" stroke="none"/>'
    };
    detail = `<g fill="${p.accent}" stroke="${p.accent}" stroke-width="1.5" stroke-linecap="round">${details[id]}</g>`;
  } else if (role === 'pointer' || role === 'grab' || role === 'grabbing') {
    detail = `<path d="M18 29H28" stroke="${p.accent}" stroke-width="3" stroke-linecap="round"/>`;
    if (id === 'organic') detail += `<path d="M20 24Q18 17 26 18Q27 25 20 24Z" fill="${p.accent}"/>`;
    if (id === 'lollipop') detail += `<path d="M20 18C16 13 12 21 22 25C32 17 24 13 20 18Z" fill="${p.accent}"/>`;
    if (id === 'cyberpunk') detail += `<path d="M21 18H27M21 22H29" stroke="${p.accent}" stroke-width="1.5"/>`;
  } else detail = `<circle cx="20" cy="20" r="2" fill="${p.accent}"/>`;
  return defs + silhouette + detail;
}

function soundArtwork(id) {
  const p = palettes[id];
  const emblems = {
    amiga: '<rect x="22" y="24" width="36" height="36" rx="1"/><path d="M28 18V24M38 18V24M48 18V24M28 60V66M38 60V66M48 60V66M16 30H22M16 42H22M16 54H22M58 30H64M58 42H64M58 54H64M29 46V35H35V46H41V35H48"/>',
    cyberpunk: '<path d="M40 13L68 42L40 71L12 42ZM28 34L40 22L52 34M27 52L40 63L53 52M24 42H34L40 32L46 53L52 42H70"/><circle cx="70" cy="42" r="3"/>',
    black_gloss: '<path d="M22 59Q29 51 29 36C29 18 51 18 51 36Q51 51 58 59Z"/><path d="M35 65Q40 72 45 65M35 29Q40 24 45 29"/><path d="M19 24Q12 42 19 53M61 24Q68 42 61 53" opacity=".35"/>',
    // The flying eye.
    crazy: '<path d="M22 47Q40 29 58 47Q40 65 22 47Z"/><circle cx="40" cy="47" r="7.500"/><circle cx="40" cy="47" r="2.500"/><path d="M20 41Q8 36 10 20Q16 30 25 33M10 20Q17 22 21 27M60 41Q72 36 70 20Q64 30 55 33M70 20Q63 22 59 27"/><path d="M32 32L30 27M40 30V24M48 32L50 27" opacity=".6"/>',
    lollipop: '<circle cx="37" cy="34" r="22"/><path d="M47 54L60 72M37 15C59 22 41 52 24 38C11 24 48 15 47 35C44 46 26 37 34 29C39 25 43 33 37 34"/>',
    organic: '<path d="M19 58C12 28 40 17 62 18C64 43 44 64 19 58ZM19 58L49 30M33 44L32 30M42 35L54 35M17 65L12 71"/><path d="M49 62Q59 57 66 48M54 70Q67 64 73 53" opacity=".4"/>',
    // The light bulb flower.
    electronic_dreams: '<path d="M34 41C27 36 25 31 25 26A15 15 0 0 1 55 26C55 31 53 36 46 41V46H34ZM36 50H44M40 41V31M35 27L40 31L45 27"/><path d="M40 54V73M40 70Q29 70 24 60Q36 59 40 70M40 66Q50 65 55 55Q43 55 40 66"/><path d="M17 26H12M63 26H68M21 11L17 7M59 11L63 7" opacity=".5"/>',
    windows_xp: '<rect x="23" y="24" width="34" height="34" rx="4"/><path d="M40 24V58M23 41H57M40 18L47 25M40 18L33 25"/>',
    green_slime: '<path d="M40 14C34 25 23 36 23 47A17 17 0 0 0 57 47C57 36 46 25 40 14Z"/><path d="M33 49Q38 56 47 49M34 39Q38 35 42 39"/>',
    // An anchor on two waves.
    voxel_world: '<circle cx="40" cy="19" r="5"/><path d="M40 24V61M30 31H50M20 46Q22 61 40 61Q58 61 60 46M15 51L20 45L26 50M54 50L60 45L65 51"/><path d="M14 71Q20 66 27 71T40 71T53 71T66 71" opacity=".5"/>',
    // Ringed planet: the back of the ring, the planet (filled with the cover colour to hide it), the front of the ring and a moon.
    orbit: `<g transform="rotate(-22 40 42)"><path d="M9 42A31 9 0 0 1 71 42"/><circle cx="40" cy="42" r="15" fill="${p.bg}"/><path d="M26 36Q40 41 54 36" opacity=".55"/><path d="M9 42A31 9 0 0 0 71 42"/></g><circle cx="66" cy="21" r="3.4"/>`
  };
  const waveform = Array.from({length:29},(_,i)=>{
    const height = 4 + 31 * Math.pow(Math.sin((i+1)*0.61),2) * Math.sin(Math.PI*(i+1)/30);
    return `<path d="M${105+i*5.7} ${44-height}V${44+height}" opacity="${(0.4+0.6*Math.sin(Math.PI*(i+1)/30)).toFixed(2)}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="88" viewBox="0 0 288 88"><rect width="288" height="88" rx="12" fill="${p.bg}"/><g stroke="${p.top}" stroke-width="1" opacity=".12"><path d="M94 12V76M104 44H276M104 24H276M104 64H276"/></g><g fill="none" stroke="${p.accent}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${emblems[id]}</g><g stroke="${p.pixel ? p.top : p.bottom}" stroke-width="3" stroke-linecap="${p.pixel?'square':'round'}">${waveform}</g></svg>\n`;
}

for (const id of Object.keys(palettes)) {
  if (id !== 'dimension' && id !== 'giger') outputs.set(`ui/img/themes/sounds/${id}.svg`, soundArtwork(id));
  for (const role of roles) {
    outputs.set(`ui/img/cursors/${id}/${role}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 40 40">${artwork(id, role)}</svg>\n`);
  }
  const tiles = ['default', 'pointer', 'text', 'grab', 'ew-resize', 'wait'];
  outputs.set(`ui/img/cursors/${id}/preview.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="88" viewBox="0 0 288 88"><rect width="288" height="88" rx="12" fill="${palettes[id].bg}"/>${tiles.map((role, i) => `<g transform="translate(${12 + i * 46} 24)">${artwork(id, role, String(i))}</g>`).join('')}</svg>\n`);
}
let drift = false;
for (const [relative, contents] of outputs) {
  const file = path.join(root, relative);
  if (check) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== contents) { console.error('Stale cursor artwork:', relative); drift = true; }
  } else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, contents); }
}
if (drift) process.exitCode = 1;
else console.log(`${check ? 'Verified' : 'Generated'} ${outputs.size} original desktop theme assets.`);
