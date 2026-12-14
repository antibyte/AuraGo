import { CanvasTexture } from 'three';
import { random } from './maps.js';

// One atlas for both sides of the rose and the two lancet designs.
// Paint the leading at full resolution so it still reads from the opposite aisle.
export function stainedGlass() {
    const canvas = document.createElement('canvas');
    const size = 512;
    canvas.width = size * 3;
    canvas.height = size;
    const c = canvas.getContext('2d');
    const lead = '#161b2d',
        gold = '#ffcb63',
        ice = '#9ce3ff',
        red = '#d53343';
    const blues = ['#143587', '#2678b2', '#28b6be', '#2743a1', '#6051aa'];
    const rnd = random(723);
    const blue = () => blues[Math.floor(rnd() * blues.length)];
    const tau = Math.PI * 2;
    function pane(color, line = 5) {
        c.fillStyle = color;
        c.fill();
        c.lineWidth = line;
        c.strokeStyle = lead;
        c.stroke();
    }
    function circle(x, y, r, color, line) {
        c.beginPath();
        c.arc(x, y, r, 0, tau);
        pane(color, line);
    }
    function petals(n, inner, outer, radius, wide) {
        for (let i = 0; i < n; i++) {
            c.save();
            c.rotate((i * tau) / n);
            c.beginPath();
            c.moveTo(0, -inner);
            c.bezierCurveTo(-wide, -radius, -wide * 0.46, -outer, 0, -outer);
            c.bezierCurveTo(wide * 0.46, -outer, wide, -radius, 0, -inner);
            pane(i % 2 ? ice : gold);
            circle(0, -radius, wide * 0.32, i % 2 ? blue() : red, 3);
            c.restore();
        }
    }
    function rose() {
        c.translate(256, 256);
        circle(0, 0, 250, '#b08551', 9);
        circle(0, 0, 235, gold);
        for (let i = 0; i < 36; i++) {
            c.rotate(tau / 36);
            c.beginPath();
            c.moveTo(0, 0);
            c.arc(0, 0, 226, 0, tau / 36);
            pane(blue(), 3);
            circle(209, 0, 12, i % 3 ? gold : red);
        }
        circle(0, 0, 188, '#242f73', 9);
        petals(12, 47, 183, 131, 56);
        circle(0, 0, 84, red, 6);
        petals(8, 22, 79, 56, 27);
        circle(0, 0, 26, gold);
        circle(0, 0, 13, ice, 3);
    }
    function lancet(index) {
        c.translate(256 + size * index, 0);
        c.scale(2, 1);
        c.beginPath();
        c.moveTo(-121, 504);
        c.lineTo(-121, 142);
        c.quadraticCurveTo(-121, 60, 0, 7);
        c.quadraticCurveTo(121, 60, 121, 142);
        c.lineTo(121, 504);
        c.closePath();
        pane(gold, 9);
        c.clip();
        for (let j = 0; j < 17; j++)
            for (let i = -2; i <= 2; i++) {
                const x = i * 48 + (j % 2 ? 24 : 0),
                    y = j * 32;
                c.beginPath();
                c.moveTo(x, y - 32);
                c.lineTo(x + 24, y);
                c.lineTo(x, y + 32);
                c.lineTo(x - 24, y);
                c.closePath();
                pane(blue(), 2.8);
            }
        for (const k of [-1, 1]) {
            c.fillStyle = lead;
            c.fillRect(k * 95 - 10, 124, 20, 382);
            for (let i = 0; i < 12; i++) circle(k * 95, 137 + i * 31, 8, i % 2 ? red : gold, 2);
        }
        for (const y of [114, 267, 420]) {
            c.save();
            c.translate(0, y);
            circle(0, 0, 78, y === 267 ? red : '#2450a6');
            circle(0, 0, 66, index === 1 ? '#152b63' : '#80233d', 3);
            petals(index === 1 ? 6 : 8, 14, 63, 40, 23);
            circle(0, 0, 15, gold, 3);
            c.restore();
        }
    }
    for (let i = 0; i < 3; i++) {
        c.save();
        if (i) lancet(i);
        else rose();
        c.restore();
    }
    return new CanvasTexture(canvas);
}
