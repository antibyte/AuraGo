/* SIP phone look (window.SipPhoneLook): icons, avatar, colours, theme reading, the aura renderer and the wash
   behind a call. No bundle globals, so the module can be evaluated on its own. The shader, the fallback, the
   level mapping and all timing constants are those of the approved design. */
;(function () {
    'use strict';

    /* ---------- icons (24 grid, 1.75 stroke, round caps) ---------- */
    const HANDSET = 'M6.6 3.5h2.2c.5 0 .9.3 1 .8l.9 3.600c.1.4 0 .8-.3 1l-1.900 1.6a14 14 0 0 0 5 5l1.600-1.9c.3-.3.7-.4 1-.3l3.600.9c.5.1.8.5.8 1v2.200c0 1.200-1 2.100-2.100 2.100C10.600 19.500 4.500 13.400 4.500 5.600c0-1.100.9-2.100 2.100-2.100z';
    const dots = (list) => list.map(([x, y]) => '<circle class="sip-d" cx="' + x + '" cy="' + y + '" r="1.6"/>').join('');
    const ICONS = {
      phone: '<path d="' + HANDSET + '"/>',
      hang: '<path d="M3.2 14.800c-.6-.6-.7-1.6-.2-2.300C5.200 9.800 8.4 8.3 12 8.300s6.800 1.5 9 4.2c.5.7.4 1.7-.2 2.300l-1.4 1.400c-.5.5-1.200.5-1.8.2l-2.300-1.600c-.4-.3-.6-.7-.6-1.2v-1.900a10.600 10.600 0 0 0-5.4 0v1.900c0 .5-.2.9-.6 1.200l-2.3 1.6c-.6.3-1.3.3-1.8-.2z"/>',
      phoneoff: '<path d="' + HANDSET + '"/><path d="M20 4 4 20"/>',
      star: '<path d="m12 3.800 2.500 5.100 5.600.8-4.050 3.950.95 5.550-5-2.650-5 2.650.95-5.550L3.9 9.700l5.600-.8z"/>',
      back: '<path d="M9 5.5h9.500a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9L2.800 12z"/><path d="m11.500 9.500 5 5m0-5-5 5"/>',
      search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M10.300 3.400h3.400l.5 2.300 1.6.9 2.200-.7 1.7 3-1.7 1.600v1.900l1.7 1.600-1.7 3-2.2-.7-1.6.9-.5 2.300h-3.4l-.5-2.300-1.6-.9-2.2.7-1.7-3L6 12.400v-1.900L4.300 8.9 6 5.900l2.2.7 1.6-.9z"/>',
      grid: dots([[6, 6], [12, 6], [18, 6], [6, 12], [12, 12], [18, 12], [6, 18], [12, 18], [18, 18]]),
      dots: dots([[6, 4], [12, 4], [18, 4], [6, 9.5], [12, 9.5], [18, 9.5], [6, 15], [12, 15], [18, 15], [12, 20.5]]),
      clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
      users: '<circle cx="9" cy="8.500" r="3.500"/><path d="M2.800 19.500c.6-3.200 3.100-5 6.200-5s5.600 1.800 6.200 5"/><path d="M15.500 5.300a3.500 3.500 0 0 1 0 6.400M17.500 14.900c2 .7 3.3 2.300 3.700 4.600"/>',
      mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
      micoff: '<path d="M9 9v2a3 3 0 0 0 4.800 2.400M15 10.500V6a3 3 0 0 0-5.800-1.100M5.500 11.500a6.500 6.500 0 0 0 10.300 5.300M18.500 11.500c0 .8-.1 1.500-.4 2.200M12 18v3M4 4l16 16"/>',
      vol: '<path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z"/><path d="M15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
      head: '<path d="M4 17v-5a8 8 0 0 1 16 0v5"/><rect x="4" y="14" width="4" height="6" rx="1.500"/><rect x="16" y="14" width="4" height="6" rx="1.500"/>',
      copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2.500"/><path d="M15.500 8.500V6.500a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
      more: dots([[5.5, 12], [12, 12], [18.5, 12]]),
      in: '<path d="M17 7 7.500 16.500M7 9v8h8"/>',
      out: '<path d="M7 17 16.500 7.500M9 7h8v8"/>',
      miss: '<path d="m4.500 7 7.500 7.500L19.500 7M5 13V6.500h6.500"/>',
      x: '<path d="M6 6l12 12M18 6 6 18"/>',
      plus: '<path d="M12 5.500v13M5.500 12h13"/>',
      check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
      ext: '<path d="M14 5h5v5M19 5l-8 8M17 14v4a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 18V8.500A1.500 1.500 0 0 1 6 7h4"/>',
      play: '<path d="M8 5.500v13l10.500-6.5z"/>',
      chevron: '<path d="m7 10 5 5 5-5"/>',
      voloff: '<path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z"/><path d="m16 9.500 5 5m0-5-5 5"/>',
      belloff: '<path d="M8.500 5a5.500 5.500 0 0 1 9 4.300c0 2.200.4 3.700 1 4.700M6.700 8.200c-.1.4-.2.700-.2 1.100 0 4-1.500 5.500-2 6.200h12M10 19a2 2 0 0 0 4 0M4 4l16 16"/>',
      min: '<path d="M6 12h12"/>',
      max: '<rect x="6" y="6" width="12" height="12" rx="2"/>'
    };

    function icon(name, cls) {
        return '<svg class="sip-i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
    }

    /* ---------- avatar ---------- */
    /* Twelve hues evenly round the circle, leaving out the accent zone which is the own voice; picked by a salted hash. */
    const HUE_SET = [8, 36, 65, 93, 121, 149, 177, 205, 233, 283, 311, 339];

    function hue(name) {
        let h = 23810;
        for (const ch of String(name || '')) h = (Math.imul(h, 31) + ch.codePointAt(0)) >>> 0;
        return HUE_SET[(((h >>> 7) ^ h) >>> 0) % 12];
    }

    const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

    function avatar(party, cls) {
        const extra = cls ? ' ' + cls : '';
        if (!party || !party.initials) return '<span class="sip-av is-unknown' + extra + '" aria-hidden="true">' + icon('users') + '</span>';
        const h = Number.isFinite(Number(party.hue)) ? Number(party.hue) : 250;
        return '<span class="sip-av' + extra + '" style="--h:' + h + '" aria-hidden="true">' + esc(party.initials) + '</span>';
    }

    /* ---------- colour ---------- */
    function oklchRgb(L, C, h) {
        const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
        const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
        const lin = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
        return lin.map((x) => { x = Math.max(0, Math.min(1, x)); return x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055; });
    }

    const linear = x => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);

    /* sRGB 0..1 -> { L, C, h } in OKLCH */
    function rgbOklch(rgb) {
        const r = linear(rgb[0]), g = linear(rgb[1]), b = linear(rgb[2]);
        const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
        const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
        const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
        const L = .2104542553 * l + .793617785 * m - .0040720468 * s;
        const a = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
        const bb = .0259040371 * l + .7827717662 * m - .808675766 * s;
        return { L, C: Math.hypot(a, bb), h: (Math.atan2(bb, a) * 180 / Math.PI + 360) % 360 };
    }

    const ACCENT_HUE = 258;
    const NEUTRAL_CHROMA = .04;
    const signed = degrees => ((degrees + 540) % 360) - 180;

    /* The other side's aura colour. A hue close to the own accent would melt both halves into one, so it is pushed away. */
    function auraHue(h, accentHue) {
        const accent = Number.isFinite(accentHue) ? accentHue : ACCENT_HUE;
        const d = signed(h - accent);
        return Math.abs(d) >= 62 ? h : (accent + (d < 0 ? -62 : 62) + 360) % 360;
    }

    /* an accent without colour cannot collide with anybody's hue */
    const neutral = theme => !!theme && theme.accentChroma < NEUTRAL_CHROMA;
    const otherHue = (h, theme) => (neutral(theme) ? h : auraHue(h, theme ? theme.accentHue : ACCENT_HUE));
    const yellowish = h => h > 60 && h < 130;

    function theirs(h, theme) {
        const light = !!(theme && theme.light);
        return oklchRgb(light ? (yellowish(h) ? .76 : .68) : (yellowish(h) ? .82 : .73), light ? .18 : .175, otherHue(h, theme));
    }

    /* The colour where both halves melt: half way round the hue circle, at full chroma, never grey. */
    function middle(h, theme) {
        const light = !!(theme && theme.light);
        if (neutral(theme)) return oklchRgb(light ? .66 : .72, .09, h);
        const accent = theme && Number.isFinite(theme.accentHue) ? theme.accentHue : ACCENT_HUE;
        const d = signed(otherHue(h, theme) - accent);
        return oklchRgb(light ? .66 : .69, .17, (accent + d / 2 + 360) % 360);
    }

    function ownColour(light, accent) {
        if (accent.C < NEUTRAL_CHROMA) return oklchRgb(light ? .5 : .84, .016, ACCENT_HUE);
        return oklchRgb(light ? .6 : .68, Math.max(.12, Math.min(.19, accent.C)), accent.h);
    }

    /* ---------- theme ---------- */

    let parser = null;

    /* any computed CSS colour -> sRGB 0..1, or null */
    function parseColour(value) {
        const text = String(value || '').trim();
        let match = text.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
        if (match) return [1, 2, 3].map(i => Math.max(0, Math.min(1, Number(match[i]) / 255)));
        match = text.match(/^color\(\s*srgb\s+([\d.eE+-]+%?)\s+([\d.eE+-]+%?)\s+([\d.eE+-]+%?)/i);
        if (match) return [1, 2, 3].map(i => Math.max(0, Math.min(1, parseFloat(match[i]) / (match[i].endsWith('%') ? 100 : 1))));
        match = text.match(/^#([\da-f]{6})/i);
        if (match) return [0, 2, 4].map(i => parseInt(match[1].slice(i, i + 2), 16) / 255);
        if (!text) return null;
        /* oklab(), oklch(), lab() and friends: let a canvas convert them */
        if (!parser) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            parser = canvas.getContext('2d', { willReadFrequently: true });
        }
        if (!parser) return null;
        parser.fillStyle = '#000';
        parser.fillStyle = text;
        parser.clearRect(0, 0, 1, 1);
        parser.fillRect(0, 0, 1, 1);
        const data = parser.getImageData(0, 0, 1, 1).data;
        return data[3] ? [data[0] / 255, data[1] / 255, data[2] / 255] : null;
    }

    function readColour(host, css) {
        const probe = document.createElement('span');
        probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;transition:none';
        probe.style.color = css;
        host.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return parseColour(value);
    }

    function bodyKey() {
        const data = document.body.dataset || {};
        const style = document.body.getAttribute ? document.body.getAttribute('style') : '';
        return [data.theme, data.scheme, data.fruityMode, data.accent, style].join('|');
    }

    let cache = new Map();
    let cacheTimer = false;

    function expireCache() {
        if (cacheTimer) return;
        cacheTimer = true;
        const clear = () => { cacheTimer = false; cache = new Map(); };
        if (typeof requestAnimationFrame === 'function' && !document.hidden) requestAnimationFrame(clear);
        else setTimeout(clear, 16);
    }

    function theme(el) {
        const host = el && el.isConnected ? el : document.body;
        const key = bodyKey();
        let found = cache.get(host);
        if (!found || found.key !== key) {
            const canvas = readColour(host, 'var(--vd-mat-canvas-color, #171a21)') || [23 / 255, 26 / 255, 33 / 255];
            const accentRgb = readColour(host, 'var(--vd-accent, #5b9dff)') || [91 / 255, 157 / 255, 1];
            const accent = rgbOklch(accentRgb);
            const luminance = .2126 * linear(canvas[0]) + .7152 * linear(canvas[1]) + .0722 * linear(canvas[2]);
            /* perceived lightness (CIE L*), 0..1 */
            const lightness = luminance <= .008856 ? luminance * 9.033 : 1.16 * Math.cbrt(luminance) - .16;
            const light = lightness >= .5;
            found = {
                key,
                value: {
                    light,
                    ground: canvas.map(v => Math.round(v * 255)),
                    mine: ownColour(light, accent),
                    accentHue: accent.h,
                    accentChroma: accent.C
                }
            };
            cache.set(host, found);
            expireCache();
        }
        if (el && el.dataset) {
            const flag = found.value.light ? 'true' : 'false';
            if (el.dataset.sipLight !== flag) el.dataset.sipLight = flag;
        }
        return found.value;
    }

    const themeListeners = new Set();
    let themeObserver = null;

    function watchTheme(fn) {
        if (typeof fn !== 'function') return function () {};
        themeListeners.add(fn);
        if (!themeObserver && typeof MutationObserver === 'function') {
            themeObserver = new MutationObserver(() => {
                cache = new Map();
                themeListeners.forEach(listener => {
                    try { listener(); } catch (_) {}
                });
            });
            themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-scheme', 'data-fruity-mode', 'data-accent', 'style'] });
        }
        return function () {
            themeListeners.delete(fn);
            if (!themeListeners.size && themeObserver) {
                themeObserver.disconnect();
                themeObserver = null;
            }
        };
    }

    /* ---------- the soft wash behind a call, drawn with dither so that it has no bands and no visible end ---------- */
    function paintWash(canvas, themeValue, h) {
        if (!canvas || !themeValue) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), height = Math.round(canvas.clientHeight * dpr);
        const light = !!themeValue.light, ground = themeValue.ground;
        const id = [w, height, h, light, ground.join()].join('|');
        if (!w || !height || canvas.dataset.id === id) return;
        const g = canvas.getContext('2d');
        if (!g) return;
        canvas.dataset.id = id;
        canvas.width = w;
        canvas.height = height;
        const tint = oklchRgb(light ? .72 : .52, light ? .12 : .14, h).map(v => v * 255);
        const img = g.createImageData(w, height), d = img.data, end = height * .64;
        for (let y = 0; y < height; y++) {
            const u = Math.min(1, y / end), k = .12 * (1 - u * u * (3 - 2 * u));
            const row = [0, 1, 2].map((i) => ground[i] + (tint[i] - ground[i]) * k);
            for (let x = 0; x < w; x++) {
                /* interleaved gradient noise: one threshold per pixel, so neighbours differ by one step at most */
                let n = .06711056 * x + .00583715 * y;
                n = (52.9829189 * (n - Math.floor(n))) % 1;
                const at = (y * w + x) * 4;
                d[at] = Math.floor(row[0] + n);
                d[at + 1] = Math.floor(row[1] + n);
                d[at + 2] = Math.floor(row[2] + n);
                d[at + 3] = 255;
            }
        }
        g.putImageData(img, 0, 0);
    }

    /* ---------- motion and levels ---------- */
    function calmMotion() {
        const body = typeof document !== 'undefined' ? document.body : null;
        if (body && body.dataset && body.dataset.animations === 'false') return true;
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    /* never 0 while ringing: the filaments must not jump back between two rings */
    function ringPhase(seconds, period) {
        const x = (seconds % period) / 1.8;
        return x < 1 ? Math.max(.001, x) : .0001;
    }

    /* reduced motion: a ring tone swells and fades in place */
    function swell(seconds, period) {
        const x = (seconds % period) / 1.8;
        return .14 + (x < 1 ? .22 * Math.sin(Math.PI * x) ** 2 : 0);
    }

    const mapLevel = (x) => Math.pow(Math.max(0, Math.min(1, x * 3.2)), .75);
    const smooth = (cur, target, dt) => cur + (target - cur) * (1 - Math.exp(-dt / (target > cur ? .06 : .26)));

    /* ---------- aura renderer ---------- */
    /* All distances are CSS pixels around the portrait centre, so the canvas may have any shape.
       uR = portrait radius, uK = size factor of the corona (1 = 144 px portrait), x = distance beyond the portrait edge in
       design pixels. uMax = radius at which ring-tone light has ended, uFloor = distance below the centre at which all light
       has ended (16 px above the caller's name). */
    const FRAG = `precision highp float;
uniform vec2 uRes, uCen; uniform float uDpr, uR, uK, uTime, uTheirs, uMine, uRing, uMuted, uLight, uFade, uMax, uFloor;
uniform vec3 uTheirCol, uMineCol, uMidCol;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float bell(float x){return exp(-x*x);}
void main(){
 vec2 f=gl_FragCoord.xy; vec2 q=(f-uCen)/uDpr; float r=length(q); vec2 d=q/max(r,1e-3);
 float x=(r-uR)/uK; float px=max(x,0.); float t=uTime;
 float th=atan(d.y,d.x+1e-6);
 float mine=uMine*(1.-uMuted);
 /* colour follows the position, not the direction: a wide, curved, slowly moving transition */
 float yy=q.y/(uR*1.45)+.26*sin(q.x/uR*1.5+t*.41)+.12*sin(q.x/uR*2.7-t*.33);
 float up=smoothstep(-.95,.95,yy);                          // 1 = their half, 0 = own half
 vec3 col=up<.5?mix(uMineCol,uMidCol,smoothstep(0.,.5,up)):mix(uMidCol,uTheirCol,smoothstep(.5,1.,up));
 float alive=1.-uMuted*(1.-smoothstep(.30,.72,up));         // muted: the own half goes out
 /* the reach follows the voice of the side the light is on */
 float side=smoothstep(-.9,.9,d.y);
 float lvl=mix(mine,uTheirs,side);
 float reach=(13.+108.*lvl)*(1.-.15*smoothstep(.2,1.,-d.y));
 /* downwards the voice stays short of the name: the reach is squeezed smoothly, nothing gets cut off */
 float room=max(12.,(uFloor-uR-20.)/uK);
 float squeezed=-log(exp(-.09*reach)+exp(-.09*room))/.09+1.;
 reach=mix(reach,min(reach,squeezed),smoothstep(-.1,.75,-d.y));
 float inner=smoothstep(-9.,-1.,x);
 float a=0., hi=0., rim=0.;
 float wave=0.;
 /* Silk: three ribbons lie around the portrait. A ribbon is a pair of smooth closed curves with fine threads stretched
    between them. Where the two curves cross, the ribbon turns over and its threads gather into a bright fold. */
 float calm=uRing>0.?.62:1.;                                // while it rings the fronts speak, the silk steps back
 float wd=max(.62,.95/(uK*uDpr));                           // thread width: a hair, never thinner than the pixels can carry
 float N=floor(mix(3.,11.,smoothstep(.25,.9,uK)));
 float sum=0.; vec3 cs=vec3(0.);
 for(int i=0;i<3;i++){ float k=float(i); float dir=i==1?-1.:1.; float ph=k*2.25;
  float a1=2.*th+ph+dir*t*.46, a2=3.*th-ph*1.3-dir*t*.61, a3=th+ph*1.9+t*.29;
  float b1=2.*th+ph+2.1+dir*t*.33, b2=3.*th+ph*.8+dir*t*.52, b3=th-ph*1.1-t*.37;
  float A=.52*sin(a1)+.30*sin(a2)+.26*sin(a3), dA=1.04*cos(a1)+.90*cos(a2)+.26*cos(a3);
  float B=.50*sin(b1)+.32*sin(b2)+.28*sin(b3), dB=1.00*cos(b1)+.96*cos(b2)+.28*cos(b3);
  float rA=3.+reach*(.30+.05*k+.25*A), rB=4.+reach*(.60+.06*k+.31*B);
  float w0=rB-rA, w=abs(w0)<.5?(w0<0.?-.5:.5):w0;
  float s=(x-rA)/w, sc=clamp(s,0.,1.);
  float slope=reach*mix(.25*dA,.31*dB,sc)/max(px+uR/uK,1.);
  float lean=1./sqrt(1.+slope*slope);                       // radial distance to true distance, so threads keep their width
  float gap=abs(w)/N*lean;
  float near=abs(x-rA-w0*clamp(floor(s*N+.5),0.,N)/N)*lean;   // measured from the true curve, so nothing jumps inside a fold
  float thread=bell(near/wd)*min(3.4,max(1.,1.3*wd/gap));
  float sh=.5+.5*sin(2.*th+ph*2.3-dir*t*.38+sc*2.6);        // light wanders along the cloth
  float edgeLit=.55+.75*pow(sc,3.)+.35*pow(1.-sc,6.);
  float on=mix(.16,1.25,sh*sh*sh)*edgeLit;
  float cloth=smoothstep(-.02,.10,s)*(1.-smoothstep(.90,1.02,s))*(.05+.17*sh*sh)*smoothstep(0.,4.,abs(w));
  float aura=bell((x-mix(rA,rB,.6))/(abs(w)*.55+reach*.13+4.))*(.05+.09*lvl)*(.5+.5*sh);
  float line=thread*on*(.34+.62*lvl);
  float part=(line+cloth*(.55+.8*lvl)+aura)*(1.-.10*k);
  vec3 dye=i==1?mix(col,uMidCol,.30):i==2?mix(col,uLight>.5?col*col:vec3(1.),.14):col;
  sum+=part; cs+=dye*part; hi+=line*line*(.35+.65*lvl); rim+=line*.12;
 }
 float grain=noise(vec3(d*1.7,px*.012-t*.42));
 float halo=exp(-px/(5.+reach*.30));
 float body=1.-smoothstep(-reach*.25,reach*.92+8.,px); body*=body;
 float mist=halo*(.24+.30*lvl)+body*(.06+.24*lvl)*(.6+.8*grain);
 sum=sum*calm+mist*(uRing>0.?.8:1.); cs=cs*calm+col*mist*(uRing>0.?.8:1.);
 col=cs/max(sum,1e-4);
 a=(1.-exp(-sum*(uLight>.5?1.6:1.95)))*inner;
 hi=hi*calm*1.05+halo*halo*halo*.26*lvl;
 a*=alive;
 /* ring-tone fronts: they set out close together and spread apart, growing thinner and fainter */
 if(uRing>0.){
  a*=1.-smoothstep(uMax-26.,uMax,r);
  float span=uMax-uR-5.;
  /* every front is a loose bundle of five threads which fans out on its way */
  for(int i=0;i<3;i++){ float k=float(i); float p=uRing*1.4-k*.2; if(p<=0.||p>=1.) continue;
   float grow=(.30+1.05*p)*uK;
   float rad=uR+4.+span*pow(p,1.45);
   float in1=rad+(3.0*sin(3.*th+k*2.1+p*2.6)+2.2*sin(2.*th-k*1.3-p*1.9))*grow;
   float out1=rad+(3.+15.*p)*uK+(3.2*sin(3.*th+k*2.1+1.7+p*3.1)+2.6*sin(2.*th+k*1.9+p*2.4))*grow;
   float w0=out1-in1, w=abs(w0)<.4?(w0<0.?-.4:.4):w0;
   float s=(r-in1)/w, sc=clamp(s,0.,1.);
   float near=abs(r-in1-w0*clamp(floor(s*4.+.5),0.,4.)*.25);
   float wd=max(mix(1.05,.62,p),.85/uDpr);
   float dense=min(2.6,max(1.,1.3*wd/(abs(w)*.25)));
   float lit=.40+.60*pow(.5+.5*sin(2.*th+k*2.4+p*3.6+sc*1.4),2.);
   float fade=pow(1.-p,1.05)*(1.-.12*k)*smoothstep(0.,.16,p);
   wave+=(bell(near/wd)*dense*lit*.78+bell((r-rad-w*.5)/(abs(w)*.6+5.))*.16)*fade;
  }
  wave=min(wave*1.3*(1.-smoothstep(uMax-10.,uMax,r))*inner,1.);
 }
 /* never reach a canvas edge, never reach the name */
 vec2 e=min(f,uRes-f)/uDpr;
 float edge=smoothstep(0.,28.*uK+8.,e.x)*smoothstep(0.,28.*uK+8.,e.y)*(1.-smoothstep(92.,146.,x))*smoothstep(-uFloor,-uFloor+26.,q.y);
 vec3 c;
 if(uLight>.5){
  /* watercolour: clean pigment, a little denser where the wash dries at its rim */
  float pig=clamp(a*.86+rim*alive*inner,0.,.94);
  vec3 deep=col*col*.40+col*.58;
  vec3 tint=mix(col,deep,clamp(rim*3.+hi*.6,0.,1.));
  float wa=wave*.9;
  c=tint*pig+uTheirCol*uTheirCol*.25*wa*(1.-pig)+uTheirCol*.75*wa*(1.-pig); a=pig+wa*(1.-pig);
 } else {
  vec3 tint=mix(col,vec3(1.),clamp(hi*.42,0.,.62));
  c=tint*a; c+=mix(uTheirCol,vec3(1.),.2)*wave*(1.-a); a=a+wave*(1.-a);
 }
 float m=edge*uFade; a*=m; c*=m;
 /* independent noise for colour and coverage, so that it survives the composition with the ground */
 if(a>.001){ float n1=hash(vec3(f,1.))-.5, n2=hash(vec3(f.yx,7.))-.5; a=clamp(a+n1/255.,0.,1.); c=max(c+n2/255.,0.); }
 gl_FragColor=vec4(min(c,vec3(a)),a);
}`;

    const UNIFORMS = ['uRes', 'uCen', 'uDpr', 'uR', 'uK', 'uTime', 'uTheirs', 'uMine', 'uRing', 'uMuted', 'uLight', 'uFade', 'uMax', 'uFloor', 'uTheirCol', 'uMineCol', 'uMidCol'];
    const FAR = 9999;
    const SILVER = [.7, .72, .76];

    const loseContext = gl => {
        const ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
    };

    /* A linked program with one full-screen triangle, or null: the caller then draws the fallback. */
    function setUp(gl) {
        const shader = (type, source) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, source);
            gl.compileShader(s);
            return s;
        };
        const prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
        gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        const uniforms = {};
        for (const name of UNIFORMS) uniforms[name] = gl.getUniformLocation(prog, name);
        return uniforms;
    }

    class Aura {
        /* opts.name: element (or a function returning it) the light must stay above; opts.max: fixed end radius of
           ring light beyond the portrait; opts.scale: supersampling of small auras. */
        constructor(box, opts) {
            this.box = box;
            this.opts = opts || {};
            this.gl = null;
            this.fb = null;
            this.dead = false;
            this.canvas = document.createElement('canvas');
            this.canvas.setAttribute('aria-hidden', 'true');
            box.insertBefore(this.canvas, box.firstChild);
            let gl = null;
            try {
                gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false, antialias: false });
            } catch (_) {
                gl = null;
            }
            if (!gl) return;
            const uniforms = setUp(gl);
            if (!uniforms) {
                loseContext(gl);
                return;
            }
            this.u = uniforms;
            this.gl = gl;
            /* a lost context is not waited for: the soft fallback takes over */
            this.onLost = () => { this.gl = null; };
            this.canvas.addEventListener('webglcontextlost', this.onLost);
        }

        nameElement() {
            const name = this.opts.name;
            return typeof name === 'function' ? name() : name || null;
        }

        /* Where the portrait sits inside the canvas, in CSS pixels, and how far the light may go. */
        geometry(ringing) {
            const portrait = this.box.querySelector('.sip-av');
            if (!portrait) return null;
            const c = this.canvas.getBoundingClientRect(), a = portrait.getBoundingClientRect();
            const R = a.width / 2, x = a.left + R - c.left, y = a.top + R - c.top;
            let floor = FAR;
            const name = this.nameElement();
            if (name) {
                const n = name.getBoundingClientRect(), d = n.top - 16 - (a.top + R);
                if (d > R * .9) floor = d;
            }
            const max = !ringing ? FAR : this.opts.max ? R + this.opts.max : Math.min(floor, R + 100);
            return { w: c.width, h: c.height, x, y, R, K: Math.max(.14, Math.min(1.1, R / 72)), floor, max };
        }

        /* Without WebGL: a blurred two-colour halo whose size follows the voices, and three soft ring fronts. */
        fallback(o) {
            const a = this.box.querySelector('.sip-av');
            if (!a) return;
            if (!this.fb) {
                this.fb = document.createElement('div');
                this.fb.className = 'sip-fb';
                this.fb.setAttribute('aria-hidden', 'true');
                this.fb.innerHTML = '<i></i><b></b><b></b><b></b>';
                this.box.insertBefore(this.fb, this.box.firstChild);
                this.canvas.style.display = 'none';
            }
            const R = a.offsetWidth / 2, K = Math.max(.14, Math.min(1.1, R / 72));
            const name = this.nameElement();
            let floor = FAR;
            if (name) {
                const d = name.getBoundingClientRect().top - 16 - (a.getBoundingClientRect().top + R);
                if (d > R * .9) floor = d;
            }
            const theirsLevel = Number(o.theirs) || 0, mineLevel = Number(o.mine) || 0, muted = Number(o.muted) || 0;
            const max = this.opts.max ? R + this.opts.max : Math.min(floor, R + 100);
            const size = 2 * Math.min(o.ringing ? max - 8 : floor + 8, R + (o.ringing ? 40 : 30 + 70 * Math.max(theirsLevel, mineLevel * (1 - muted))) * K);
            const rgb = (c, al) => 'rgba(' + (c || SILVER).map((v) => Math.round(v * 255)).join(',') + ',' + al.toFixed(3) + ')';
            const top = rgb(o.theirCol, .35 + .6 * theirsLevel), mid = rgb(o.midCol, .3), bot = rgb(o.mineCol, (.35 + .6 * mineLevel) * (1 - muted));
            this.fb.style.opacity = o.fade === undefined ? 1 : o.fade;
            const halo = this.fb.firstChild;
            Object.assign(halo.style, { width: size + 'px', height: size + 'px', background: 'conic-gradient(' + top + ', ' + top + ' 45deg, ' + mid + ' 92deg, ' + bot + ' 140deg, ' + bot + ' 220deg, ' + mid + ' 268deg, ' + top + ' 315deg)' });
            Array.from(this.fb.querySelectorAll('b')).forEach((ring, i) => {
                const p = o.ring * 1.4 - i * .2;
                if (!o.ring || p <= 0 || p >= 1) { ring.style.opacity = 0; return; }
                const d = 2 * (R + 4 + (max - R - 5) * p ** 1.65);
                Object.assign(ring.style, { width: d + 'px', height: d + 'px', opacity: ((1 - p) ** 1.1 * (1 - .18 * i) * Math.min(1, p / .22)).toFixed(3), borderWidth: (3.4 - 2.2 * p) + 'px', borderColor: rgb(o.theirCol, .85), borderRadius: (49 + i) + '% ' + (51 - i) + '% 50% 50% / 50% ' + (49 + i) + '% ' + (51 - i) + '% 50%' });
            });
        }

        draw(o) {
            if (this.dead || !o) return;
            if (!this.gl) {
                this.fallback(o);
                return;
            }
            const gl = this.gl, g = this.geometry(o.ringing);
            if (!g || !g.w || !g.R) return;
            const dpr = Math.min(2, window.devicePixelRatio || 1) * (this.opts.scale || 1), w = Math.round(g.w * dpr), h = Math.round(g.h * dpr);
            if (this.canvas.width !== w || this.canvas.height !== h) {
                this.canvas.width = w;
                this.canvas.height = h;
            }
            gl.viewport(0, 0, w, h);
            const u = this.u;
            gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uCen, g.x * dpr, h - g.y * dpr); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uR, g.R); gl.uniform1f(u.uK, g.K);
            gl.uniform1f(u.uTime, o.time || 0); gl.uniform1f(u.uTheirs, o.theirs || 0); gl.uniform1f(u.uMine, o.mine || 0);
            gl.uniform1f(u.uRing, o.ring || 0); gl.uniform1f(u.uMuted, o.muted || 0); gl.uniform1f(u.uLight, o.light ? 1 : 0); gl.uniform1f(u.uFade, o.fade === undefined ? 1 : o.fade);
            gl.uniform1f(u.uMax, g.max); gl.uniform1f(u.uFloor, g.floor);
            gl.uniform3fv(u.uTheirCol, o.theirCol || SILVER); gl.uniform3fv(u.uMineCol, o.mineCol || SILVER); gl.uniform3fv(u.uMidCol, o.midCol || SILVER);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        destroy() {
            if (this.dead) return;
            this.dead = true;
            if (this.onLost) this.canvas.removeEventListener('webglcontextlost', this.onLost);
            if (this.gl) loseContext(this.gl);
            this.gl = null;
            this.canvas.remove();
            if (this.fb) this.fb.remove();
            this.fb = null;
        }
    }

    window.SipPhoneLook = {
        icon, avatar, hue, auraHue, oklchRgb, theme, watchTheme, theirs, middle, paintWash,
        calmMotion, ringPhase, swell, mapLevel, smooth, Aura
    };
})();
