// Surface patterns in tile coordinates. A two-metre tile spans 128 by 64 pixels.
// Use the same coordinates on adjacent cells and across the four camera angles.
const themes = {
    grass: '254930 376437 51833d 69a43c 82bf40 a6d954 c9ed71',
    snow: '465d82 668cac 94b5cf b9d8e6 d6ecf5 effbff ffffff',
    sand: '8d4a39 b0663f c37e47 e8a95e f6c677 ffdc8c fff3bf',
    metal:'24283d 363b59 434e6c 596988 798da6 aabfd2 e2faff',
    soil: '402332 643534 824932 9f5c39 b87948 d19860 f6c37a',
    rock: '27253a 363851 494e62 636980 848ca3 acb3bb d6def1',
    water:'111e4f 163479 144e94 1277bc 14a9cb 4ee0de cafff9',
    lava: '3d1c34 7b2030 c9321f fb5312 ff8f19 ffd237 fff590',
    road: '161e32 262f48 394358 51586a 726f6d f9c246 ffffce'
};
const hash = (x, z) => ((Math.imul(x,2531011) ^ Math.imul(z,237733)) * 16807 >>> 8) % 97;
const {floor, abs, sin, cos, min, max} = Math;

export function terrainBrush(id, palette) {
    const [,material,...rest] = id.split('-'), shape=rest.join('-');
    const theme = ({river:'water',canal:'water',waterfall:'water',cobble:'rock',path:'sand'})[material] || material;
    if (!themes[theme]) return;
    const base=palette.length;
    palette.push(...themes[theme].split(' ').map(hex => [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16))));
    // Avoid painting trim, railings, locks or the shoreline like the ground.
    const match = palette.map(([r,g,b])=>theme!=='water'||(b>r*1.25 && g>r*1.3));
    return (value,x,y,z) => {
        if (!match[value]) return value;
        const u=floor((x+1)*32),v=floor((z+1)*32),h=floor(y*32);
        const coarse=hash(u>>2,v>>2),fine=hash(u>>1,v>>1);
        const face=(value-2)%6;
        let tone=face<3?1:face<4?3:4;
        if (theme==='water') {
            const ripple=sin(x*15+z*2)+cos(z*24-x*4)+sin(z*13);
            tone=(shape==='deep'?2:shape==='shallow'?4:3) + (ripple>1?1:ripple<-.9?-1:0);
            if(ripple>2.42||fine>94&&coarse<9)tone=6;
            if(h>1)tone=3+(u+floor(3*sin(y*6)))%3;
        } else if (theme==='lava') {
            const vein=abs(sin(x*9+sin(z*8)*1.6)+cos(7*z+x)+sin(15*z)*.6);
            tone=h< -1?1:vein<.17?6:vein<.4?5:vein<.7?4:vein<1.3?3:2;
            if (fine<7 && vein>1) tone--;
        } else if (['path','cobble','road'].includes(material)) {
            const cross = shape==='cross', corner=shape==='corner';
            const along = (corner||shape==='end' ? v>=32:true);
            const across = cross || (corner||shape==='t-junction') && u>=32;
            const onPath = (along && abs(u-32)<22) || (across && abs(v-32)<22);
            const stripe = (along && abs(u-32)<2) || (across && abs(v-32)<2);
            if (h< -1) tone=1;
            else if (!onPath) tone=1+(coarse%2);
            else if (material==='road') tone=(stripe && ((u+v)%16<10)||shape==='end' && abs(v-33)<2)?5:fine>90?3:2;
            else if (material==='cobble') {
                const edge=(u+(v>>3)*5)%11===0||v%8===0;
                tone=edge?2:3+hash(floor((u+(v>>3)*5)/11),v>>3)%3;
            } else tone=coarse<14?3:fine>86?5:4;
        } else if (theme==='metal') {
            const edge=u%32===0||v%32===0;
            if(edge)tone=1;
            else if(u%32===1||v%32===1)tone=5;
            else if(u%32===4&&v%32===4)tone=6;
        } else {
            if (theme==='grass' && h< -3) tone=1+(coarse%2);
            if (coarse<19)tone--;
            if (fine>90||theme==='snow')tone++;
            if (theme==='grass' && fine<3)tone=6;
            if (theme==='sand' && floor(sin(x*6)+z*25)%9===0)tone++;
            if (theme==='rock' && (floor(2*cos(z*5)+u)%19===0||v%17===0))tone--;
        }
        return base+max(0,min(6,tone));
    };
}
