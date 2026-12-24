// Colours in source code, without a browser: which pieces of a text are one, and how a new colour is written the way the old
// one was. Reads hex, rgb(), hsl(), hwb() and the names of CSS. lab(), lch(), oklab(), oklch() and color() are recognised,
// the page paints them itself; a new colour for them is written as hex.
//
//   isColor('rgb(1 2 3 / 50%)'); isColorName('tomato')          whether the whole text is a colour
//   parseColor('#7aa2f7')                                       { r, g, b, alpha }, 0 to 255 and 0 to 1, or null
//   toHex(color)                                                '#7aa2f7', what the picker of the browser wants
//   writeColor('hsl(210 50% 40% / .5)', '#ff8800')              the new colour in the notation of the old one, with its alpha
//   isColorKey('stopColor')                                     a property or attribute that holds a colour
//   lineColors('$accent: #7aa2f7;')                             [{ from, to }] in a line of a language without a parser
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioColorModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    // Name and value of each colour CSS knows, six digits each.
    const NAMES = new Map(('aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 '
        + 'blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e '
        + 'coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b '
        + 'darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 '
        + 'darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f '
        + 'darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff '
        + 'firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 '
        + 'gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 '
        + 'khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 '
        + 'lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a '
        + 'lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 '
        + 'lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 '
        + 'mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc '
        + 'mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 '
        + 'oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 '
        + 'paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 '
        + 'purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 '
        + 'seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 '
        + 'snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee '
        + 'wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32').match(/\S+ \S+/g).map(pair => pair.split(' ')));

    const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
    const CALL = /^(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(\s*([^()]*?)\s*\)$/i;
    const NUMBER = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(%|deg|rad|grad|turn)?$/i;
    const KEY = /(?:colou?r|background|fill|stroke|tint|shadow|border|outline)$/i;
    const TURN = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };

    const clamp = (value, most) => Math.max(0, Math.min(most, value));
    const round = (value, digits = 0) => String(Number(value.toFixed(digits)));

    function isColorName(text) {
        return NAMES.has(text.toLowerCase());
    }

    function isColor(text) {
        if (HEX.test(text)) return true;
        const call = CALL.exec(text);
        if (!call || !/\d/.test(call[2])) return false;
        return /^(?:rgb|hsl|hwb)$/i.test(call[1]) ? !!parseColor(text) : true;
    }

    // "borderColor", "stop-color", "--accent-color", "background": what is assigned to them can be a name.
    function isColorKey(key) {
        return KEY.test(key);
    }

    function numberOf(part, whole) {
        const match = NUMBER.exec(part);
        if (!match) return /^none$/i.test(part) ? 0 : NaN;
        const unit = (match[2] || '').toLowerCase();
        if (unit === '%') return Number(match[1]) / 100 * whole;
        return unit ? NaN : Number(match[1]);
    }

    function angleOf(part) {
        const match = NUMBER.exec(part);
        if (!match || match[2] === '%') return /^none$/i.test(part) ? 0 : NaN;
        return ((Number(match[1]) * TURN[(match[2] || 'deg').toLowerCase()]) % 360 + 360) % 360;
    }

    // Hue in degrees, the others from 0 to 1.
    function hslToRgb(hue, saturation, light) {
        const part = shift => {
            const at = (shift + hue / 30) % 12;
            return 255 * (light - saturation * Math.min(light, 1 - light) * Math.max(-1, Math.min(at - 3, 9 - at, 1)));
        };
        return { r: part(0), g: part(8), b: part(4) };
    }

    function rgbToHsl({ r, g, b }) {
        const [red, green, blue] = [r / 255, g / 255, b / 255];
        const most = Math.max(red, green, blue);
        const least = Math.min(red, green, blue);
        const span = most - least;
        const light = (most + least) / 2;
        let hue = 0;
        if (span) hue = most === red ? ((green - blue) / span + 6) % 6 : most === green ? (blue - red) / span + 2 : (red - green) / span + 4;
        return { hue: hue * 60, saturation: span ? span / (1 - Math.abs(2 * light - 1)) : 0, light, white: least, black: 1 - most };
    }

    function parseHex(text) {
        const digits = text.length < 6 ? [...text.slice(1)].map(digit => digit + digit).join('') : text.slice(1);
        const at = index => parseInt(digits.slice(index, index + 2), 16);
        return { r: at(0), g: at(2), b: at(4), alpha: digits.length > 6 ? at(6) / 255 : 1 };
    }

    // The three values and the alpha of a call, as they are written.
    function partsOf(inside) {
        const [values, alpha, ...rest] = inside.split('/').map(part => part.trim());
        const parts = values.split(/\s*,\s*|\s+/).filter(Boolean);
        if (rest.length || (alpha === undefined ? parts.length !== 3 && parts.length !== 4 : parts.length !== 3)) return null;
        return { values: parts.slice(0, 3), alpha: alpha === undefined ? parts[3] : alpha };
    }

    function parseColor(text) {
        if (HEX.test(text)) return parseHex(text);
        if (isColorName(text)) return parseHex('#' + NAMES.get(text.toLowerCase()));
        const call = CALL.exec(text);
        const parts = call && partsOf(call[2]);
        if (!parts) return null;
        const [first, second, third] = parts.values;
        const alpha = parts.alpha === undefined ? 1 : clamp(numberOf(parts.alpha, 1), 1);
        let color = null;
        const name = call[1].toLowerCase();
        if (name === 'rgb') color = { r: numberOf(first, 255), g: numberOf(second, 255), b: numberOf(third, 255) };
        else if (name === 'hsl' || name === 'hwb') {
            // Without a sign both are per cent as well.
            const [one, two] = [second, third].map(part => clamp(numberOf(part.replace(/%$/, ''), 1) / 100, 1));
            if (name === 'hsl') color = hslToRgb(angleOf(first), one, two);
            else {
                const sum = Math.max(1, one + two);
                const pure = hslToRgb(angleOf(first), 1, 0.5);
                const mix = value => value * (1 - one / sum - two / sum) + 255 * one / sum;
                color = { r: mix(pure.r), g: mix(pure.g), b: mix(pure.b) };
            }
        }
        if (!color || [color.r, color.g, color.b, alpha].some(Number.isNaN)) return null;
        return { r: Math.round(clamp(color.r, 255)), g: Math.round(clamp(color.g, 255)), b: Math.round(clamp(color.b, 255)), alpha };
    }

    function toHex({ r, g, b }) {
        return '#' + [r, g, b].map(value => value.toString(16).padStart(2, '0')).join('');
    }

    function writeHex(old, hex) {
        const digits = old.slice(1);
        const short = digits.length < 5;
        const alpha = short ? digits[3] || '' : digits.slice(6);
        const canBeShort = short && /^#(.)\1(.)\2(.)\3$/.test(hex);
        const text = canBeShort ? '#' + hex[1] + hex[3] + hex[5] + alpha : hex + (short && alpha ? alpha + alpha : alpha);
        return /[A-F]/.test(digits) && !/[a-f]/.test(digits) ? text.toUpperCase() : text;
    }

    function writeColor(old, hex) {
        if (HEX.test(old)) return writeHex(old, hex);
        const call = CALL.exec(old);
        const parts = call && partsOf(call[2]);
        const name = call && call[1].toLowerCase();
        if (!parts || !['rgb', 'hsl', 'hwb'].includes(name)) {
            const alpha = call && /\/\s*(\S+)$/.exec(call[2]); // No other notation can take it along as it is.
            const value = alpha ? Math.round(clamp(numberOf(alpha[1], 1), 1) * 255) : 255;
            return value < 255 ? hex + value.toString(16).padStart(2, '0') : hex;
        }
        const color = parseHex(hex);
        const { hue, saturation, light, white, black } = rgbToHsl(color);
        const [first, second] = parts.values;
        let values;
        if (name === 'rgb') values = [color.r, color.g, color.b].map(value => (first.endsWith('%') ? round(value / 2.55, 1) + '%' : String(value)));
        else {
            const sign = second.endsWith('%') ? '%' : '';
            const pair = name === 'hsl' ? [saturation, light] : [white, black];
            values = [round(hue) + (/deg$/i.test(first) ? 'deg' : ''), ...pair.map(value => round(value * 100, 1) + sign)];
        }
        const head = old.slice(0, old.indexOf('(') + 1);
        const comma = /,/.test(call[2]) ? /,\s/.test(call[2]) ? ', ' : ',' : ' ';
        const alpha = parts.alpha === undefined ? '' : (call[2].includes('/') ? ' / ' : comma) + parts.alpha;
        return head + values.join(comma) + alpha + ')';
    }

    // For SCSS and its relatives. A colour is a value: it stands behind the colon of a property, or in what a mixin or a
    // function gets, not in a selector, a comment or an address.
    function lineColors(text) {
        const blank = match => (/^["'u#]/.test(match) ? 'x' : ' ').repeat(match.length);
        const code = text.replace(/\/\*.*?(?:\*\/|$)|(?<!:)\/\/.*|url\([^)]*\)|#\{[^}]*\}|(["']).*?\1/g, blank);
        if (/^\s*\*/.test(code)) return [];
        const call = /@(?:include|return)\b/.exec(code);
        const start = call ? call.index : code.indexOf(':', code.lastIndexOf('{') + 1);
        if (start < 0) return [];
        const pattern = /#[\da-f]{3,8}(?![\w-])|(?<![\w-])(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\([^()]*\)|(?<![\w$@.#-])[a-z]{3,20}(?![\w(-])/gi;
        pattern.lastIndex = start;
        const found = [];
        for (let match = pattern.exec(code); match; match = pattern.exec(code)) {
            if (isColor(match[0]) || isColorName(match[0])) found.push({ from: match.index, to: match.index + match[0].length });
        }
        return found;
    }

    return { isColor, isColorName, isColorKey, parseColor, toHex, writeColor, lineColors, names: [...NAMES.keys()] };
});
