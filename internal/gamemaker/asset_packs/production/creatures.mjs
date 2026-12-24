import { Canvas, ink, white, ramp, steel, gold, ice, wood, ruby, leather, jade, grape, night, tau, sin, cos, round, max, abs } from './pixels.mjs';

const fur = ramp('2a2241 413859 5b6086 9198af d8e4ed');
const tusk = ramp('744430 a46a52 d39174 f7d5a5 fffbe1');
const jelly = ramp('144031 14852d 58c81c a4fa2c edffa0');
const amber = ramp('64253a a43e23 f06b1c ffb52c ffe999');

function slime(g, s) {
    const {a, attack, fall, hurt, walk, back, profile} = s;
    const pulse = round(sin(a)*(walk ? 3 : 1));
    const r = 17 + pulse - round(4*attack) + round(5*fall);
    const h = 12 - pulse - round(3*hurt) - round(10*fall);
    const x = round(attack*11);
    g.oval(0,-2,r+2,2,jelly[1]);
    for (let j=-h; j<=h; j++) {
        const w = round(r*Math.sqrt(1-(j/(h+.5))**2)*(1+j/h*.13));
        const u = round(x*(1-j/h)*.5);
        g.line(u-w,j-h,u+w,j-h,j<h*.63?jelly[2]:jelly[1]);
        if (w>2) g.line(u-w+1,j-h,u+w-2,j-h,j>h*.64 ? jelly[2] : jelly[3]);
        if (w>4 && j<0) g.line(u-w+2,j-h,u+w-5,j-h,jelly[4]);
    }
    const cx=round(x*.6),cy=-h-1;
    g.oval(cx-6,cy-round(h*.48),3,1,jelly[5]);
    g.dot(cx-9,cy-round(h*.34),white);
    g.dot(cx-5,cy-round(h*.48),white);
    if (!back && fall<.7) {
        for(const dx of profile ? [4,11] : [-5,5]) {
            g.oval(cx+dx,cy,1,hurt ? 0 : 3,ink);
            if(!hurt) g.dot(cx+dx,cy-2,white);
        }
        const u = cx + (profile ? 8 : 0);
        g.oval(u,cy+4,2,round(attack*3),ink);
        if(attack>.5)g.line(u-1,cy+5,u+1,cy+5,ruby[4]);
    }
    g.line(-r+1,-2,-r+6,-2,jelly[4]);
    if (fall || attack) g.oval(-r-5,-2,2,1,jelly[3]);
}

function beast(g,s) {
    const {a, boar, attack, fall, hurt, walk, back, profile} = s;
    const p = boar ? wood : fur;
    const stride = walk ? 1 : 0;
    const y = -16 + round(9*fall + (walk ? cos(a*2) : sin(a)));
    const lead = round(3*attack - 2*hurt);
    function paw(d,f) {
        const phase = a + (d===f ? 0 : Math.PI);
        const x = profile ? f*10-3 : d*6;
        const u = x + round(stride*(profile ? 6*cos(phase) : d));
        const v = -2 - round(stride*max(0,-sin(phase))*5) - (!profile && f<0 ? 9 : 0);
        const kx = round((x+u)/2)+(profile ? f*2 : d), ky = round((y+v)/2);
        const col = d<0 && profile ? night : p;
        g.bone(x,y,kx,ky,4,col); g.bone(kx,ky,u,v,2,col);
        g.panel(u-2,v-1,profile ? 7 : 5,4,boar ? night : col);
    }
    if (fall<.7) {paw(-1,-1);paw(-1,1);}
    if (back) {
        for (const d of [-1,1]) {
            g.poly(p[1],d*2,y-14,d*9,y-23,d*10,y-10);
            g.poly(p[4],d*4,y-13,d*8,y-20,d*9,y-12);
        }
        g.jewel(0,y-11,9,8,p);
        g.line(-4,y-15,0,y-13,p[5]);g.line(4,y-15,0,y-13,p[5]);
    }
    if (!back && profile) {
        const ty = y - round(4+3*sin(a));
        g.bone(-12,y,-23,ty,boar ? 1 : 4,p);
        if (boar) g.jewel(-24,ty-1,2,2,wood);
        else {
            g.poly(p[2],-15,y-3,-22,ty-5,-28,ty-4,-26,ty+1,-23,ty+4,-17,y+2);
            g.poly(p[4],-16,y-3,-23,ty-4,-27,ty-3,-24,ty+1,-19,y+1);
            g.poly(p[5],-23,ty-3,-27,ty-3,-25,ty+1,-23,ty+2);
        }
    }
    g.jewel(profile ? -3 : 0,y,profile ? 17 : 11,boar ? 11 : 9,p);
    g.oval(-4,y+1,7,5,p[3]);
    g.line(-9,y-4,-5,y-6,p[4]);
    if (profile) {
        g.poly(p[2],-18,y-2,-12,y-5,-6,y-1,1,y-4,5,y+3,-2,y+5,-6,y+3,-12,y+6,-16,y+4);
        g.poly(p[3],-18,y-3,-14,y-6,-6,y-4,-2,y-1,-9,y-2,-6,y+1,-13,y-1,-16,y+3);
        g.line(-15,y-4,-10,y-5,p[4]);
        g.line(-13,y-3,-8,y-2,p[4]);
        g.line(-9,y+3,-4,y+5,p[4]);
        g.line(-6,y+5,2,y+5,boar?p[3]:p[5]);
        g.line(1,y+1,4,y-3,p[4]);
    }
    for(let i=0;i<5;i++){
        const x=-9+i*4;
        g.poly(p[2],x,y-6,x-3,y-(boar?12:10),x+4,y-8);
        g.line(x-2,y-9,x+1,y-7,p[4]);
    }
    if (fall < .7) {paw(1,-1);paw(1,1);}
    if (back) {
        const x=round(sin(a)*4);
        g.bone(0,y,x,y+9,boar?2:4,p);
        if (boar) g.jewel(x+1,y+8,3,3,wood);
        else g.poly(p[5],x-3,y+8,x,y+13,x+3,y+8);
        return;
    }
    const x = profile ? 11+lead : 0;
    const cy = y-4+round(attack*5+fall*4+(profile?0:4));
    for (const d of [-1,1]) {
        const l = x+d*6;
        g.poly(p[1],l-4,cy-3,l+d*2,cy-14,l+4,cy-4);
        g.poly(boar ? ruby[2] : p[4],l-2,cy-4,l+d*2,cy-11,l+2,cy-4);
    }
    g.jewel(x,cy,10,9,p);
    g.poly(p[3],x-9,cy-3,x-12,cy+5,x-8,cy+3,x-9,cy+8,x-3,cy+5,x+6,cy+4,x+9,cy);
    g.poly(p[4],x-8,cy-4,x-10,cy+2,x-6,cy+1,x-7,cy+5,x-2,cy+3,x+1,cy+5,x+3,cy+1);
    g.line(x-4,cy-6,x+2,cy-5,p[5]);
    g.line(x-1,cy-4,x+2,cy-2,p[3]);
    if (!boar) {
        const tuft=cy+12-round(fall*5);
        g.poly(p[5],x-6,cy+5,x-2,cy+4,x+2,cy+6,x+5,cy+5,x+3,tuft-3,x-1,tuft,x,tuft-3,x-4,tuft-2);
        g.line(x-2,cy+6,x,tuft-3,p[4]);
    }
    const snout=x+(profile?8:0);
    g.oval(snout,cy+5,6,3,boar?leather[3]:fur[5]);
    if (attack>.3) {
        g.oval(snout,cy+6,5,round(attack*3),ink);
        g.line(snout-2,cy+7,snout+2,cy+7,ruby[3]);
    }
    g.oval(snout+(profile?3:0),cy+3,boar?4:3,2,boar?ruby[2]:ink);
    g.line(snout+1,cy+2,snout+3,cy+2,boar ? ruby[4] : steel[3]);
    for(const d of profile ? [1] : [-1,1]){
        const ex=x+d*4;
        g.line(ex-2,cy-2,ex+2,cy-1,ink);
        g.box(ex-1,cy,3,2,ink);
        if (!hurt && !fall) g.dot(ex,cy,boar?gold[4]:ice[4]);
    }
    if(boar) for (const d of [-1,1]) {
        const tx=snout+d*4;
        g.poly(tusk[4],tx-1,cy+7,tx+d*3,cy+1,tx+1,cy+7);
    }
}

function drone(g,s) {
    const {entity, a, attack, fall, hurt, walk, back, profile, i} = s;
    const mech = entity==='combat_mech', spider=entity==='spider_drone', quad=entity==='quadcopter';
    const p = mech ? amber : spider ? jade : quad ? ice : grape;
    const y = round((mech ? -25 : spider ? -19 : -27)*(1-.65*fall) + (mech ? cos(2*a) : sin(a)*2));
    const x = -round(hurt*3);
    if (fall>=.95) {
        for (let j=0; j<5; j++) g.panel(-19+j*8,-5-2*(j%3),8,5+2*(j%3),j%2?p:night);
        g.jewel(0,-6,7,5,steel);
        g.line(-4,-6,4,-6,ink);
        return;
    }
    for (const d of [-1,1]) {
        if (mech) {
            const step = walk ? round(7*d*cos(a)) : 0;
            const foot = profile ? d*5+step : d*8;
            const lift = walk ? round(profile ? max(0,-d*sin(a))*6 : max(0,step)) : 0;
            const k = round((foot+d*6)/2)+(profile?3:0);
            g.bone(d*6,y+5,k,-12-lift,4,night);
            g.bone(k,-12-lift,foot,-4-lift,4,steel);
            g.jewel(k,-12-lift,5,4,p);
            g.panel(foot-5,-5-lift,12,6,night);g.box(foot-3,-3-lift,8,1,p[3]);
            g.panel(x+d*10-3,y-17,7,16,night);
            g.box(x+d*10-2,y-15,4,2,p[3]);
        } else if (spider) {
            for(let j=0;j<3;j++){
                const phase = a+j*Math.PI+d*1.57;
                const far = d*(12+j*6) + round(walk ? 3*cos(phase) : sin(a));
                const lift = round((walk ? 6 : 1)*max(0,sin(phase)));
                g.bone(d*5,y,d*(11+j*5),y-6+j*3,2,p);
                g.bone(d*(11+j*5),y-6+j*3,far,-3-lift,2,night);
                g.jewel(d*(11+j*5),y-6+j*3,3,3,p);
                g.line(far,-4-lift,far+d,-lift,steel[4]);
            }
        } else if (quad) {
            for(const z of [-1,1]){
                const u = x + d*(17+z*2), v = y-6+z*6+(walk && profile?d*3:0);
                g.bone(x,y,u,v,2,steel);
                g.jewel(u,v,6,3,p);
                const r=round(8*cos(2*a+z));
                g.line(u-r,v-4,u+r,v-4,ice[4]);
                g.dot(u,v-3,white);
                g.dot(u+d*4,v,z<0?ruby[4]:jade[4]);
            }
        } else {
            for (const sign of [-1,1]){
                const u = profile ? -16+d*4 : d*16;
                g.poly(p[2],x,y,x+u,y+sign*17,x+u+4,y+sign*4);
                g.line(x+u,y+sign*14,x+u+3,y+sign*5,p[4]);
                g.line(x+u-2,y+sign*9,x+u-4-(walk?3:0),y+sign*9,ice[4]);
            }
        }
    }
    const r=mech?15:spider?11:quad?8:12;
    g.jewel(x,y,r,mech?12:spider?8:quad?7:12,p);
    if(spider){g.line(x-4,y-6,x-8,y-15,steel[3]);g.dot(x-8,y-16,ice[4]);}
    const u = x+(profile?round(r*.42):0);
    g.panel(u-6,y-4,13,9,night);
    if (back) {
        for (const v of [-2,0,2]) g.box(u-4,y+v,9,1,steel[2]);
        for (const d of [-1,1]) g.box(u+d*5,y-2,1,4,amber[4]);
        g.box(u-1,y-4,3,2,ruby[3]);
    } else {
        g.jewel(u,y,5,4,hurt?ruby:ice);
        g.box(u-2,y-1,4,2,white);
    }
    g.line(u-3,y+5,u+3,y+5,p[4]);
    if(mech) {
        g.panel(x-16,y-7,10,17,p);g.panel(x-14,y+3,8,9,night);
        g.panel(x+7,y+3,10,9,p);g.panel(x+12,y+5,9,6,steel);
        g.box(x-13,y-3,5,2,night[1]);g.box(x-13,y,5,2,night[1]);
    }
    if(attack>.1){
        const ax=mech?21:u+6,ay=y+(mech?8:0);
        g.jewel(ax+2,ay,round(3+attack*2),4,ice);
        g.line(ax,ay,28,ay,white);g.line(ax+2,ay-6,ax+2,ay+6,ice[4]);
    }
    if (fall || hurt) for(let j=0;j<5;j++) {
        const u=round(cos(j*2.4+i)*17),v=y-12+round(sin(j*2.4+i)*9);
        g.line(u,v,u+2,v-3,gold[4]);g.dot(u,v,white);
    }
}

export function creature(asset,i,count) {
    const g = new Canvas(), {action, entity, direction, view} = asset;
    const phase=i/(count-1);
    const s = {i, entity, boar:entity==='boar', a:i*tau/count, walk:action==='move'||action==='walk',
        attack:action==='attack'?sin(phase*Math.PI):0, fall:action==='death'?phase:0, hurt:action==='hurt'?1-phase:0,
        back:direction==='up', profile:direction==='left'||direction==='right'};
    g.x=32;g.y=view==='side'?59:entity==='slime'?44:entity==='wolf'||entity==='boar'?49:55;
    g.flip=direction==='left';
    if (entity==='slime') slime(g,s);
    else if (entity==='wolf'||entity==='boar') beast(g,s);
    else drone(g,s);
    g.outline();
    return g;
}
