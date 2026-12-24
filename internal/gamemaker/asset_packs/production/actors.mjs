import { Canvas, ink, white, ramp, steel, gold, ice, wood, ruby, leather, jade, night, tau, sin, cos, round, max, min, abs } from './pixels.mjs';

const skin = ramp('742d32 bf5439 ef8854 ffc284 ffe3b5');
const moss = ramp('243024 4a6521 80ac2b c1dd47 f8f792');
const hair = ramp('59173b a12528 dc3416 ff6d13 ffca42');

function face(g, kind, x, y, back, profile, blink, wave) {
    const knight = kind === 'knight', goblin = kind === 'goblin', robot = kind === 'service_robot';
    const p = goblin ? moss : skin;
    if (knight) {
        g.poly(ice[1],x+1,y-6,x-3,y-11,x-9,y-11+wave,x-13,y-6+wave,x-8,y-7+wave,x-6,y-5);
        g.line(x-9,y-10+wave,x-4,y-10,ice[4]);
        g.line(x-11,y-8+wave,x-8,y-9+wave,ice[3]);
        g.box(x-2,y-9,4,3,gold[3]);
    }
    if (goblin) {
        for (const d of [-1,1]) {
            if (d === 1 && profile) continue;
            g.poly(moss[3],x+d*5,y-2,x+d*13,y-5,x+d*10,y+1,x+d*5,y+4);
            g.line(x+d*7,y,x+d*11,y-3,moss[1]);
            g.line(x+d*6,y-2,x+d*12,y-5,moss[4]);
            g.dot(x+d*10,y+1,gold[4]);
        }
    }
    g.jewel(x,y,8,8,knight || robot ? steel : goblin ? moss : hair);
    if (robot || knight) {
        const shift = profile ? 2 : 0;
        g.panel(x-7,y-1,15,7,steel);
        g.box(x-6,y-1,13,2,steel[2]);
        g.line(x-1,y-7,x-1,y-3,steel[5]);
        if (back) {
            if (knight) {
                g.line(x-6,y-2,x+6,y-2,gold[3]);
                g.line(x,y-7,x,y+5,steel[2]);
                g.line(x-1,y-7,x-1,y-1,white);
                for (const d of [-1,1]) {
                    g.line(x+d*2,y+4,x+d*6,y+2,steel[5]);
                    g.dot(x+d*5,y-2,gold[5]);
                }
            } else {
                g.panel(x-4,y,9,5,night);
                g.box(x-2,y+2,5,1,ice[4]);
            }
        } else {
            g.box(x-6+shift*2,y-2,13-shift*2,5,ink);
            g.line(x-6+shift*2,y-3,x+6,y-3,steel[5]);
            g.line(x-5+shift*2,y+2,x+6,y+2,steel[1]);
            for (const d of [-1,1]) {
                g.box(x+shift+d*3-1,y-1,3,2,ice[3]);
                g.dot(x+shift+d*3,y-1,white);
            }
            if (knight) {
                for (let i=-2; i<=2; i+=2) g.line(x+shift+i,y+3,x+shift+i,y+5,steel[1]);
                g.line(x+shift,y-7,x+shift,y-2,gold[4]);
                g.line(x+shift+1,y-6,x+shift+1,y-3,gold[2]);
            } else g.line(x-2+shift,y+4,x+2+shift,y+4,ice[1]);
        }
        g.jewel(x-7,y+1,2,3,knight ? gold : ice);
        return;
    }
    if (!back) {
        g.oval(x+(profile ? 3 : 0),y+2,profile ? 5 : 6,5,p[2]);
        g.oval(x+(profile ? 4 : 0),y+2,profile ? 4 : 5,4,p[4]);
        g.line(x,y+5,x+4,y+5,p[3]);
        if (goblin) {
            g.box(x+(profile ? 3 : -1),y+2,profile ? 7 : 4,2,moss[3]);
            g.line(x+(profile ? 1 : -4),y+5,x+(profile ? 7 : 4),y+5,ink);
            g.box(x+3,y+4,1,2,white);
            if (!profile) g.box(x-3,y+4,1,2,white);
        }
        for (const d of profile ? [1] : [-1,1]) {
            const ex = x + d * (profile ? 4 : 3);
            g.line(ex-2,y,ex+1,y-(goblin ? 1 : 0),ink);
            if (!blink) {
                g.box(ex-1,y+1,3,3,goblin ? gold[4] : white);
                g.box(ex,y+1,2,3,ink);
                g.dot(ex,y+3,goblin ? ruby[3] : jade[3]);
            }
        }
    }
    if (goblin) {
        g.line(x-4,y-5,x,y-7,moss[5]);
        g.box(x-2,y-9,4,2,ruby[3]);
        g.line(x-2,y-8,x-6,y-9,ruby[2]);
    } else {
        const tail = back ? x-2 : x-7;
        g.poly(hair[2],tail,y-4,tail-5,y-7,tail-9,y-4,tail-10+wave,y+3,tail-13+wave,y+7,tail-6+wave,y+6,tail-3,y);
        g.line(tail-7,y-4,tail-9+wave,y+3,hair[4]);
        g.line(tail-4,y-4,tail-6+wave,y+4,hair[3]);
        g.line(tail-6,y-4,tail-7,y-1,hair[5]);
        g.line(tail-6+wave,y+3,tail-8+wave,y+5,hair[4]);
        g.line(x-6,y-4,x-2,y-7,hair[4]);
        g.line(tail-8+wave,y+3,tail-11+wave,y+6,hair[3]);
        g.jewel(tail-1,y-4,2,2,gold);
        g.line(x-4,y-5,x+3,y-6,hair[5]);
        if (!back) {
            g.poly(hair[3],x-6,y-3,x+7,y-4,x+8,y-1,x+4,y-2,x+1,y+1,x+1,y-2,x-3,y+1,x-5,y+6);
            g.line(x-5,y-3,x-3,y-4,hair[4]);
            g.line(x+3,y-4,x+1,y-2,hair[5]);
            g.line(x-4,y,x-5,y+4,hair[4]);
        }
    }
}

function weapon(g, kind, x, y, angle, reach, shooting, power) {
    const dx = cos(angle), dy = sin(angle);
    const at = (u, v=0) => [round(x+dx*u-dy*v),round(y+dy*u+dx*v)];
    const tip = at(reach);
    if (kind === 'ranger' && shooting) {
        const a = at(-3,-11), b = at(-3,11);
        const mid = at(-3-power);
        g.line(...a,...mid,white); g.line(...b,...mid,white);
        for (const sign of [-1,1]) {
            g.bone(...at(-3,sign*10), ...at(2,sign*5),1,wood);
            g.line(...at(2,sign*5),x,y,gold[4]);
        }
        if (power) {
            g.line(...mid,...at(10),leather[4]);
            g.poly(white,...at(8,-1),...at(11),...at(8,1));
        }
    } else if (kind === 'goblin') {
        g.bone(x,y,...tip,2,wood);
        g.bone(...at(reach-5),...tip,4,wood);
        for (const u of [reach-5,reach-2]) g.line(...at(u,-3),...at(u,3),steel[3]);
    } else if (kind === 'service_robot') {
        g.panel(x-3,y-3,10,7,steel);g.panel(x+4,y-2,5,5,ice);
        if (power > 0) {
            g.line(x+9,y,x+15,y,ice[3]);
            g.box(x+10,y-1,4,2,white);
        }
    } else {
        g.poly(steel[2],...at(1,-2),...at(reach-4,-2),...tip,...at(reach-4,2),...at(1,2));
        g.line(...at(1,-1),...tip,steel[5]);
        g.line(...at(2),...at(reach-3),ice[4]);
        g.line(...at(0,-4),...at(0,4),gold[4]);
        g.line(...at(1,-3),...at(1,3),gold[2]);
        g.jewel(x,y,2,2,gold);
    }
}

export function actor(asset, i, count) {
    const g = new Canvas(), {action, entity:kind, direction, view} = asset;
    const top = view === 'top', climb = action.startsWith('climb'), rope = action === 'climb_rope';
    const back = direction === 'up' || climb, profile = !back && direction !== 'down';
    const walk = ['move','walk','run'].includes(action), run = action === 'run';
    const hurt = action === 'hurt', attack = action === 'attack', jump = action === 'jump';
    const knight = kind === 'knight', goblin = kind === 'goblin', robot = kind === 'service_robot';
    const p = knight || robot ? steel : goblin ? leather : jade, trim = knight || robot ? ice : goblin ? ruby : jade;
    const a = i * tau / count, phase = i / (count-1), swing = cos(a);
    const fall = action === 'death' ? min(1,phase*1.35) : 0;
    const flinch = hurt ? sin((.25+.75*phase)*Math.PI) : 0;
    const bob = walk ? round(cos(a*2)) : action==='idle' ? round(.65*cos(a)) : 0;
    const wind = round(sin(a)*(walk ? 2 : 1));
    const dy = jump ? [2,-1,-4,-4,-1,2][i] : 0;
    const steps = top || robot ? 7 : 8;
    const strike = attack ? round(phase*7) : 0;
    const thrust = [0,-1,-1,0,2,3,2,0][strike];
    g.x=32;g.y=top ? 53 : 59;g.flip=direction==='left';
    const hx = round(-flinch*4 + (profile ? thrust : 0) - 6*fall);
    const hy = -steps-7+round(fall*10)+dy+bob+(goblin ? round(3*(1-fall)) : 0);
    const chestX = hx+(run ? 3 : goblin ? 2 : 0), chestY = hy-(goblin ? 9 : 12)+round(9*fall);
    const headX = chestX + (profile ? 1 : 0) - round(4*fall);
    const headY = chestY - (goblin ? 8 : 9) + round(5*fall);
    const gear = knight || robot ? steel : leather;
    if (knight || kind==='ranger') {
        const end = back ? -6 : -13 - (walk ? 4 : 0);
        if (profile && walk) {
            g.poly(trim[1],chestX-4,chestY-1,hx+end-3,hy+wind-3,hx+end,hy+wind,hx+end-4,hy+wind+3,hx-2,hy+2);
            g.poly(trim[3],chestX-4,chestY,hx+end-2,hy+wind-2,hx+end+5,hy+wind,hx-3,hy);
            g.line(hx+end+1,hy+wind-2,hx-5,hy-8,trim[4]);
        }
        g.poly(trim[1],chestX-4,chestY-1,chestX+4,chestY, hx+3,hy+3, hx+end,hy+4+wind,hx+end+3,hy+wind);
        g.poly(trim[3],chestX-4,chestY,chestX+1,chestY+4,hx-6,hy+1,hx+end+2,hy+2+wind);
        g.line(chestX-4,chestY+1,hx+end+3,hy+wind,trim[4]);
    }
    function leg(d) {
        const stride = walk ? d*swing*(run ? 10 : 7) : climb ? d*2 : d*4;
        const lift = walk ? max(0,-d*sin(a))*(run ? 8 : 5) : climb ? 5+d*4*swing :
            jump ? sin(phase*Math.PI)*(d>0 ? 9 : 4) : 0;
        const fx = round((profile ? stride : d*4)*(1-fall)+fall*(15+3*d));
        const fy = round(-3 - lift + min(0,dy) - (top && !profile && walk ? (back ? -1 : 1)*d*3*swing : 0) - fall*(d+1));
        const kx = round((fx+hx)/2+(profile ? 2+lift*.36 : d*2)), ky = round((fy+hy)/2-lift*.45);
        g.bone(hx+d*2,hy,kx,ky,3,d<0 ? night : p);
        g.bone(kx,ky,fx,fy,2,d<0 ? night : gear);
        g.panel(fx-2,fy,profile ? 8 : 6,4,d<0 ? night : gear);
        g.box(fx-2,fy+2,profile ? 6 : 4,1,d<0 ? night[2] : gear[3]);
        if (d===1 || !profile) g.line(kx-2,ky,kx+2,ky,knight ? gold[4] : gear[4]);
    }
    function arm(d) {
        const sx=chestX+d*5, sy=chestY+2;
        let x=sx+d*2, y=sy+8;
        if (climb) { x=d*(rope ? 3 : 11);y=sy-12+round(9*d*swing); }
        else if (profile) {
            x=chestX + (d>0 ? 8 : -5) - round(walk ? d*swing*(run?7:4) : 0);
            y=sy+5+round(walk ? d*sin(a)*2 : 0);
        } else if (walk) y-=round(d*3*swing);
        if (attack && d===1) {
            x=chestX+(profile ? [6,4,2,5,10,10,8,6][strike] : knight ? [9,11,12,12,10,7,5,6][strike] : 8);
            y=sy+(profile ? [4,0,-6,-5,0,4,6,5][strike] : (back?-1:1)*(7+thrust));
            if (kind==='ranger' && top && profile) { x=chestX+10; y=sy+2; }
            if (robot) {x=chestX+9;y=sy+3;}
        }
        if (fall) {x=round(sx+fall*(d===1?10:4));y=round(sy+(1-fall)*6);}
        const elbow=round((x+sx)/2 + (climb ? d*(rope ? 7 : 5) : profile ? -3 : d*2));
        g.bone(sx,sy,elbow,round((sy+y)/2)+2,3,p);
        g.bone(elbow,round((sy+y)/2)+2,x,y,2,gear);
        if (knight || robot) g.jewel(sx,sy,4,4,steel);
        if (d===1 && !climb && !fall && (profile || attack)) {
            const arc = knight ? [.48,.3,.2,.6,1.05,1.57,2.1,2.35][strike] : Math.PI/2;
            const angle = profile ? (top && kind==='ranger' ? 0 :
                attack ? [-.6,-1.25,-1.9,-1.1,-.28,.25,.5,-.35][strike] : -.58) : back ? -arc : arc;
            weapon(g,kind,x,y,angle,attack && profile && kind==='ranger' ? 12 : 13,
                top && kind==='ranger', attack && strike<5 ? (strike===0 ? 3 : 7) : 0);
        }
        g.jewel(x,y,2,2,goblin ? moss : gear);
        if (climb) g.line(x-1,y-1,x+1,y-1,knight ? steel[5] : skin[4]);
    }
    if (profile) arm(-1);
    leg(-1);leg(1);
    if (!profile && !climb) {arm(-1);if (back && !attack) arm(1);}
    if (rope) {arm(-1);arm(1);}
    g.poly(p[1],chestX-6,chestY,chestX+6,chestY,hx+5,hy,hx+7,hy+3,hx-7,hy+3,hx-5,hy);
    g.poly(p[3],chestX-5,chestY,chestX+5,chestY,hx+3,hy+1,hx-5,hy+1);
    g.line(chestX-4,chestY+2,hx-4,hy,p[4]);
    g.line(chestX+4,chestY+2,hx-4,hy-1,leather[1]);
    g.line(chestX+4,chestY+3,hx-3,hy-1,leather[4]);
    g.box(hx-5,hy-2,11,3,leather[1]);g.box(hx-1,hy-2,4,3,gold[3]);g.box(hx,hy-1,2,1,ink);
    g.box(chestX-5,chestY,11,3,trim[2]);g.line(chestX-5,chestY,chestX+5,chestY,trim[4]);
    if (back && !goblin && !robot) {
        g.poly(trim[2],chestX-5,chestY,chestX+5,chestY,hx+6,hy+2,hx-6,hy+2);
        g.line(hx-4,hy,hx+4,hy,gold[3]); g.jewel(chestX,chestY+5,2,2,gold);
        for (const d of [-1,1]) {
            g.line(chestX+d*2,chestY+2,hx+d*5,hy-2,trim[3]);
            g.line(hx+d*2,hy-1,hx+d*4,hy-5,trim[1]);
        }
        if (knight) {
            g.line(chestX-3,chestY+5,chestX,chestY+8,gold[4]);
            g.line(chestX+3,chestY+5,chestX,chestY+8,gold[4]);
            g.line(chestX,chestY+4,chestX,chestY+10,gold[5]);
        } else {
            g.line(chestX-4,chestY+3,hx+4,hy-1,leather[1]);
            g.line(chestX-3,chestY+3,hx+4,hy-2,leather[4]);
            g.dot(chestX,chestY+6,gold[5]);
        }
    }
    face(g,kind,headX,headY,back,profile,hurt || fall>.3,wind);
    if (climb && !rope) {arm(-1);arm(1);}
    else if (!back || attack) arm(1);
    g.outline();
    return g;
}
