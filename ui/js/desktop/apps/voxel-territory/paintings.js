import * as T from 'three';
import { random } from './maps.js';

// Six original gouache studies in one atlas. Paint at a fixed resolution so
// the brush marks keep their scale across tier changes and offline previews.
let atlas;
export function paintings() {
    if (!atlas) {
        atlas = document.createElement('canvas');
        atlas.width = 3 * 384;
        atlas.height = 2 * 244;
        const g = atlas.getContext('2d');
        for (let i = 0; i < 6; i++) {
            g.save();
            g.translate((i % 3) * 384, Math.floor(i / 3) * 244);
            g.beginPath();
            g.rect(0, 0, 384, 244);
            g.clip();
            landscapeStudy(g, i);
            g.restore();
        }
        // Break the contours into bristle-width dabs and leave a linen grain.
        const image = g.getImageData(0, 0, atlas.width, atlas.height);
        const dst = image.data,
            src = dst.slice(),
            rand = random(4157);
        for (let y = 0; y < atlas.height; y++) {
            for (let x = 0; x < atlas.width; x++) {
                const p = (x + y * atlas.width) * 4;
                const d = Math.floor(rand() * 5) - 2 + (Math.floor(rand() * 3) - 1) * atlas.width;
                const shade = 23 * (rand() - 0.5) + 4 * ((x % 2) + (y % 2) - 1);
                for (let c = 0; c < 3; c++)
                    dst[p + c] = 0.6 * src[p + c] + 0.4 * (src[p + d * 4 + c] ?? src[p + c]) + shade;
            }
        }
        g.putImageData(image, 0, 0);
    }
    return new T.CanvasTexture(atlas);
}

function landscapeStudy(g, id) {
    const rnd = random(73 + id * 731);
    const [sky, sun, far, near, water, foreground] = [
        ['#446882', '#ffdc9b', '#a79586', '#496161', '#437379', '#263c40'],
        ['#749db6', '#ffefd0', '#9296a2', '#4e606e', '#488789', '#2d4b44'],
        ['#64949d', '#ffdda0', '#89958c', '#786f4b', '#d2ab5a', '#344031'],
        ['#906680', '#ffab53', '#ba6b55', '#633f42', '#925858', '#382e41'],
        ['#608797', '#ffd190', '#b49071', '#6b7050', '#a89f4e', '#3b4531'],
        ['#467093', '#ffe4ba', '#8496a7', '#435d73', '#cad8d3', '#283a46'],
    ][id];
    function patch(color, ...points) {
        g.beginPath();
        g.moveTo(points[0], points[1]);
        for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
        g.fillStyle = color;
        g.fill();
    }
    function wash(y, h, top, bottom) {
        const c = g.createLinearGradient(0, y, 0, y + h);
        c.addColorStop(0, top);
        c.addColorStop(1, bottom);
        g.fillStyle = c;
        g.fillRect(0, y, 384, h);
    }
    const sunset = id === 3,
        snow = id === 5 || id === 1;
    const cx = sunset ? 148 : 272;
    wash(0, 155, sky, sun);
    for (let i = 0; i < 53; i++) {
        const x = rnd() * 400,
            y = 8 + rnd() * 94;
        g.fillStyle = i % 2 ? '#fff1cb34' : '#f8dbbd40';
        g.fillRect(x - 47, y, 15 + rnd() * 98, 1 + rnd() * 6);
    }
    g.fillStyle = '#fff1bb';
    g.beginPath();
    g.arc(cx, sunset ? 99 : 63, sunset ? 28 : 17, 0, Math.PI * 2);
    g.fill();
    for (let j = 0; j < 11; j++) {
        const x = rnd() * 400,
            y = 110 - rnd() * (snow ? 87 : 38);
        patch(far, x - 97, 161, x, y, x + 117, 161);
        if (snow)
            patch(
                '#f2e7d6',
                x - 34,
                y + (161 - y) * 0.35,
                x,
                y,
                x + 44,
                y + (161 - y) * 0.38,
                x + 7,
                y + 14,
                x - 5,
                y + 28,
            );
    }
    patch(near, -4, 94, 90, 112, 219, 149, 384, 86, 384, 180, -4, 180);
    wash(150, 94, water, id === 5 ? '#f5ebe1' : near);
    for (let k = 0; k < 235; k++) {
        const x = 384 * rnd(),
            y = rnd() * 97;
        g.fillStyle = Math.abs(x - cx) < 14 + 0.36 * y ? sun : k % 2 ? '#f6d79d5e' : '#2c536648';
        g.fillRect(x, 150 + y, 4 + 19 * rnd(), 1 + rnd() * 3);
    }
    if (!id || sunset) {
        for (const [x, y, r] of [
            [221, 175, 0.7],
            [sunset ? 281 : 142, 194, 1.08],
        ]) {
            g.save();
            g.translate(x, y);
            g.scale(r, r);
            patch(foreground, -30, -5, 37, -8, 24, 4, -18, 5);
            patch('#fff0c8', -24, -10, -1, -70, -1, -11);
            patch('#bb5836', 3, -64, 26, -15, 3, -12);
            g.fillStyle = foreground;
            g.fillRect(0, -72, 2, 68);
            g.restore();
        }
        if (!id) {
            patch('#f9eed1', 42, 154, 52, 48, 69, 48, 78, 154);
            patch('#a74232', 37, 51, 61, 29, 82, 51);
            g.fillStyle = '#7e3925';
            g.fillRect(46, 89, 29, 22);
            g.fillStyle = foreground;
            g.fillRect(54, 53, 14, 14);
            patch(near, -3, 118, 125, 162, -3, 177);
        }
    } else {
        if (id === 2) {
            // A cream windmill on a ridge of wheat.
            patch('#eac486', 139, 158, 158, 79, 195, 79, 215, 159);
            patch('#883f2b', 149, 83, 176, 55, 204, 83);
            g.fillStyle = foreground;
            g.fillRect(174, 124, 14, 29);
            g.save();
            g.translate(176, 89);
            g.rotate(0.52);
            for (let k = 0; k < 4; k++) {
                g.fillStyle = '#fff1be';
                g.fillRect(2, 14, 13, 61);
                g.fillStyle = '#663224';
                g.fillRect(-2, 0, 5, 76);
                g.rotate(Math.PI / 2);
            }
            g.restore();
        } else if (id === 4) {
            patch(near, 19, 161, 133, 87, 206, 80, 298, 173);
            g.fillStyle = '#885841';
            g.fillRect(118, 49, 98, 53);
            for (const [x, y] of [
                [99, 56],
                [155, 30],
                [206, 47],
            ]) {
                g.fillStyle = '#ffcf88';
                g.fillRect(x, y, 28, 62);
                patch('#76382e', x - 5, y + 3, x + 14, y - 25, x + 34, y + 3);
                g.fillStyle = foreground;
                g.fillRect(x + 10, y + 15, 7, 16);
            }
            patch(near, 60, 147, 106, 98, 231, 82, 291, 166);
        } else {
            const count = id === 1 ? 8 : 3;
            for (let j = 0; j < count; j++) {
                const x = 102 + j * 20,
                    y = 114 + rnd() * 22;
                g.fillStyle = id === 5 ? '#89412e' : j % 3 ? '#f9da99' : '#c6905c';
                g.fillRect(x, y, 26, 36);
                patch(id === 5 ? '#fff1e0' : '#9c4127', x - 2, y, x + 12, y - 16, x + 29, y);
                g.fillStyle = id === 5 ? '#ffc968' : foreground;
                g.fillRect(x + 6, y + 9, 6, 10);
            }
            if (id === 1) {
                g.fillStyle = '#ffe1a3';
                g.fillRect(188, 94, 22, 50);
                patch('#62342c', 185, 94, 199, 61, 214, 94);
                g.fillStyle = foreground;
                g.fillRect(196, 102, 6, 12);
            }
        }
        patch(water, 92, 159, 144, 141, 271, 149, 322, 184, 129, 188);
        if (id !== 1) patch('#f2d89e', 172, 245, 227, 184, 212, 154, 239, 183, 270, 245);
    }
    patch(foreground, 0, 185, 186, 244, 0, 244);
    patch(foreground, 218, 244, 384, 163, 384, 244);
    for (let j = 0; j < (id === 0 ? 3 : 7); j++) {
        const x = j % 2 && id ? 12 + 87 * rnd() : 295 + rnd() * 84;
        const h = 47 + rnd() * 112;
        for (let k = 0; k < 8; k++) {
            const y = 215 - h + k * h * 0.109,
                w = 3 + k * (snow ? 3 : 1.5);
            patch(foreground, x - w, y + 31, x, y - 4, x + w, y + 28);
            patch(id === 5 ? '#e5e9db' : '#798044', x - w, y + 30, x, y, x - 3, y + 21);
        }
    }
}
