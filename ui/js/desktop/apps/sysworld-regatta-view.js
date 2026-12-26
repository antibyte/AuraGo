// Regatta 88, the picture: water painted pixel by pixel and everything standing on it.
(function () {
    'use strict';

    var P = window.SysWorldRegattaParts;

    var W = P.W, H = P.H, FOCAL = P.FOCAL, CAM_BACK = P.CAM_BACK, CAM_UP = P.CAM_UP, HORIZON = P.HORIZON, SKY_W = P.SKY_W, SKY_H = P.SKY_H;
    var BOAT_W = P.BOAT_W, TAU = P.TAU, clamp = P.clamp, lerp = P.lerp, smooth = P.smooth, makeCanvas = P.makeCanvas, hex = P.hex;
    var css = P.css, noiseSeed = P.noiseSeed, THEMES = P.THEMES, textWidth = P.textWidth, drawText = P.drawText;
    var spriteLevels = P.spriteLevels, fogLevels = P.fogLevels;

    // ---------------------------------------------------------------- water

    var TEX = 256;
    var waveMips = null;
    var classOf = null;

    // periodic value noise, stretched sideways so the crests lie as dashes across the fairway
    function buildWaves() {
        if (waveMips) return;
        var rng = noiseSeed(1988);
        var sum = new Float32Array(TEX * TEX);
        var layer = function (cx, cy, amp) {
            var nx = TEX / cx, ny = TEX / cy;
            var grid = new Float32Array(nx * ny);
            var i, x, y;
            for (i = 0; i < grid.length; i++) grid[i] = rng();
            for (y = 0; y < TEX; y++) {
                var gy = y / cy, y0 = gy | 0, fy = smooth(gy - y0), y1 = (y0 + 1) % ny;
                for (x = 0; x < TEX; x++) {
                    var gx = x / cx, x0 = gx | 0, fx = smooth(gx - x0), x1 = (x0 + 1) % nx;
                    var a = lerp(grid[y0 * nx + x0], grid[y0 * nx + x1], fx);
                    var b = lerp(grid[y1 * nx + x0], grid[y1 * nx + x1], fx);
                    sum[y * TEX + x] += lerp(a, b, fy) * amp;
                }
            }
        };
        layer(32, 8, 0.42);
        layer(16, 4, 0.34);
        layer(8, 4, 0.16);
        layer(4, 2, 0.08);
        // ranked, so a threshold is directly a share of the surface
        var order = new Uint32Array(TEX * TEX);
        for (var i = 0; i < order.length; i++) order[i] = i;
        var sorted = Array.prototype.slice.call(order).sort(function (a, b) { return sum[a] - sum[b]; });
        var base = new Uint8Array(TEX * TEX);
        for (i = 0; i < sorted.length; i++) base[sorted[i]] = (i * 256 / sorted.length) | 0;
        waveMips = [base];
        var size = TEX;
        for (var level = 1; level <= 6; level++) {
            var from = waveMips[level - 1], half = size >> 1;
            var to = new Uint8Array(half * half);
            for (var y = 0; y < half; y++) {
                for (var x = 0; x < half; x++) {
                    to[y * half + x] = (from[2 * y * size + 2 * x] + from[2 * y * size + 2 * x + 1] + from[(2 * y + 1) * size + 2 * x] + from[(2 * y + 1) * size + 2 * x + 1]) >> 2;
                }
            }
            waveMips.push(to);
            size = half;
        }
        classOf = new Uint8Array(256);
        for (i = 0; i < 256; i++) classOf[i] = i < 26 ? 0 : i < 82 ? 1 : i < 176 ? 2 : i < 240 ? 3 : 4;
    }

    function pack(r, g, b) { return (255 << 24) | (clamp(b, 0, 255) << 16) | (clamp(g, 0, 255) << 8) | clamp(r, 0, 255); }

    // ---------------------------------------------------------------- view

    function createView(options) {
        buildWaves();
        var q = options.q || 1;                 // resolution of the water relative to the logical picture
        var depth = options.depth || 220;       // segments drawn
        var bw = Math.round(W * q), bh = Math.round(H * q);
        var water = makeCanvas(bw, bh);
        var wg = water.getContext('2d', { willReadFrequently: true });   // kept in memory: the upload happens once, in drawImage
        var image = wg.createImageData(bw, bh);
        var pixels = new Uint32Array(image.data.buffer);
        var segDz = new Float32Array(depth + 2), segC = new Float32Array(depth + 2), segH = new Float32Array(depth + 2);
        var segX = new Float32Array(depth + 2), segY = new Float32Array(depth + 2), clipY = new Float32Array(depth + 2);
        var rowSea = new Uint32Array(5), rowLane = new Uint32Array(5);
        var palette = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
        var haze = [0, 0, 0], foam = [0, 0, 0], glint = [0, 0, 0];
        var skyTone = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        var theme = { a: 0, b: 0, t: 0 };
        var cam = { x: 0, h: 0, horizon: HORIZON, ready: false, roll: 0, z: 0 };
        var boats = [];                         // per frame: what is on the water, for wakes and sorting
        var order = [];                         // the rivals, farthest first
        for (var i = 0; i < 9; i++) boats.push({ z: 0, x: 0, y: 0, v: 0, lean: 0, sprite: '', player: false, on: false, seg: -1, air: false, id: 0 });
        var stars = [];
        var srng = noiseSeed(77);
        for (i = 0; i < 90; i++) stars.push([srng() * W, srng() * 150, srng() < 0.12 ? 2 : 1, srng() * TAU]);
        var headings = null, headingsFor = null;
        var particles = [];
        for (i = 0; i < 260; i++) particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, colour: '#fff' });
        var nextParticle = 0;
        var prng = noiseSeed(4242);
        var skyGradient = null, skyKey = '';

        function headingAt(course, z) {
            if (headingsFor !== course) {
                headingsFor = course;
                headings = new Float32Array(course.count + 1);
                for (var i = 0; i < course.count; i++) headings[i + 1] = headings[i] + course.curve[i] * course.seg;
            }
            var f = clamp(z / course.seg, 0, course.count - 1);
            var n = f | 0;
            return lerp(headings[n], headings[n + 1], f - n);
        }

        function mixTheme(course, z) {
            var leg = 0;
            while (leg < 4 && z >= course.legStart[leg + 1] - 190) leg++;
            var a = leg, b = leg, t = 0;
            if (leg > 0 && z < course.legStart[leg] + 150) { a = leg - 1; t = smooth((z - (course.legStart[leg] - 190)) / 340); }
            theme.a = a; theme.b = b; theme.t = t;
            var A = THEMES[a], B = THEMES[b];
            var mix = function (out, x, y) { out[0] = lerp(x[0], y[0], t); out[1] = lerp(x[1], y[1], t); out[2] = lerp(x[2], y[2], t); };
            for (var i = 0; i < 5; i++) mix(palette[i], A.waterRGB[i], B.waterRGB[i]);
            mix(haze, A.hazeRGB, B.hazeRGB);
            mix(foam, A.foamRGB, B.foamRGB);
            mix(glint, A.glintRGB, B.glintRGB);
            for (i = 0; i < 3; i++) mix(skyTone[i], A.skyRGB[i], B.skyRGB[i]);
        }

        function emit(x, y, vx, vy, life, size, colour) {
            var p = particles[nextParticle];
            nextParticle = (nextParticle + 1) % particles.length;
            p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size; p.colour = colour;
        }

        function burst(x, y, count, power) {
            for (var i = 0; i < count; i++) {
                var side = prng() - 0.5;
                emit(x + side * 90, y - prng() * 8, side * power * 2.2, -power * (0.3 + prng() * 0.9), 0.35 + prng() * 0.5, 2 + ((prng() * 4) | 0), prng() < 0.7 ? '#ffffff' : css(palette[4]));
            }
        }

        function drawParticles(g, dt) {
            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                if (p.life <= 0) continue;
                p.life -= dt;
                p.vy += 420 * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                var a = p.life / p.max;
                g.globalAlpha = clamp(a * 1.6, 0, 1);
                g.fillStyle = p.colour;
                var s = a > 0.45 ? p.size : Math.max(1, p.size - 1);
                g.fillRect(p.x & ~0, p.y & ~0, s, s);
            }
            g.globalAlpha = 1;
        }

        // one painted row of sea between two projected segment edges
        function paintRow(py, dz, centre, camX, slope, time, wz, sunX, night, crestLine) {
            var ppm = FOCAL / dz * q;           // buffer pixels per metre
            var fog = clamp((dz - 30) / 640, 0, 1);
            fog = 1 - (1 - fog) * (1 - fog);
            var near = clamp(1 - (dz - 8) / 40, 0, 1);
            var shade = clamp(1 - slope * 2.4, 0.72, 1.3) * (1 - near * 0.1);
            var band = ((wz / 13) | 0) & 1;
            var calm = 1 - near * 0.45;         // close water keeps its colours together
            var far = clamp((dz - 200) / 420, 0, 1);
            var i, c;
            for (i = 0; i < 5; i++) {
                c = palette[i];
                // waves lose their contrast with distance, which also keeps them from flickering
                var base = palette[2];
                var flat = i === 4 ? Math.max(far, near * 0.3) : Math.max(far, 1 - calm);
                var r = lerp(c[0], base[0], flat) * shade, gr = lerp(c[1], base[1], flat) * shade, b = lerp(c[2], base[2], flat) * shade;
                var sea = 0.9 + (band ? 0.015 : -0.015);
                var lane = 1.07 + (band ? 0.06 : -0.03);
                rowSea[i] = pack(lerp(r * sea, haze[0], fog), lerp(gr * sea, haze[1], fog), lerp(b * sea, haze[2], fog));
                rowLane[i] = pack(lerp(r * lane, haze[0], fog), lerp(gr * lane, haze[1], fog), lerp(b * lane, haze[2], fog));
            }
            var foamColour = pack(lerp(foam[0], haze[0], fog * 0.8), lerp(foam[1], haze[1], fog * 0.8), lerp(foam[2], haze[2], fog * 0.8));

            // texture coordinates: 9 texels per metre across, 3 along, coarser mips far out
            var footprint = Math.max(20 / ppm, dz * dz / (FOCAL * CAM_UP * q) * 2.2);
            var level = footprint <= 1.5 ? 0 : Math.min(6, Math.round(Math.log2(footprint)));
            var tex = waveMips[level], size = TEX >> level, mask = size - 1;
            var left = camX - centre - (bw / 2) / ppm;            // metres from the lane centre at pixel 0
            var du = 20 / ppm / (1 << level);
            var u = left * 20 / (1 << level) + 4096;
            var v = (((wz * 6.4 + time * 8) / (1 << level)) | 0) & mask;
            var row = v * size;
            // the long swell underneath, four times larger
            var level2 = Math.max(0, level - 2);
            var tex2 = waveMips[level2], size2 = TEX >> level2, mask2 = size2 - 1;
            var du2 = 5 / ppm / (1 << level2);
            var u2 = (left * 5 - time * 14) / (1 << level2) + 4096;
            var row2 = ((((wz * 1.7 - time * 3) / (1 << level2)) | 0) & mask2) * size2;

            var edgeL = (-12 - left) * ppm, edgeR = (12 - left) * ppm;
            var half = Math.max(0.7, 0.34 * ppm);
            var a0 = clamp((edgeL - half) | 0, 0, bw), a1 = clamp((edgeL + half + 1) | 0, 0, bw);
            var b0 = clamp((edgeR - half) | 0, 0, bw), b1 = clamp((edgeR + half + 1) | 0, 0, bw);
            var offset = py * bw, x, s;
            var lace = ((wz * 0.9) % 6 < 4.2 ? 70 : 200);
            // wakes are thinner paint than the foam line: half water, half white
            var wash = pack(lerp(lerp(palette[3][0], foam[0], 0.62), haze[0], fog), lerp(lerp(palette[3][1], foam[1], 0.62), haze[1], fog), lerp(lerp(palette[3][2], foam[2], 0.62), haze[2], fog));        // broken foam line, so speed can be read
            if (fog > 0.55) lace = 120;

            for (x = 0; x < bw; x++, u += du, u2 += du2) {
                s = (tex[row + (u & mask)] + tex2[row2 + (u2 & mask2)]) >> 1;
                // two layers averaged crowd the middle; spread them out again
                s = ((s - 128) * 3 >> 1) + 128;
                s = s < 0 ? 0 : s > 255 ? 255 : s;
                if (x >= a1 && x < b0) pixels[offset + x] = rowLane[classOf[s]];
                else if (x < a0 || x >= b1) pixels[offset + x] = rowSea[classOf[s]];
                else pixels[offset + x] = tex[row + (u & mask)] > lace ? foamColour : rowLane[classOf[s]];
            }

            // the glitter path under the sun or moon
            if (sunX != null) {
                var spread = (10 + (py / q - cam.horizon) * (night ? 0.2 : 0.34)) * q;
                var from = clamp((sunX * q - spread) | 0, 0, bw), to = clamp((sunX * q + spread) | 0, 0, bw);
                var gl = pack(lerp(glint[0], haze[0], fog * 0.4), lerp(glint[1], haze[1], fog * 0.4), lerp(glint[2], haze[2], fog * 0.4));
                var flick = ((time * 11) | 0) * 17;
                for (x = from; x < to; x++) {
                    var d = Math.abs(x - sunX * q) / spread;
                    s = tex[(((py * 13 + flick) & mask) * size) + ((((x * 2 / q) | 0) + py * 31 + flick) & mask)];
                    if (s > 196 + d * 62 + near * 22) pixels[offset + x] = gl;
                }
            }

            // wakes: two spreading foam arms and the churned water behind each boat
            for (i = 0; i < boats.length; i++) {
                var boat = boats[i];
                if (!boat.on || boat.air) continue;
                var age = boat.z - wz;
                var reach = 5 + boat.v * 0.28;
                if (age < -0.6 || age > reach || boat.v < 8) continue;
                var fade = clamp(1 - age / reach, 0, 1);
                var mid = (boat.x * 12 - left) * ppm;
                var arm = (1.2 + age * 0.14) * ppm;
                var thick = Math.max(0.7, (0.13 + age * 0.008) * ppm);
                var limit = 268 - fade * 112;
                var ink = age < reach * 0.3 ? foamColour : wash;
                var side, from2, to2;
                for (side = -1; side <= 1; side += 2) {
                    from2 = clamp((mid + side * arm - thick) | 0, 0, bw); to2 = clamp((mid + side * arm + thick + 1) | 0, 0, bw);
                    for (x = from2; x < to2; x++) {
                        if (tex[row + ((((x - mid) * 30 / ppm) + i * 37) & mask)] > limit - 30) pixels[offset + x] = ink;
                    }
                }
                if (age < reach * 0.55) {
                    var core = (0.5 + age * 0.03) * ppm;
                    from2 = clamp((mid - core) | 0, 0, bw); to2 = clamp((mid + core + 1) | 0, 0, bw);
                    for (x = from2; x < to2; x++) {
                        if (tex[row + ((((x - mid) * 44 / ppm) + 91) & mask)] > 160 + age / reach * 220) pixels[offset + x] = ink;
                    }
                }
            }

            if (crestLine) {
                var lip = pack(lerp(foam[0], haze[0], fog), lerp(foam[1], haze[1], fog), lerp(foam[2], haze[2], fog));
                for (x = 0; x < bw; x++) if (tex[row + ((x * 3) & mask)] > 168) pixels[offset + x] = lip;
            }
        }

        function paintSea(course, camZ, camY, camX, time, sunX, night) {
            var seg = course.seg;
            var base = Math.floor(camZ / seg);
            var frac = camZ / seg - base;
            var x = 0, dx = -((course.curve[base] || 0) * frac * seg * seg);
            var n, i;
            // the lane centre of every segment edge, relative to the centre at the camera
            for (n = 0; n <= depth; n++) {
                i = base + n;
                segDz[n] = i * seg - camZ;
                segC[n] = x;
                x += dx;
                dx += (course.curve[i] || 0) * seg * seg;
                var h0 = course.height[i - 1] || 0, h1 = course.height[i] || 0;
                segH[n] = (h0 + h1) / 2;
            }
            // shift so the player's own stretch of lane sits at the camera's side offset
            var at = CAM_BACK / seg + frac;
            var at0 = at | 0;
            var ref = lerp(segC[at0], segC[at0 + 1], at - at0);
            for (n = 0; n <= depth; n++) {
                segC[n] -= ref;
                var dz = Math.max(3.5, segDz[n]);
                segX[n] = W / 2 + FOCAL * (segC[n] - camX) / dz;
                segY[n] = cam.horizon + FOCAL * (camY - segH[n]) / dz;
            }

            pixels.fill(0);
            var top = bh;                       // lowest free row (buffer pixels), filled upwards
            var hidden = 0;
            for (n = 0; n < depth; n++) {
                clipY[n] = top / q;
                if (segDz[n + 1] <= 3.6) continue;
                var near = Math.max(3.5, segDz[n]), far = segDz[n + 1];
                var y1 = segY[n] * q, y2 = segY[n + 1] * q;
                var from = Math.min(top, Math.ceil(y1 - 0.5));
                var to = Math.max(0, Math.ceil(y2 - 0.5));
                // a stretch counts as hidden only when it lies clearly behind the water in front
                if (from <= to) { if (y1 > top + 1.5) hidden++; continue; }
                var slope = (segH[n + 1] - segH[n]) / seg;
                var crest = hidden > 1 && n > 3;
                hidden = 0;
                for (var py = from - 1; py >= to; py--) {
                    var t = clamp((y1 - (py + 0.5)) / (y1 - y2), 0, 1);
                    var z = 1 / lerp(1 / near, 1 / far, t);
                    var f = (z - segDz[n]) / (segDz[n + 1] - segDz[n]);
                    paintRow(py, z, lerp(segC[n], segC[n + 1], f), camX, slope, time, camZ + z, sunX, night, crest && py === from - 1);
                }
                top = to;
            }
            clipY[depth] = top / q;

            // whatever lies between the last wave and the horizon is open sea in haze
            var horizonRow = Math.ceil(cam.horizon * q) + 1;
            if (top > horizonRow) {
                for (var row = top - 1; row >= horizonRow; row--) {
                    var k = (row - horizonRow) / Math.max(8, top - horizonRow);
                    var colour = pack(lerp(haze[0], palette[2][0], k * 0.18), lerp(haze[1], palette[2][1], k * 0.18), lerp(haze[2], palette[2][2], k * 0.18));
                    pixels.fill(colour, row * bw, (row + 1) * bw);
                }
                top = horizonRow;
            }
            var first = clamp(top, 0, bh - 1);
            wg.clearRect(0, 0, bw, bh);
            wg.putImageData(image, 0, 0, 0, first, bw, bh - first);
            return first / q;
        }

        // place a point of the world on the screen; returns false outside the drawn distance
        var spot = { x: 0, y: 0, scale: 0, clip: 0, dz: 0 };
        function project(course, camZ, camY, camX, z, lateral, y) {
            var dz = z - camZ;
            if (dz < 4.2) return false;
            var seg = course.seg;
            var base = Math.floor(camZ / seg);
            var f = z / seg - base;
            var n = f | 0;
            if (n < 0 || n >= depth) return false;
            var centre = lerp(segC[n], segC[n + 1], f - n);
            spot.scale = FOCAL / dz;
            spot.x = W / 2 + spot.scale * (centre + lateral - camX);
            spot.y = cam.horizon + spot.scale * (camY - (y == null ? lerp(segH[n], segH[n + 1], f - n) : y));
            spot.clip = clipY[n];
            spot.dz = dz;
            return true;
        }

        // draw a sprite whose foot stands at (x, y), cut off at the crest line
        function blit(g, levels, sprite, x, y, width, clip, flip) {
            var height = width * sprite.h / sprite.w;
            var top = y - height * 0.95;
            var visible = y > clip + 2 ? Math.min(height, clip - top) : height;
            if (visible <= 0.5 || width < 1.2) return;
            var ratio = width / sprite.w;
            g.imageSmoothingEnabled = ratio < 1.15;
            var level = ratio > 0.62 ? 0 : ratio > 0.31 ? 1 : ratio > 0.155 ? 2 : 3;
            var img = levels[level];
            var sh = img.height * visible / height;
            if (flip) {
                g.save();
                g.translate(x, 0);
                g.scale(-1, 1);
                g.drawImage(img, 0, 0, img.width, sh, -width / 2, top, width, visible);
                g.restore();
            } else g.drawImage(img, 0, 0, img.width, sh, x - width / 2, top, width, visible);
            g.imageSmoothingEnabled = true;
        }

        function drawSprite(g, sprite, x, y, width, clip, fog, alpha, flip) {
            g.globalAlpha = alpha;
            blit(g, spriteLevels(sprite, theme.a), sprite, x, y, width, clip, flip);
            if (theme.t > 0.01 && theme.a !== theme.b) {
                g.globalAlpha = alpha * theme.t;
                blit(g, spriteLevels(sprite, theme.b), sprite, x, y, width, clip, flip);
            }
            if (fog > 0.03) {
                g.globalAlpha = alpha * fog;
                blit(g, fogLevels(sprite, theme.t > 0.5 ? theme.b : theme.a), sprite, x, y, width, clip, flip);
            }
            g.globalAlpha = 1;
        }

        function nightness() {
            var a = THEMES[theme.a].key === 'night' ? 1 : 0, b = THEMES[theme.b].key === 'night' ? 1 : 0;
            return lerp(a, b, theme.t);
        }

        function drawSky(g, assets, course, z, time) {
            var h = cam.horizon;
            var key = theme.a + ':' + theme.b + ':' + Math.round(theme.t * 40) + ':' + Math.round(h);
            if (key !== skyKey) {
                skyKey = key;
                skyGradient = g.createLinearGradient(0, h - SKY_H, 0, h);
                skyGradient.addColorStop(0, css(skyTone[0]));
                skyGradient.addColorStop(0.55, css(skyTone[1]));
                skyGradient.addColorStop(1, css(skyTone[2]));
            }
            g.fillStyle = skyGradient;
            g.fillRect(-60, -80, W + 120, h + 150);

            var heading = headingAt(course, z);
            var night = nightness();
            var starry = lerp(THEMES[theme.a].stars, THEMES[theme.b].stars, theme.t);
            if (starry > 0) {
                g.fillStyle = '#eef2ff';
                for (var i = 0; i < stars.length; i++) {
                    var st = stars[i];
                    g.globalAlpha = starry * (0.55 + 0.45 * Math.sin(time * 1.7 + st[3])) * (st[1] < h - 40 ? 1 : 0);
                    var sx = ((st[0] - heading * 90) % W + W) % W;
                    g.fillRect(sx | 0, (st[1] + h - HORIZON) | 0, st[2], st[2]);
                }
                g.globalAlpha = 1;
            }

            var sunX = null;
            var layers = theme.t > 0.01 && theme.a !== theme.b ? 2 : 1;
            for (var l = 0; l < layers; l++) {
                var leg = l ? theme.b : theme.a;
                var T = THEMES[leg];
                var alpha = l ? theme.t : 1;
                if (T.sun) {
                    var s = T.sun;
                    var x = s.x * W - Math.sin(heading * 0.8) * 190;
                    var y = h - s.up;
                    g.globalAlpha = layers === 2 ? (l ? theme.t : 1 - theme.t) : 1;
                    drawSun(g, s, x, y, T);
                    if (l === layers - 1 || theme.t < 0.5) sunX = x;
                }
                // painted clouds, mirrored side by side so the panorama never shows an edge
                g.globalAlpha = alpha;
                var art = assets.skies[leg];
                var period = SKY_W * 2;
                var shift = ((-12 - heading * 240 - (leg === 2 ? 0 : time * 1.2 + leg * 230)) % period + period) % period;
                for (var copy = -1; copy <= 1; copy++) {
                    var left = shift + copy * period;
                    if (left < W + 60 && left + SKY_W > -60) g.drawImage(art, left, h + 3 - SKY_H, SKY_W, SKY_H);
                    var mirrored = left + SKY_W;
                    if (mirrored < W + 60 && mirrored + SKY_W > -60) {
                        g.save();
                        g.translate(mirrored + SKY_W, 0);
                        g.scale(-1, 1);
                        g.drawImage(art, 0, h + 3 - SKY_H, SKY_W, SKY_H);
                        g.restore();
                    }
                }
                if (T.key === 'cliffs') {
                    var painted = ((shift + SKY_W * 1162 / 2048) % period + period) % period;
                    if (painted > W + 100) painted = period - painted + 2 * shift;
                    if (painted > -80 && painted < W + 80 && (l === layers - 1 || theme.t < 0.5)) sunX = painted;
                }
                var coast = assets.coasts[leg];
                var move = ((-heading * 420 - leg * 171) % coast.width + coast.width) % coast.width;
                g.imageSmoothingEnabled = false;
                g.drawImage(coast, Math.round(move - coast.width), Math.round(h + 2 - coast.height));
                if (move < W + 60) g.drawImage(coast, Math.round(move), Math.round(h + 2 - coast.height));
                g.imageSmoothingEnabled = true;
                g.globalAlpha = 1;
            }
            // a thin bright seam where sea meets sky
            g.fillStyle = css(haze, 0.8);
            g.fillRect(-60, Math.round(h) - 1, W + 120, 5);
            return { sunX: sunX, night: night };
        }

        function drawSun(g, s, x, y, T) {
            var r = s.r;
            var halo = g.createRadialGradient(x, y, r * 0.8, x, y, r * 2.4);
            var c1 = hex(s.c[0]);
            halo.addColorStop(0, css(c1, 0.38));
            halo.addColorStop(1, css(c1, 0));
            g.fillStyle = halo;
            g.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
            var c2 = hex(s.c[1]);
            for (var row = -r; row < r; row += 2) {
                var half = Math.round(Math.sqrt(r * r - (row + 1) * (row + 1)) / 2) * 2;
                var t = (row + r) / (2 * r);
                if (s.stripes && t > 0.55 && ((row + r) % 10) < 2 + (t - 0.55) * 9) continue;
                g.fillStyle = css([lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]);
                g.fillRect(Math.round(x - half), Math.round(y + row), half * 2, 2);
            }
            if (s.moon) {
                g.fillStyle = 'rgba(120,136,190,0.45)';
                g.fillRect(x - 10, y - 9, 8, 8);
                g.fillRect(x + 3, y + 2, 10, 8);
                g.fillRect(x - 6, y + 10, 6, 4);
                g.fillRect(x + 8, y - 12, 4, 4);
            }
        }

        function glow(g, img, x, y, radius, alpha) {
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = alpha;
            g.drawImage(img, x - radius, y - radius, radius * 2, radius * 2);
            g.globalAlpha = 1;
            g.globalCompositeOperation = 'source-over';
        }

        // lamps of the night: a halo at the light and a broken streak on the water below
        function lamp(g, img, colour, x, y, waterY, size, clip, time, strength) {
            if (y > clip || size < 0.6) return;
            glow(g, img, x, y, size * 3.2, strength);
            g.globalCompositeOperation = 'lighter';
            g.fillStyle = colour;
            var reach = Math.min(70, (waterY - y) * 0.9 + size * 4);
            for (var k = 0; k < 9; k++) {
                var py = waterY + 2 + k * reach / 9;
                if (py > clip) break;
                var wobble = Math.sin(time * 6 + k * 2.1 + x * 0.05) * (1 + k * 0.6);
                g.globalAlpha = strength * 0.5 * (1 - k / 10);
                g.fillRect(x - size * 0.6 + wobble, py, size * 1.2 + (k % 3), 2);
            }
            g.globalAlpha = 1;
            g.globalCompositeOperation = 'source-over';
        }

        function drawBanner(g, object, x, y, width, clip, info) {
            var height = width * 233 / 321;
            var top = y - height * 0.95;
            var by = top + height * 0.2;
            if (width < 60 || by + 8 > clip) return;
            var room = width * 0.5;
            if (object.banner === 'start' && info.phase !== 'race') {
                var lit = info.phase === 'count' ? clamp(4 - Math.ceil(info.count - 0.4), 0, 3) : info.phase === 'ready' ? 0 : 3;
                var green = info.phase === 'count' && info.count <= 0.4;
                for (var i = 0; i < 3; i++) {
                    var cx = x + (i - 1) * width * 0.13;
                    var r = width * 0.042;
                    g.fillStyle = '#14082e';
                    g.beginPath(); g.arc(cx, by, r + 3, 0, TAU); g.fill();
                    g.fillStyle = green ? '#4dff6a' : i < lit ? '#ff3344' : '#5a2a3c';
                    g.beginPath(); g.arc(cx, by, r, 0, TAU); g.fill();
                    g.fillStyle = 'rgba(255,255,255,0.7)';
                    g.fillRect(cx - r * 0.45, by - r * 0.5, Math.max(1, r * 0.35), Math.max(1, r * 0.35));
                    if (green || i < lit) glow(g, info.assets.glow[green ? 'cool' : 'red'], cx, by, r * 3, 0.55);
                }
                return;
            }
            var label = object.banner === 'finish' ? info.labels.finish : object.banner === 'leg' ? info.labels.legShort[object.leg] : info.labels.start;
            var scale = Math.max(1, Math.min(8, Math.floor(room / Math.max(1, textWidth(label, 1)))));
            if (textWidth(label, scale) > room * 1.1) return;
            drawText(g, label, x, by - 3.5 * scale, scale, '#c4142c', 0.5, null);
        }

        // hull shadow and a rippled mirror image keep a boat sitting in the water
        function contact(g, sprite, x, waterY, width, clip, air, alpha, time) {
            if (waterY > clip + 2) return;
            g.fillStyle = '#05061c';
            g.globalAlpha = alpha * (0.42 - Math.min(0.24, air * 0.0025));
            g.beginPath();
            g.ellipse(x, waterY - width * 0.04, width * (0.5 - Math.min(0.14, air * 0.001)), width * 0.13, 0, 0, TAU);
            g.fill();
            if (width > 16) {
                var img = spriteLevels(sprite, theme.a)[width > sprite.w * 0.5 ? 1 : 2];
                var height = width * sprite.h / sprite.w * 0.3;
                var slices = 6;
                g.save();
                g.translate(0, waterY * 2 + air);
                g.scale(1, -1);
                for (var i = 0; i < slices; i++) {
                    var h = height / slices;
                    var wobble = Math.sin(time * 9 + i * 1.9) * (1 + i * 0.5) * width / 180;
                    g.globalAlpha = alpha * 0.2 * (1 - i / slices);
                    g.drawImage(img, 0, img.height * (1 - (i + 1) * 0.5 / slices), img.width, img.height * 0.5 / slices,
                        x - width / 2 + wobble, waterY - (i + 1) * h, width, h + 0.5);
                }
                g.restore();
            }
            g.globalAlpha = 1;
        }

        var seen = [];                          // rival screen positions, for slipstream and names

        function render(g, sim, assets, scene) {
            var course = sim.course, s = sim.state, p = s.player;
            var dt = scene.dt, time = scene.time, reduced = scene.reduced;
            var a = s.alpha;
            var pz = lerp(p.pz, p.z, a), px = lerp(p.px, p.x, a), py = lerp(p.py, p.y, a);
            var camZ = pz - CAM_BACK;
            var ground = sim.heightAt(pz);
            var rise = sim.heightAt(pz + 7) - sim.heightAt(pz - 7);
            if (!cam.ready || Math.abs(camZ - cam.z) > 60) {
                cam.ready = true; cam.x = px * 12; cam.h = ground; cam.horizon = HORIZON; cam.roll = 0;
            }
            cam.z = camZ;
            var follow = 1 - Math.exp(-dt * 9);
            cam.x += (px * 12 - cam.x) * follow;
            // the camera rides the swell and only half follows a jump
            cam.h += (lerp(ground, py, 0.45) - cam.h) * (1 - Math.exp(-dt * 12));
            var wantHorizon = HORIZON + clamp(rise / 14 * 250, -36, 36) + Math.max(0, py - ground) * 5;
            cam.horizon += (wantHorizon - cam.horizon) * (1 - Math.exp(-dt * 7));
            var camX = cam.x;
            var camY = CAM_UP + cam.h;
            var shake = reduced ? 0 : scene.shake;

            mixTheme(course, pz);

            // boats on the water this frame
            var b = boats[0];
            b.on = true; b.z = pz; b.x = px; b.y = py; b.v = p.v; b.lean = p.lean; b.player = true; b.air = py - ground > 0.4;
            for (var i = 0; i < s.rivals.length; i++) {
                var r = s.rivals[i];
                var t = boats[i + 1];
                t.z = lerp(r.pz, r.z, a); t.x = lerp(r.px, r.x, a); t.y = lerp(r.py, r.y, a); t.v = r.v; t.lean = r.lean; t.id = r.id;
                t.on = t.z - camZ > 4.5 && t.z - camZ < depth * course.seg * 0.92; t.air = false; t.player = false;
            }

            g.save();
            var roll = 0;
            if (!reduced) {
                cam.roll += (-p.lean * 0.028 * clamp(p.v / 60, 0, 1) - cam.roll) * (1 - Math.exp(-dt * 6));
                roll = cam.roll;
            }
            if (roll || shake) {
                var grow = 1 + Math.abs(roll) * 1.5 + (shake ? 0.025 : 0);
                g.translate(W / 2 + Math.sin(time * 71) * shake * 7, H * 0.62 + Math.cos(time * 53) * shake * 6);
                g.rotate(roll);
                g.scale(grow, grow);
                g.translate(-W / 2, -H * 0.62);
            }

            var sky = drawSky(g, assets, course, pz, time);
            var first = paintSea(course, camZ, camY, camX, time, sky.sunX, sky.night > 0.5);
            g.imageSmoothingEnabled = false;
            var fy = Math.floor(first * q);
            if (bh - fy > 0) g.drawImage(water, 0, fy, bw, bh - fy, 0, fy / q, W, (bh - fy) / q);
            g.imageSmoothingEnabled = true;
            if (roll || shake) {
                // the tilted picture must not show bare corners below
                g.fillStyle = css(palette[1]);
                g.fillRect(-60, H - 0.5, W + 120, 40);
            }

            var base = Math.floor(camZ / course.seg);
            var night = sky.night;
            var farthest = depth * course.seg;
            seen.length = 0;
            var info = scene.info;
            info.phase = s.phase; info.count = s.count; info.assets = assets;

            for (i = 1; i < boats.length; i++) {
                boats[i].seg = boats[i].on ? Math.floor(boats[i].z / course.seg) - base : -1;
                // insertion sort, farthest first; the order hardly changes between frames
                var moving = boats[i];
                for (var at = i - 1; at > 0 && order[at - 1].z < moving.z; at--) order[at] = order[at - 1];
                order[at] = moving;
            }

            var drawRival = function (boat) {
                if (!project(course, camZ, camY, camX, boat.z, boat.x * 12, boat.y)) return;
                var dz = spot.dz;
                var fog = smooth((dz - 110) / (farthest - 200)) * 0.85;
                var alpha = clamp((dz - 5.2) / 1.3, 0, 1);
                if (boat.z < pz && Math.abs(boat.x - px) < 0.3) alpha *= 0.7;
                var crew = assets.sprites['crew-' + boat.id];
                var w = BOAT_W * 0.95 * spot.scale;
                var bob = Math.sin(time * 11 + boat.id * 2) * spot.scale * 0.05;
                var x = spot.x, y = spot.y, clip = spot.clip;
                contact(g, crew, x, y + w * 0.05, w, clip, 0, alpha, time);
                g.save();
                g.translate(x, y + bob + w * 0.06);
                g.rotate(boat.lean * 0.11);
                drawSprite(g, crew, 0, 0, w, clip - y - bob - w * 0.06, fog, alpha, false);
                g.restore();
                if (night > 0.2) glow(g, assets.glow.cool, x, y - w * 0.12, w * 0.6, night * 0.35 * alpha);
                if (dz < 170 && y - w < clip) seen.push(x, y - w * sprite0(crew), dz, boat.id, boat.z - pz);
            };

            for (var n = depth - 1; n >= 0; n--) {
                var index = base + n;
                var list = course.objects[index];
                var k, o, dz, fog, alpha;
                if (list) {
                    for (k = 0; k < list.length; k++) {
                        o = list[k];
                        if (!project(course, camZ, camY, camX, o.z, o.x * 12, null)) continue;
                        dz = spot.dz;
                        fog = smooth((dz - 90) / (farthest - 190)) * 0.9;
                        alpha = clamp((farthest - 12 - dz) / (farthest * 0.16), 0, 1);
                        // things about to pass the camera give way instead of filling the screen
                        if (o.sprite !== 'arch' && o.sprite !== 'start') alpha *= clamp((dz - 4.5) / 4, 0, 1);
                        if (!o.sprite || alpha <= 0.01) continue;
                        var sprite = assets.sprites[o.sprite];
                        var width = o.w * spot.scale;
                        var x = spot.x, y = spot.y, clip = spot.clip;
                        if (x + width / 2 < -40 || x - width / 2 > W + 40) continue;
                        if (o.sprite === 'buoy' || o.sprite === 'mark' || o.sprite === 'yacht' || o.sprite === 'fisher') {
                            y += Math.sin(time * 2.6 + o.z) * spot.scale * 0.14;
                        }
                        if (o.hit && s.t - o.hit < 1.2) {
                            g.save();
                            g.translate(x, y);
                            g.rotate(Math.sin((s.t - o.hit) * 14) * (1.2 - (s.t - o.hit)) * 0.5);
                            drawSprite(g, sprite, 0, 0, width, clip - y, fog, alpha, o.flip);
                            g.restore();
                        } else drawSprite(g, sprite, x, y, width, clip, fog, alpha, o.flip);
                        var height = width * sprite.h / sprite.w;
                        var top = y - height * 0.95;
                        if (night > 0.2) {
                            var strength = night * alpha * (1 - fog * 0.5);
                            if (o.sprite === 'buoy') lamp(g, assets.glow.red, '#ff4a5c', x, top + height * 0.08, y, width * 0.14, clip, time, strength * (0.7 + 0.3 * Math.sin(time * 4 + o.z)));
                            else if (o.sprite === 'lighthouse') lamp(g, assets.glow.warm, '#ffd27a', x, top + height * 0.19, y, width * 0.09, clip, time, strength);
                            else if (o.sprite === 'bar') {
                                for (var j = -1; j <= 1; j++) lamp(g, assets.glow.warm, '#ffb060', x + j * width * 0.19 * (o.flip ? -1 : 1), top + height * 0.4, y, width * 0.035, clip, time, strength);
                            } else if (o.sprite === 'fisher' || o.sprite === 'yacht') lamp(g, assets.glow.cool, '#9fe4ff', x, top + height * 0.42, y, width * 0.05, clip, time, strength * 0.8);
                        }
                        if (o.gate && !o.gate.done && o.x < o.gate.x && width > 5) {
                            // a chevron between the two flags says: through here
                            var mx = x + 0.44 * 12 * spot.scale;
                            var bob = Math.sin(time * 6) * 2;
                            var cs = Math.max(2, Math.min(6, width / 9));
                            if (top + bob < clip) {
                                g.fillStyle = '#ffe04a';
                                g.globalAlpha = alpha * (0.55 + 0.45 * Math.sin(time * 9));
                                for (var c = 0; c < 3; c++) g.fillRect(mx - (3 - c) * cs, top + bob + c * cs, (3 - c) * 2 * cs, cs);
                                g.globalAlpha = 1;
                            }
                        }
                        if (o.banner) drawBanner(g, o, x, y, width, clip, info);
                    }
                }
                // farthest first within a segment as well
                for (k = 0; k < order.length; k++) if (order[k].seg === n && order[k].z >= pz) drawRival(order[k]);
            }

            drawPlayer(g, sim, assets, scene, camY, camX, px, py, ground);
            for (i = 0; i < order.length; i++) if (order[i].seg >= 0 && order[i].z < pz) drawRival(order[i]);
            drawParticles(g, dt);
            g.restore();
            drawSpeed(g, p, time, reduced);
        }

        function sprite0(sprite) { return sprite.h / sprite.w * 0.93; }

        var playerSpot = { x: W / 2, y: 400, width: 160 };

        function drawPlayer(g, sim, assets, scene, camY, camX, px, py, ground) {
            var s = sim.state, p = s.player, time = scene.time, dt = scene.dt;
            var scale = FOCAL / CAM_BACK;
            var x = W / 2 + scale * (px * 12 - camX);
            var waterY = cam.horizon + scale * (camY - ground);
            var y = cam.horizon + scale * (camY - py);
            // the hull never leaves the frame, whatever the swell does
            var lift = waterY - y;
            waterY = clamp(waterY, 360, 432);
            y = waterY - lift;
            var fraction = clamp(p.v / 80, 0, 1);
            var bounce = p.air ? 0 : Math.sin(time * 23) * 1.6 * fraction + (p.off ? Math.sin(time * 41) * 4 * fraction : 0);
            var pose = clamp(Math.round(p.lean * 2.3) + 2, 0, 4);
            var spin = 0, blink = 1;
            if (p.crash > 0) {
                var turn = (1.35 - p.crash) / 1.35;
                pose = [2, 3, 4, 4, 3, 2, 1, 0, 0, 1][Math.floor(turn * 20) % 10];
                spin = Math.sin(turn * TAU * 2) * (1 - turn) * 0.75 * p.spin;
                y -= Math.abs(Math.sin(turn * Math.PI * 2.5)) * 26 * (1 - turn);
            } else if (p.inv > 0 && !scene.reduced) {
                blink = Math.sin(time * 24) > 0 ? 1 : 0.45;
            }
            var sprite = assets.sprites['boat-' + pose];
            // every pose is drawn at one scale so the boat does not breathe while steering
            var width = BOAT_W * scale * sprite.w / 185;
            var foot = y + 14 + bounce;
            playerSpot.x = x; playerSpot.y = foot - width * sprite.h / sprite.w * 0.55; playerSpot.width = width;

            if (s.phase !== 'ready' && p.v > 6 && !p.air) {
                var amount = fraction * (p.turbo > 0 ? 9 : 5) + (p.off ? 6 : 0);
                if (dt > 0) {
                    for (var i = 0; i < amount; i++) {
                        var side = i % 2 ? 1 : -1;
                        emit(x + side * (width * 0.34 + prng() * 14) + p.vx * 0.6, waterY + 4 + prng() * 10,
                            side * (40 + prng() * 150) * fraction - p.vx * 2, -(60 + prng() * (p.off ? 260 : 150)) * fraction,
                            0.22 + prng() * 0.3, 2 + ((prng() * 3) | 0), prng() < 0.65 ? '#ffffff' : css(palette[4]));
                    }
                }
            }
            contact(g, sprite, x, waterY + 12, width * 0.98, H + 50, lift, 1, time);

            // twin jets
            if (p.v > 12 && !p.air && p.crash <= 0) {
                var len = 10 + fraction * 22 + (p.turbo > 0 ? 34 : 0);
                g.globalCompositeOperation = 'lighter';
                for (var k = -1; k <= 1; k += 2) {
                    var jx = x + k * width * 0.17 + p.lean * width * 0.05;
                    for (var seg = 0; seg < 5; seg++) {
                        var t = seg / 5;
                        g.globalAlpha = 0.42 * (1 - t);
                        g.fillStyle = p.turbo > 0 ? (seg < 2 ? '#fff2a8' : '#ff7a2a') : '#bfeeff';
                        var w = 9 + seg * 4 + Math.sin(time * 43 + seg + k) * 2;
                        g.fillRect(jx - w / 2 + k * seg * 2, foot - 16 + t * len, w, len / 5 + 1);
                    }
                }
                g.globalAlpha = 1;
                g.globalCompositeOperation = 'source-over';
            }

            g.save();
            g.translate(x, foot - width * 0.45);
            g.rotate(spin + (scene.reduced ? 0 : p.lean * 0.035) + (p.air ? clamp(-p.vy * 0.006, -0.09, 0.09) : 0));
            drawSprite(g, sprite, 0, width * 0.45, width, H, 0, blink, false);
            g.restore();
            if (nightness() > 0.2) glow(g, assets.glow.warm, x, foot - width * 0.62, width * 0.5, nightness() * 0.22);
        }

        // turbo and slipstream: streaks that leave the vanishing point
        function drawSpeed(g, p, time, reduced) {
            var turbo = clamp(p.turbo / 0.5, 0, 1), slip = p.slip;
            if (reduced) return;
            var cx = W / 2, cy = cam.horizon + 30;
            if (turbo > 0) {
                g.strokeStyle = '#ffffff';
                g.lineWidth = 2;
                for (var i = 0; i < 26; i++) {
                    var ang = i * 2.399;
                    var t = (time * 2.6 + i * 0.137) % 1;
                    var r0 = 150 + t * 330, r1 = r0 + 26 + t * 70;
                    var dx = Math.cos(ang), dy = Math.sin(ang) * 0.62;
                    g.globalAlpha = turbo * 0.55 * t;
                    g.beginPath();
                    g.moveTo(cx + dx * r0, cy + dy * r0);
                    g.lineTo(cx + dx * r1, cy + dy * r1);
                    g.stroke();
                }
            }
            if (slip > 0.05) {
                // air rushing past: short strokes away from the boat ahead, past both sides of the hull
                g.strokeStyle = '#d8fbff';
                g.lineWidth = 2;
                for (var k = 0; k < 16; k++) {
                    var u = (time * 2.8 + k * 0.173) % 1;
                    var side = k % 2 ? 1 : -1;
                    var sx = side * (26 + (k % 4) * 17), sy = -46 + (k % 5) * 17;
                    var from = 1 + u * 1.9, to = from + 0.28 + u * 0.3;
                    g.globalAlpha = slip * Math.sin(u * Math.PI) * 0.7;
                    g.beginPath();
                    g.moveTo(playerSpot.x + sx * from, playerSpot.y - 40 + sy * from * 0.6 + u * 50);
                    g.lineTo(playerSpot.x + sx * to, playerSpot.y - 40 + sy * to * 0.6 + u * 66);
                    g.stroke();
                }
            }
            g.globalAlpha = 1;
        }

        return {
            render: render, burst: burst, seen: seen, playerSpot: playerSpot,
            reset: function () { cam.ready = false; for (var i = 0; i < particles.length; i++) particles[i].life = 0; }
        };
    }

    // The water tiles are built again when the next cabinet needs them.
    function releaseWaves() { waveMips = classOf = null; }

    Object.assign(P, {
        releaseWaves: releaseWaves, buildWaves: buildWaves, createView: createView
    });
})();
