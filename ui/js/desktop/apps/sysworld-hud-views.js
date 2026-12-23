// The rendered pictures behind the plan map and the arrival screen: the camera they were taken with (read by
// scripts/render-system-world-views.mjs) and the projection from the plan onto the map picture.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const map = {
        width: 2000, height: 1600, fov: 26, elevation: 56, distance: 1200, target: [0, 0, -20],
        sea: '#1f527f',
    };
    const arrival = { width: 2880, height: 1080 };

    // Short copy of sysworld-land.js (an ES module the classic HUD cannot import): bend and terrace height.
    // scripts/test-system-world-views.mjs compares both on a grid.
    const R = 95, A2 = [.030, .125], A3 = [.018, -.012], XS = [-67, -18, 18, 67];
    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const ramp = (a, b, x) => {
        const t = Math.min(1, Math.max(0, (x - a) / (b - a))), e = .14, k = 1 / (1 - e);
        return t < e ? k * t * t / (2 * e) : t > 1 - e ? 1 - k * (1 - t) * (1 - t) / (2 * e) : k * (t - e / 2);
    };
    function landHeight(x, z) {
        const terrace = 17 - 7.5 * smooth(-25.6, -22.6, z) - 7 * smooth(20, 23, z);
        const d = Math.min(...XS.map(line => Math.abs(x - line)));
        const w = Math.max(1 - smooth(6.2, 7.6, d), smooth(59, 60.4, Math.abs(x)));
        return w === 0 ? terrace : terrace + (17 - 7.5 * ramp(-25, 6, z) - 7 * ramp(20, 52, z) - terrace) * w;
    }
    function toWorld(x, z) {
        const a = x / R, b = z / R, a2 = a * a - b * b, b2 = 2 * a * b, a3 = a2 * a - b2 * b, b3 = a2 * b + b2 * a;
        const dx = 1 + 2 * (A2[0] * a - A2[1] * b) + 3 * (A3[0] * a2 - A3[1] * b2);
        const dz = 2 * (A2[0] * b + A2[1] * a) + 3 * (A3[0] * b2 + A3[1] * a2);
        return {
            x: R * (a + A2[0] * a2 - A2[1] * b2 + A3[0] * a3 - A3[1] * b3),
            z: R * (b + A2[0] * b2 + A2[1] * a2 + A3[0] * b3 + A3[1] * a3),
            scale: Math.hypot(dx, dz),
        };
    }

    // The map camera looks north and down, so its right axis is world x.
    const tilt = map.elevation * Math.PI / 180, sin = Math.sin(tilt), cos = Math.cos(tilt);
    map.position = [map.target[0], map.target[1] + map.distance * sin, map.target[2] + map.distance * cos];
    const focal = map.height / 2 / Math.tan(map.fov * Math.PI / 360);
    function projectWorld(x, y, z) {
        const dx = x - map.position[0], dy = y - map.position[1], dz = z - map.position[2];
        const depth = -dy * sin - dz * cos;
        return [map.width / 2 + focal * dx / depth, map.height / 2 - focal * (dy * cos - dz * sin) / depth];
    }
    // Plan point, `up` plan metres above its ground -> map picture pixel.
    function project(x, z, up = 0, ground = landHeight(x, z)) {
        const at = toWorld(x, z);
        return projectWorld(at.x, ground + up * at.scale, at.z);
    }
    // Roof heights of the landmarks in plan metres (sysworld-island-city-layout.js): the district buttons sit there.
    const roofs = { agent: 103, infra: 25, integrations: 45, missions: 28, memory: 22, graph: 33, operations: 29 };

    // Two frames of the same picture: the island, and the city with room for its seven buttons.
    function frames(districts, city) {
        const points = [];
        for (const x of [city[0], 0, city[2]]) for (const z of [city[1], city[3]]) points.push(project(x, z));
        for (const [id, , , x, z] of districts) points.push(project(x, z, roofs[id]));
        const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
        const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys), w = r - l, h = b - t;
        return {
            close: [l - w * .03, t - h * .13, w * 1.06, h * 1.16],
            // The island's middle; its mountain and harbour arm run on beyond the frame under the header and dock.
            wide: [map.width * .24, map.height * .14, map.width * .53, map.height * .625],
        };
    }
    const url = name => {
        const path = '/3d/system-world/island/views/' + name + '.webp';
        return window.AuraLazyAssets?.versionedURL?.(path) || path;
    };
    NS.views = { url, map, arrival, roofs, landHeight, toWorld, projectWorld, project, frames };
})();
