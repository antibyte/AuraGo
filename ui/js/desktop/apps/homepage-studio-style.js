/* CSS for the extended design keys of Homepage Studio: fonts, weight, effects,
   gradients, glass, hover and entrance motion, image masks and filters, edge
   shapes, sticky and burger navigation, shapes. Pure text generation.

   The output is part of the saved file format (parse() compares re-serialized
   bytes), so everything here is deterministic: fixed strings and integers only,
   no float formatting, no iteration over unordered data. Never emit a custom
   property, class or identifier that the secret scanner reads as a credential
   word followed by a colon or equals sign. */
(function () {
    'use strict';

    const limits = { weight: [300, 900], opacity: [10, 100], angle: [0, 360], minH: [0, 1200], trackEm: [-10, 60] };
    const choices = {
        elevation: ['none', 'soft', 'medium', 'strong'],
        hover: ['none', 'lift', 'grow', 'glow', 'dim'],
        enter: ['none', 'fade', 'up', 'left', 'right', 'zoom'],
        filter: ['none', 'gray', 'sepia', 'warm', 'contrast', 'soft'],
        mask: ['none', 'circle', 'arch', 'blob', 'hexagon'],
        edgeShape: ['none', 'slant', 'curve', 'wave'],
        menu: ['wrap', 'burger']
    };
    const bools = ['caps', 'glass', 'sticky'];
    const colors = ['fill2'];

    const EASE = '.25s cubic-bezier(.2,.7,.2,1)';
    const itemTypes = ['heading', 'text', 'quote', 'list', 'steps', 'button', 'divider', 'image', 'gallery',
        'feature', 'price', 'stat', 'faq', 'contact', 'banner', 'shape', 'icon'];
    const pictureTypes = ['hero', 'split', 'image', 'gallery'];
    const textual = ['font', 'weight', 'caps', 'trackEm'];
    const effects = ['opacity', 'elevation', 'fill2', 'angle', 'glass', 'hover', 'enter'];

    // Which new keys may appear where. context: 'section' (top level), 'item' (free section item), 'column'.
    function allowed(type, context) {
        if (type === 'space' || !['section', 'item', 'column'].includes(context)) return new Set();
        if (type === 'shape') return new Set(['opacity', 'elevation', 'fill2', 'angle', 'hover', 'enter']);
        if (type === 'icon' || type === 'divider') return new Set(['opacity', 'hover', 'enter']);
        if (context !== 'section' && !itemTypes.includes(type)) return new Set();
        const set = new Set(textual.concat(effects));
        if (pictureTypes.includes(type)) { set.add('filter'); set.add('mask'); }
        if (type === 'free') set.delete('hover');
        if (context === 'section') {
            if (type === 'nav') { set.add('sticky'); set.add('menu'); }
            else if (type !== 'footer') {
                set.add('edgeShape');
                if (type !== 'free') set.add('minH');
            }
        }
        return set;
    }

    // Hundredths of an em as a fixed literal: 15 gives .15em, 150 gives 1.5em.
    const em = v => {
        const a = Math.abs(v), whole = Math.floor(a / 100), part = a % 100;
        const frac = part ? '.' + (part < 10 ? '0' + part : String(part)).replace(/0$/, '') : '';
        return (v < 0 ? '-' : '') + (whole || part ? (whole || '') : '0') + frac + 'em';
    };
    const encode = text => encodeURIComponent(text).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    const svgURL = (viewBox, body, ratio) => 'url("data:image/svg+xml,' + encode("<svg xmlns='http://www.w3.org/2000/svg' viewBox='" + viewBox + "'" +
        (ratio ? " preserveAspectRatio='none'" : '') + ">" + body + '</svg>') + '")';
    const stroke = "fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'";
    const masks = {
        blob: () => svgURL('0 0 200 200', "<path d='M100 10C140 5 185 35 190 80C196 130 160 190 105 192C55 194 8 160 10 105C12 55 55 14 100 10Z'/>", true),
        wave: () => svgURL('0 0 1200 120', "<path d='M0 60C150 0 300 0 450 60S750 120 900 60S1050 0 1200 60V120H0Z'/>", true),
        burger: () => svgURL('0 0 24 24', '<path ' + stroke + " d='M4 6h16M4 12h16M4 18h16'/>"),
        close: () => svgURL('0 0 24 24', '<path ' + stroke + " d='M18 6 6 18M6 6l12 12'/>")
    };
    function maskURL(name) { return masks[name] ? masks[name]() : ''; }

    const poly = points => 'clip-path:polygon(' + points + ')';
    const shapes = {
        rect: 'border-radius:var(--corner,0)',
        ellipse: 'border-radius:50%',
        triangle: poly('50% 0,100% 100%,0 100%'),
        diamond: poly('50% 0,100% 50%,50% 100%,0 50%'),
        star: poly('50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%'),
        arrow: poly('0 35%,60% 35%,60% 15%,100% 50%,60% 85%,60% 65%,0 65%'),
        line: 'border-radius:999px'
    };
    function shapeCSS(kind) {
        if (shapes[kind]) return shapes[kind];
        if (kind === 'blob' || kind === 'wave') {
            const url = maskURL(kind);
            return '-webkit-mask:' + url + ' center/100% 100% no-repeat;mask:' + url + ' center/100% 100% no-repeat';
        }
        return '';
    }

    // Integer percent 0..100 as a literal factor: 50 -> .5, 2 -> .02, 100 -> 1.
    const factor = n => n <= 0 ? '0' : n >= 100 ? '1' : '.' + String(n).padStart(2, '0').replace(/0$/, '');
    const int = (v, fallback) => Number.isFinite(Number(v)) ? Math.round(Number(v)) : fallback;
    const rim = 'inset 0 0 0 1px color-mix(in srgb,currentColor 14%,transparent)';
    const elevations = {
        soft: '0 1px 2px rgb(0 0 0/6%),0 4px 14px rgb(0 0 0/7%)',
        medium: '0 1px 2px rgb(0 0 0/6%),0 6px 12px rgb(0 0 0/7%),0 16px 34px rgb(0 0 0/10%)',
        strong: '0 2px 4px rgb(0 0 0/8%),0 10px 20px rgb(0 0 0/9%),0 26px 56px rgb(0 0 0/16%),0 48px 96px rgb(0 0 0/10%)'
    };
    const nextLevel = { none: 'medium', soft: 'medium', medium: 'strong', strong: 'strong' };
    const glow = '0 0 0 1px color-mix(in srgb,var(--accent) 40%,transparent),0 10px 36px color-mix(in srgb,var(--accent) 45%,transparent)';
    const shadow = (level, glass) => [elevations[level], glass ? rim : ''].filter(Boolean).join(',');

    // Bottom edge of a section: an irregular polygon that never changes the layout box.
    // 49 points over the width (k/48), x in tenths of a percent. Heights are the raised share of --edge in
    // permille; the crest never reaches 100 % so the next section always starts at or above the highest point.
    const WAVE = [500, 624, 740, 839, 916, 964, 980, 964, 916, 839, 740, 624, 500, 376, 260, 161, 84, 36, 20, 36, 84, 161, 260, 376];
    const tenths = t => t % 10 ? Math.floor(t / 10) + '.' + (t % 10) : String(t / 10);
    const permille = p => p <= 0 ? '0' : p >= 1000 ? '1' : '.' + String(p).padStart(3, '0').replace(/0+$/, '');
    function edgePolygon(shape) {
        if (shape === 'slant') return 'polygon(0 0,100% 0,100% 100%,0 calc(100% - var(--edge)))';
        const rows = [];
        for (let k = 48; k >= 0; k--) {
            const p = shape === 'curve' ? Math.round((k - 24) * (k - 24) * 1000 / 576) : WAVE[k % 24];
            const x = k === 48 ? '100%' : k === 0 ? '0' : tenths(Math.round(k * 1000 / 48)) + '%';
            rows.push(x + ' calc(100% - var(--edge)*' + permille(Math.min(p, 1000)) + ')');
        }
        return 'polygon(0 0,100% 0,' + rows.join(',') + ')';
    }

    const filters = {
        gray: 'grayscale(1)',
        sepia: 'sepia(.85)',
        warm: 'sepia(.35) saturate(1.25) hue-rotate(-12deg)',
        contrast: 'contrast(1.2) saturate(1.1)',
        soft: 'brightness(1.05) contrast(.92) saturate(.9)'
    };
    const keyframes = {
        fade: 'from{opacity:0}',
        up: 'from{opacity:0;translate:0 36px}',
        left: 'from{opacity:0;translate:-48px 0}',
        right: 'from{opacity:0;translate:48px 0}',
        zoom: 'from{opacity:0;scale:.92}'
    };

    function blockCSS(b, sel, ctx) {
        const c = ctx || {}, edit = !!c.edit, fonts = c.fonts || [];
        const cc = c.cssColor || (v => /^@/.test(v) ? 'var(--' + v.slice(1) + ')' : v);
        let css = '';
        if (b && b.type === 'shape') {
            const decl = shapeCSS(b.kind || 'rect');
            if (decl) css += sel.part + '{' + decl + '}';
        }
        const d = b && b.design;
        if (!d) return css;
        const part = sel.part, inner = sel.inner;
        const text = inner + ' :is(h1,h2,h3,p,li,blockquote,summary,strong,.number,figcaption,cite,.eyebrow,.cta)';
        // A button inside a free section paints its own background (the part is only its frame).
        const box = b.type === 'button' && b.f ? inner + ' .cta' : part;
        const both = box === part ? part : part + ',' + box;
        const level = d.elevation && elevations[d.elevation] ? d.elevation : 'none';
        const glass = !!d.glass;
        const edged = !!d.edgeShape && d.edgeShape !== 'none';
        const path = typeof c.path === 'string' ? c.path : '';
        const topLevel = path ? !path.includes('.') : !b.f;
        const index = path ? parseInt(path, 10) : NaN;

        if (d.font != null && fonts[d.font]) css += part + ',' + part + ' :is(h1,h2,h3,.cta,.eyebrow,summary,blockquote,cite,.number){font-family:' + fonts[d.font] + '}';
        if (d.weight) css += text + '{font-weight:' + int(d.weight, 400) + '}';
        if (d.caps) css += text + '{text-transform:uppercase' + (d.tracking == null && d.trackEm == null ? ';letter-spacing:.06em' : '') + '}';
        if (d.trackEm != null && d.tracking == null) css += text + '{letter-spacing:' + em(int(d.trackEm, 0)) + '}';
        if (d.minH) css += part + '{min-height:' + int(d.minH, 0) + 'px;display:flex;flex-direction:column;justify-content:center}' + inner + '{width:100%}';
        if (d.opacity != null && d.opacity < 100) css += part + '{opacity:' + factor(int(d.opacity, 100)) + '}';

        if (d.fill2) {
            const from = b.bg ? cc(b.bg) : 'var(--accent)';
            css += box + '{background:linear-gradient(' + int(d.angle == null ? 135 : d.angle, 135) + 'deg,' + from + ',' + cc(d.fill2) + ')!important}';
        }
        if (glass) {
            const tint = b.bg ? cc(b.bg) : 'var(--paper)';
            css += box + '{' + (d.fill2 ? '' : 'background:color-mix(in srgb,' + tint + ' 58%,transparent)!important;') +
                '-webkit-backdrop-filter:blur(16px) saturate(1.5);backdrop-filter:blur(16px) saturate(1.5)}';
        }
        if (level !== 'none' || glass) css += box + '{box-shadow:' + shadow(level, glass) + (level !== 'none' && !b.f && !edged ? ';z-index:1' : '') + '}';

        const picture = inner + ' :is(img,.art)';
        if (d.filter && filters[d.filter]) css += picture + '{filter:' + filters[d.filter] + '}';
        if (d.mask === 'circle') css += picture + '{clip-path:circle(closest-side at 50% 50%)}';
        else if (d.mask === 'arch') css += picture + '{border-radius:999px 999px 0 0}';
        else if (d.mask === 'hexagon') css += picture + '{' + poly('25% 3.4%,75% 3.4%,100% 50%,75% 96.6%,25% 96.6%,0 50%') + '}';
        else if (d.mask === 'blob') css += picture + '{-webkit-mask:' + maskURL('blob') + ' center/100% 100% no-repeat;mask:' + maskURL('blob') + ' center/100% 100% no-repeat}';

        if (edged) {
            // The cut reveals the next section: keep content clear of it and overlap that section.
            const z = Number.isFinite(index) ? Math.max(1, 40 - index) : 40;
            css += part + '{--edge:clamp(24px,5cqw,64px);z-index:' + z + ';clip-path:' + edgePolygon(d.edgeShape) + '}' +
                part + ':not(:last-child){padding-bottom:var(--edge);margin-bottom:calc(var(--edge)*-1)}';
        }

        if (d.menu === 'burger') {
            css += '@container website (width <= 640px){' + inner + ' .line>.links{display:none}' + inner + ' .burger{display:block}}';
        }
        if (edit) return css;

        if (d.sticky) css += part + '{position:sticky;top:0;z-index:50' + (b.bg ? '' : ';background:var(--paper)') + '}';
        if (d.enter && keyframes[d.enter]) {
            css += '@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference){' + (topLevel ? inner : part) +
                '{animation-name:hs-' + d.enter + ';animation-duration:1ms;animation-timing-function:cubic-bezier(.2,.7,.2,1);' +
                'animation-fill-mode:backwards;animation-timeline:view();animation-range:entry 5% entry 60%}}}';
        }
        if (d.hover && d.hover !== 'none') {
            const lift = shadow(nextLevel[level], glass);
            const effect = { lift: part + ':hover{translate:0 -6px}' + box + ':hover{box-shadow:' + lift + '}',
                grow: part + ':hover{scale:1.04}',
                glow: box + ':hover{box-shadow:' + glow + (glass ? ',' + rim : '') + '}',
                dim: part + ':hover{opacity:.72}' }[d.hover];
            const ease = 'translate ' + EASE + ',scale ' + EASE + ',opacity ' + EASE + ',box-shadow ' + EASE;
            css += '@media (hover:hover){' + effect + '}' +
                '@media (hover:hover) and (prefers-reduced-motion:no-preference){' + both + '{transition:' + ease + '}}';
        }
        return css;
    }

    // Rules shared by every block that uses a feature. flags: {burger, enter}.
    function globalCSS(flags) {
        const f = flags || {};
        let css = '';
        if (f.burger) {
            css += '.sheet .nav .burger{display:none}' +
                '.sheet .nav .burger summary{list-style:none;display:flex;align-items:center;justify-content:center;width:44px;height:44px;margin:-6px -10px -6px 0;border-radius:var(--corner,8px);cursor:pointer;-webkit-tap-highlight-color:transparent}' +
                '.sheet .nav .burger summary::-webkit-details-marker{display:none}' +
                '.sheet .nav .burger summary:focus-visible{outline:2px solid currentColor;outline-offset:2px}' +
                '.sheet .nav .burger .glyph{display:block;width:24px;height:24px;background:currentColor;--m:' + maskURL('burger') +
                ';-webkit-mask:var(--m) center/contain no-repeat;mask:var(--m) center/contain no-repeat}' +
                '.sheet .nav .burger[open] .glyph{--m:' + maskURL('close') + '}' +
                '.sheet .nav .burger>.links{position:absolute;left:0;right:0;top:100%;z-index:70;flex-direction:column;align-items:stretch;flex-wrap:nowrap;gap:0;padding:6px 5cqw 20px;' +
                'background:var(--paper);color:var(--ink);border-top:1px solid color-mix(in srgb,var(--ink) 10%,transparent);box-shadow:0 18px 32px rgb(0 0 0/12%),0 4px 10px rgb(0 0 0/6%)}' +
                '.sheet .nav .burger>.links a{display:flex;align-items:center;min-height:48px;padding:0 4px;font-size:1em;border-bottom:1px solid color-mix(in srgb,var(--ink) 10%,transparent)}' +
                '.sheet .nav .burger>.links .cta{justify-content:center;margin-top:14px;border-bottom:0;border-radius:var(--corner,8px)}' +
                '@media (prefers-reduced-motion:no-preference){.sheet .nav .burger[open]>.links{animation:hs-sheet .22s cubic-bezier(.2,.7,.2,1)}@keyframes hs-sheet{from{opacity:0;translate:0 -8px}}}';
        }
        if (f.enter) {
            css += '.sheet{overflow-x:clip}@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference){' +
                Object.keys(keyframes).map(name => '@keyframes hs-' + name + '{' + keyframes[name] + '}').join('') + '}}';
        }
        return css;
    }

    window.HomepageStudioStyle = { limits, choices, bools, colors, fontKey: 'font', allowed, blockCSS, globalCSS, shapeCSS, maskURL };
})();
