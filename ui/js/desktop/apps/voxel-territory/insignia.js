import { random } from './maps.js';

// Straight-sided stencil with bridges across the enclosed counters.
const letters = {
    V: 'M0 0H10L14 32L18 0H28L20 46H8Z',
    O: 'M13 0H6L1 5V41L6 46H13V37H11V9H13ZM15 0H22L27 5V41L22 46H15V37H17V9H15Z',
    X: 'M0 0H11L14 14L18 0H28L20 22L28 46H17L14 31L10 46H0L8 22Z',
    E: 'M1 0H26V9H11V18H23V27H11V37H26V46H1Z',
    L: 'M1 0H11V37H26V46H1Z',
    T: 'M0 0H28V9H19V46H9V9H0Z',
    R: 'M1 0H11V46H1ZM13 0H22L27 5V21L22 26L28 46H17L13 28V19H17V9H13Z',
    I: 'M2 0H26V8H19V38H26V46H2V38H9V8H2Z',
    Y: 'M0 0H10L14 16L18 0H28L19 28V46H9V28Z',
};

// Paint once, not once per selection. Keep the same worn ink at every DPI.
export function masthead() {
    const title = document.createElement('canvas');
    const name = 'VOXEL TERRITORY';
    title.className = 'vt-masthead';
    title.setAttribute('role', 'img');
    title.setAttribute('aria-label', name);
    title.width = 1374;
    title.height = 144;
    const c = title.getContext('2d');
    c.scale(3, 3);
    c.translate(0, 1);
    c.fillStyle = '#f6edce';
    for (const letter of name) {
        if (letter !== ' ') c.fill(new Path2D(letters[letter]));
        c.translate(letter === ' ' ? 14 : 32, 0);
    }
    const rng = random(1944);
    c.resetTransform();
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 14500; i++) {
        const x = rng() * title.width, y = rng() * title.height;
        const size = rng() ** 10;
        c.globalAlpha = 0.2 + 0.8 * rng();
        c.fillRect(x, y, 0.7 + size * 4, 0.7 + size * 2);
        if (size > 0.85) c.fillRect(x - 3, y + 3, size * 2, size * 2);
    }
    return title;
}

const shapes = {
    run: 'M15 1a2.6 2.6 0 1 1 0 5.2A2.6 2.6 0 1 1 15 1ZM3 10L8 5L13 7L16 11L21 10V13L15 14L12 11L11 14L15 16L18 23H14L12 18L7 16L4 21H0L6 13L9 8L8 8L5 12Z',
    signal: 'M4 3L6 5Q0 12 6 19L4 21Q-4 12 4 3ZM20 3L18 5Q24 12 18 19L20 21Q28 12 20 3ZM8 7L10 9Q7 12 10 15L8 17Q3 12 8 7ZM16 7L14 9Q17 12 14 15L16 17Q21 12 16 7ZM11 11H13L15 23H9Z',
    focus: 'M12 2A10 10 0 1 1 12 22A10 10 0 1 1 12 2ZM12 5A7 7 0 1 0 12 19A7 7 0 1 0 12 5ZM11 6H13V10H11ZM11 14H13V18H11ZM6 11H10V13H6ZM14 11H18V13H14Z',
    wings: 'M64 1L68 11H79L70 18L73 29L64 22L55 29L58 18L49 11H60Z M0 6H58L57 9H44L46 11H5Z M9 13H49L54 17H15Z M20 20H54L53 24H29Z M128 6H70L71 9H84L82 11H123Z M119 13H79L74 17H113Z M108 20H74L75 24H99Z',
    soldier: 'M2 6L12 1L22 6V10L12 5L2 10ZM2 12L12 7L22 12V16L12 11L2 16ZM2 18L12 13L22 18V22L12 17L2 22Z',
    medic: 'M8 2H16V8H22V16H16V22H8V16H2V8H8Z',
    engineer: 'M22 6L17 10L14 7L18 2A7 7 0 0 0 9 10L2 17A3.5 3.5 0 0 0 7 22L14 15A7 7 0 0 0 22 6ZM4 19A1.4 1.4 0 1 1 6.8 19A1.4 1.4 0 1 1 4 19',
    field: 'M2 4H22V8H2ZM3 10H21V21H3ZM7 10V16H9V10ZM15 10V16H17V10Z',
    scout: 'M5 3H10V7H5ZM14 3H19V7H14ZM4 8H10V10H14V8H20L23 16A5.5 5.5 0 0 1 12.5 18V14H11.5V18A5.5 5.5 0 0 1 1 16ZM3.5 17A3 3 0 1 0 9.5 17A3 3 0 1 0 3.5 17M14.5 17A3 3 0 1 0 20.5 17A3 3 0 1 0 14.5 17',
    star: 'M12 1L15 9H24L17 14L19 23L12 18L5 23L7 14L0 9H9Z',
    gear: 'M10 1H14L15 4L17 5L20 4L22 7L20 10L21 12L23 13L22 17L19 17L17 19V22L13 23L11 21L9 20L6 22L3 19L4 16L3 14L0 13V9L4 8L5 6V3L8 3ZM7 12A5 5 0 1 0 17 12A5 5 0 1 0 7 12',
};

export function insignia(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('viewBox', name === 'wings' ? '0 0 128 30' : '0 0 24 24');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', shapes[name]);
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('fill', 'currentColor');
    icon.append(path);
    return icon;
}
