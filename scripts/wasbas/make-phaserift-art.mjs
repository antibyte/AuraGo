// Phase Rift • original orbital backdrops. Chromium rasterizes the illustration
// offline. Each glTF contains one unlit camera card with an embedded texture.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.AURAGO_PLAYWRIGHT || '../../browser_automation_sidecar/node_modules/playwright-core');
const assets = new URL('../../internal/wasbas/examples/phaserift/assets/', import.meta.url);

function illustrate(scene) {
    const cover = scene === 'cover';
    const night = scene === 'umbra';
    const canvas = document.createElement('canvas');
    const ratio = cover ? 1.5 : 1;
    canvas.width = 1280 * ratio;
    canvas.height = 720 * ratio;
    const c = canvas.getContext('2d');
    c.scale(ratio, ratio);
    let seed = 39115;
    function roll() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    function ramp(g, colors) {
        colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
        return g;
    }
    function linear(x, y, x1, y1, ...cols) {
        return ramp(c.createLinearGradient(x, y, x1, y1), cols);
    }
    function disk(x, y, r, color) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(x, y, r, 0, 2 * Math.PI);
        c.fill();
    }
    function light(x, y, w, h, color) {
        c.save();
        c.translate(x, y);
        c.scale(w, h);
        disk(0, 0, 1, ramp(c.createRadialGradient(0, 0, 0, 0, 0, 1), [color, color.slice(0, 7) + '00']));
        c.restore();
    }
    const aurora = night ? '#00cfff' : '#ff5735';
    const pale = night ? '#adfff8' : '#ffdf85';
    const x = cover ? 920 : 640, y = cover ? 244 : 231, r = cover ? 188 : 111;
    c.fillStyle = linear(0, -20, 0, cover ? 600 : 355, '#030621', '#131642', night ? '#28217a' : '#4c216e',
        night ? '#0c93d7' : '#ef4469', pale);
    c.fillRect(0, 0, 1280, 720);
    c.globalCompositeOperation = 'lighter';
    light(x, y + 100, 520, 390, aurora + '7e');
    // Filaments and stars in two dust bands.
    for (let i = 0; i < 2500; i++) {
        const a = roll() * 1280;
        const b = (cover ? 600 : 365) - a * 0.41 + 32 * Math.sin(a / 138) + (roll() + roll() + roll() - 1.5) * 144;
        const w = 3 + roll() ** 3 * 82;
        light(a, b, w, w * 0.62, i % 2 ? '#4899ff0e' : '#dc43ff0d');
    }
    for (let i = 0; i < 1990; i++) {
        const a = roll() * 1280, b = roll() * 550, power = roll() ** 10;
        c.globalAlpha = roll() * 0.7 + 0.18;
        disk(a, b, 0.24 + power * 0.84, '#efffff');
        if (power > 0.89) {
            light(a, b, 9, 8, '#3694ffd0');
            light(a, b, 8, 0.58, '#ffffff');
            light(a, b, 0.58, 5, '#ffffff');
        }
    }
    c.globalAlpha = 1;
    // Backlit planet. Offset the atmosphere towards the bright limb.
    for (const [k, color] of [[1.63, aurora], [1.22, aurora], [1.06, pale], [1.024, '#ffffec']]) {
        disk(x, y, r * k, ramp(c.createRadialGradient(x, y, r - 1, x, y, r * k), [color, color + '00']));
    }
    c.globalCompositeOperation = 'source-over';
    disk(x, y, r, linear(x, y - r, x, y + r, '#030521', '#0b0c2c', '#211346', night ? '#2850a9' : '#882248'));
    c.save();
    c.clip();
    for (let i = 0; i < 190; i++) {
        const v = roll() * r * 2 - r;
        c.fillStyle = i % 2 ? '#71d5ff09' : '#140e340e';
        c.fillRect(x - r + roll() * r, y + v, r * 2, roll() ** 4 * 3);
    }
    c.restore();
    for (let i = 0; i < 7; i++) {
        c.beginPath();
        c.arc(x, y, r + 0.23 * i, 0, Math.PI * 2);
        c.strokeStyle = i === 0 ? '#fffcec' : pale + '55';
        c.stroke();
    }
    c.globalCompositeOperation = 'lighter';
    c.save();
    c.translate(x, y);
    c.rotate(-0.31);
    for (let i = 0; i < 72; i++) {
        const radius = r * (1.25 + 0.26 * roll() + (i % 5 === 0 ? 0.2 : 0));
        c.strokeStyle = (i % 3 === 0 ? '#bcbaff' : pale) + (i % 13 ? '17' : '90');
        c.lineWidth = i % 3 ? 0.5 : 1.8;
        c.beginPath();
        c.ellipse(0, 0, radius * 1.32, radius * 0.087, 0, -0.5, Math.PI + 0.46);
        c.stroke();
    }
    c.restore();
    light(x - r * 0.91, y + r * 0.414, 180, 5, pale);
    light(x - r * 0.91, y + r * 0.414, 63, 47, aurora);
    light(x - r * 0.91, y + r * 0.414, 36, 28, pale);
    for (let i = 0; i < 90; i++) {
        const a = roll() * 1380, b = roll() * (cover ? 590 : 310);
        if (Math.hypot(a - x, b - y) < r * 1.07) continue;
        const len = 17 + 210 * roll() ** 4;
        c.strokeStyle = linear(a, b, a - len, b + len * 0.34, '#b8eeffcc', '#9979ff00');
        c.lineWidth = roll() * 1.3;
        c.beginPath(); c.moveTo(a, b); c.lineTo(a - len, b + len * 0.34); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    // Successive layers of fractured, rim-lit basalt. Leave a saddle over the runway.
    for (let j = 0; j < 5; j++) {
        const base = (cover ? 471 : 311) + j * 23;
        const face = (night ? ['#5346a5','#333699','#192066'] : ['#bd3961','#802858','#38174e'])[j] || '#101236';
        c.fillStyle = face;
        c.fillRect(0, base, 1280, 730 - base);
        for (let a = -160; a < 1320;) {
            const h = (0.25 + roll() * 0.75) * (37 + Math.min(Math.abs(a - x), 480) * (cover ? 0.22 : 0.32));
            const w = 12 + roll() * 69, dir = a > x ? 1 : -1;
            const top = a + w * 0.52 + dir * 0.27 * h;
            c.beginPath(); c.moveTo(a - 32, base + 3); c.lineTo(top, base - h);
            c.lineTo(a + w + 35, base + 3); c.fillStyle = face; c.fill();
            c.fillStyle = j > 2 ? '#070920' : '#110c3766';
            c.beginPath(); c.moveTo(a + w * 0.5, base + 3); c.lineTo(top, base - h);
            c.lineTo(a + w * 0.5 + dir * (w * 0.5 + 35), base + 3); c.fill();
            c.strokeStyle = j < 2 ? pale + '92' : aurora + '77';
            c.beginPath(); c.moveTo(top, base - h); c.lineTo(a + w * 0.5 - dir * (w * 0.5 + 32), base + 3); c.stroke();
            a += w;
        }
        light(x, base, 522, 62, aurora + '66');
    }
    c.fillStyle = linear(0, cover ? 389 : 280, 0, cover ? 710 : 510, '#04051a00','#04051abd','#03051a');
    c.fillRect(0, 0, 1280, 720);
    if (cover) {
        c.fillStyle = linear(320, 0, 805, 0, '#03041ad4','#040621ab','#04052100');
        c.fillRect(0, 0, 1280, 720);
        drawLogo();
    }

    // Bespoke slanted display lettering. Counters are punched out with even-odd fills.
    function drawLogo() {
        const glyphs = {
            P:'M0 0H82L98 16V54L82 70H30V100H0ZM30 22V47H64L68 43V26L64 22Z',
            H:'M0 0H30V37H68V0H98V100H68V62H30V100H0Z',
            A:'M0 100V18L18 0H80L98 18V100H68V71H30V100ZM30 48H68V28L62 22H36L30 28Z',
            S:'M98 0L91 23H33L29 27V34L33 38H83L98 53V84L82 100H0L7 77H64L68 73V65L64 61H15L0 46V16L16 0Z',
            E:'M0 0H98L92 23H30V39H86L81 60H30V77H98L92 100H0Z',
            R:'M0 0H78L94 16V50L78 66H72L95 100H60L39 66H28V100H0ZM28 22V45H62L66 41V26L62 22Z',
            I:'M0 0H31V100H0Z',
            F:'M0 0H96L90 24H30V43H84L78 66H30V100H0Z',
            T:'M0 0H97L91 24H59V100H29V24H0Z',
        };
        function word(text, a, b, scale, colors) {
            c.save(); c.translate(a, b); c.transform(scale, 0, -0.26 * scale, scale, 0, 0);
            for (const ch of text) {
                const p = new Path2D(glyphs[ch]);
                c.save();
                c.translate(0, 5); c.fillStyle = '#0a0626'; c.fill(p, 'evenodd');
                c.translate(0, -2); c.fillStyle = colors[2]; c.fill(p, 'evenodd');
                c.translate(0, -3); c.fillStyle = linear(0, 0, 0, 100, ...colors); c.fill(p, 'evenodd');
                c.clip(p, 'evenodd');
                c.fillStyle = '#ffffff73'; c.fillRect(0, 0, 100, 1.5);
                c.fillStyle = '#09092990'; c.fillRect(0, 72, 100, 1.4);
                for (let j = 0; j < 5; j++) c.fillRect(0, 83 + j * 3.9, 100, 0.5 + j * 0.19);
                c.restore();
                c.translate(ch === 'I' ? 39 : 105, 0);
            }
            c.restore();
        }
        word('PHASE', 119, 164, 1.01, ['#ffffff','#ebffff','#6cdcff']);
        word('RIFT', 89, 279, 1.46, ['#fff6b0','#ffae40','#ff3556']);
        c.fillStyle = '#ff523b';
        c.beginPath();c.moveTo(509, 398);c.lineTo(638, 386);c.lineTo(504, 422);c.fill();
        c.globalCompositeOperation = 'lighter';
        light(309, 273, 253, 2.8, '#ffb68f');
        light(309, 273, 22, 16, '#ffe4b2');
    }
    return canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}

// Starling interceptor. Coordinates run aft to nose, with the wings along Z.
// Single vertex-coloured mesh, including engine vanes and livery.
function starling(tri) {
    const ink = 0x090f29, shadow = 0x172450, steel = 0x304671, blue = 0x7f9ec6;
    const ice = 0xc3eeff, white = 0xffffff, ember = 0xff4512, gold = 0xffbc28;
    const cyan = 0x00dfff, teal = 0x0288bb;
    function quad(a, b, d, e, col) { tri(a,b,d,col); tri(a,d,e,col); }
    // Six-sided cross-sections, with a bright chamfer and a shaded keel.
    function hull(sections, offset, skin) {
        let last;
        for (const [x, y, w, h] of sections) {
            const rim = [[-0.58,1],[0.58,1],[1,0.3],[0.8,-0.75],[0,-1],[-0.8,-0.75],[-1,0.3]]
                .map(([z, v]) => [x,y + v*h,offset + w*z]);
            if (last) for (let k = 0; k < rim.length; k++) {
                const j = (k + 1) % rim.length;
                quad(last[k],rim[k],rim[j],last[j],skin[k]);
            }
            for (let i=1; i<rim.length-1; i++) tri(rim[0],rim[i],rim[i+1],ink);
            last = rim;
        }
    }
    const skin = [blue,ice,steel,ink,ink,shadow,blue];
    hull([[-3.4,0,0.58,0.46],[-1,0,0.9,0.71],[2,0,0.73,0.63],[3.3,0,0.52,0.39],[6,0.19,0.01,0.01]],0,skin);
    // Cockpit sill, amber frame and faceted canopy.
    hull([[-0.3,0.58,0.48,0.05],[0.8,0.6,0.65,0.25],[2,0.58,0.59,0.17],[3.85,0.34,0.08,0.04]],0,
        [gold,ember,ink,ink,ink,shadow,gold]);
    hull([[-0.24,0.72,0.45,0],[0.82,0.79,0.54,0.53],[1.76,0.75,0.51,0.46],[3.37,0.49,0.18,0.04]],0,
        [teal,0x125385,ink,ink,ink,shadow,cyan]);
    tri([0.82,1.34,0.29],[1.66,1.25,0.32],[2.5,0.91,0.26],ice);
    tri([0.82,1.34,0.29],[0.92,1.34,-0.26],[1.95,1.19,0.22],cyan);
    quad([0.77,1.34,0.32],[0.84,1.34,0.32],[0.91,0.91,0.565],[0.77,0.91,0.565],shadow);
    for (const s of [-1,1]) {
        function pt(x,y,z){ return [x,y,s*z]; }
        // Swept blade and the narrow leading edge.
        const root=pt(2.2,0.15,0.5), tip=pt(-4.3,-0.3,5.08), heel=pt(-2.66,-0.22,3.54), aft=pt(-3.4,0,0.56);
        tri(root,tip,aft,blue);
        tri(heel,aft,tip,steel);
        tri(root,tip,pt(0.9,0.24,0.75),white);
        tri(pt(-0.2,0.08,1.4),tip,aft,ice);
        tri(pt(-0.7,0.09,1.45),pt(-3.6,-0.19,3.86),aft,shadow);
        quad(pt(-2.13,-0.09,2.1),pt(-3.6,-0.2,4.0),pt(-2.72,-0.14,3.15),pt(-1.3,0.03,1.94),ember);
        tri(tip,pt(-3.49,-0.17,4.18),pt(-3,-0.12,4.22),ember);
        hull([[-4.5,-0.32,0.08,0.1],[-3.67,-0.23,0.11,0.12],[-2.2,-0.15,0.005,0.01]],s*4.68,skin);
        // Engine rails, armoured intakes and canards.
        hull([[-4,0,0.34,0.48],[-2.2,0.15,0.6,0.69],[-0.65,0.17,0.58,0.62],[0.26,0.09,0.47,0.43],[3.2,0.04,0.03,0.05]],s*1.25,skin);
        hull([[-3.12,0.26,0.38,0.37],[-2,0.26,0.54,0.69],[-0.42,0.24,0.42,0.57],[0.25,0.16,0.29,0.32]],s*1.25,
            [ember,gold,ember,ink,ink,ember,gold]);
        hull([[-4.28,0,0.33,0.39],[-3.95,0,0.41,0.49],[-3.48,0.05,0.4,0.52]],s*1.25,
            [steel,blue,shadow,ink,ink,ink,steel]);
        for (let j=0;j<5;j++) {
            const a=-3.85+j*0.23;
            quad(pt(a,0.26,1.7),pt(a+0.12,0.28,1.72),pt(a-0.02,-0.02,1.74),pt(a-0.15,-0.02,1.72),ink);
        }
        // Scimitar tail fins with gold tips.
        const high=pt(-4.25,2.05,2), rear=pt(-3.65,0.51,1.33), fore=pt(-1,0.9,1.32);
        tri(high,rear,fore,steel);
        tri(high,rear,pt(-3.79,2.09,2.03),ice);
        tri(high,fore,pt(-3.72,2.09,2.03),white);
        tri(pt(-4.25,2.06,2.02),pt(-3.7,2.13,2.04),pt(-3.1,1.8,1.9),ember);
        tri(pt(3.2,0.31,0.37),pt(1.42,0.21,1.97),pt(1.93,0.39,0.45),ice);
        tri(pt(1.42,0.21,1.97),pt(1.77,0.24,1.7),pt(1.81,0.19,1.35),ember);
        tri(pt(5.96,0.2,0.04),pt(3.07,0.42,0.52),pt(2.4,0.19,0.71),ember);
        // Stripes on the upper surface and trim along the outside edge.
        for (let j = 0; j < 3; j++) {
            const z = 2.44 + j * 0.19;
            quad(pt(-1.32-j*0.25,0.12,z),pt(-1.8-j*0.25,0.12,z),
                pt(-1.93-j*0.25,0.12,z+0.12),pt(-1.45-j*0.25,0.12,z+0.12),ink);
        }
        tri(pt(-3.52,-0.05,4.43),pt(-3.18,0.06,3.8),pt(-1.68,0.14,2.77),ember);
        quad(pt(-2.51,0.91,1.04),pt(-1.44,1.03,1.04),pt(-1.44,1.03,1.44),pt(-2.51,0.91,1.44),ink);
        for (let j=0;j<4;j++) {
            const a=-2.46+j*0.24, y=0.93+j*0.027;
            quad(pt(a,y,1.09),pt(a+0.095,y+0.01,1.09),pt(a+0.095,y+0.01,1.38),pt(a,y,1.38),cyan);
        }
        // Nested ion jets tapered along the thrust axis.
        for (let j=0;j<3;j++) {
            const col=[teal,cyan,white][j], len=[7.45,6.52,5.74][j], radius=0.32-0.055*j;
            for (let n=0;n<10;n++){
                const v=i=>pt(-4.27-i*0.002,Math.sin(i*Math.PI/5)*radius,1.25+Math.cos(i*Math.PI/5)*radius);
                tri(v(n),v(n+1),pt(-len,0,1.25+s*j*0.08),col);
            }
        }
    }
}

function mesh(texture) {
    const positions=[], colors=[], uv=[];
    function tri(a,b,d,color) {
        for(const p of [a,b,d]){
            positions.push(...p);
            if (!texture) colors.push(...[16,8,0].map(n=>Math.round(255*(((color>>n)&255)/255)**2.2)),255);
            else uv.push(p[0]+0.5,0.5-p[1]);
        }
    }
    if (!texture) starling(tri);
    else {
        const a=[-0.5,-0.5,0], b=[0.5,-0.5,0], d=[0.5,0.5,0], e=[-0.5,0.5,0];
        tri(a,b,d); tri(a,d,e);
    }
    const data=[], views=[], accessors=[];
    function part(bytes){
        const byteOffset=data.reduce((n,b)=>n+b.length,0);
        data.push(bytes,Buffer.alloc((-bytes.length)&3));
        return views.push({buffer:0,byteOffset,byteLength:bytes.length})-1;
    }
    function floats(src) { return Buffer.from(new Float32Array(src).buffer); }
    const count=positions.length/3, ext='KHR_materials_unlit';
    accessors.push({bufferView:part(floats(positions)),componentType:5126,count,type:'VEC3',
        min:[0,1,2].map(n=>Math.min(...positions.filter((v,i)=>i%3===n))),
        max:[0,1,2].map(n=>Math.max(...positions.filter((v,i)=>i%3===n)))});
    const pbr={metallicFactor:0,roughnessFactor:1};
    const material={doubleSided:true,extensions:{[ext]:{}},pbrMetallicRoughness:pbr};
    const attributes={POSITION:0};
    const gltf={asset:{version:'2.0',generator:'WasBas / Phase Rift'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
        extensionsUsed:[ext],materials:[material],bufferViews:views,accessors,meshes:[{primitives:[{attributes,material:0}]}]};
    if (texture) {
        attributes.TEXCOORD_0=1;
        accessors.push({bufferView:part(floats(uv)),componentType:5126,count,type:'VEC2'});
        gltf.images=[{bufferView:part(texture),mimeType:'image/jpeg'}];
        gltf.textures=[{source:0}];
        pbr.baseColorTexture={index:0};
    } else {
        attributes.COLOR_0=1;
        accessors.push({bufferView:part(Buffer.from(colors)),componentType:5121,normalized:true,count,type:'VEC4'});
    }
    const bin=Buffer.concat(data);
    gltf.buffers=[{byteLength:bin.length}];
    const raw=Buffer.from(JSON.stringify(gltf)),json=Buffer.concat([raw,Buffer.alloc((-raw.length)&3,32)]);
    const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
    return Buffer.concat([Buffer.from('glTF'),u32(2),u32(28+json.length+bin.length),u32(json.length),Buffer.from('JSON'),json,u32(bin.length),Buffer.from('BIN\0'),bin]);
}

const browser=await chromium.launch({channel:'chrome',headless:true});
try {
    const page=await browser.newPage();
    mkdirSync(assets,{recursive:true});
    for (const name of ['cover','dawn','umbra','starling']) {
        const tex=name==='starling'?null:Buffer.from(await page.evaluate(illustrate,name),'base64');
        const buf=mesh(tex);
        if (buf.length>512*1024) throw Error(name+' exceeds the gallery file limit');
        writeFileSync(new URL(name+'.glb',assets),buf);
        console.log(name,buf.length);
    }
} finally { await browser.close(); }
