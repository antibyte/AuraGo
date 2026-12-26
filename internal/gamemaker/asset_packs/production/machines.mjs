import { Canvas, ink, white, ramp, steel, gold, ice, wood, ruby, jade, night, tau, sin, cos, round } from './pixels.mjs';

const armor=ramp('233024 404d28 657338 96ab55 e4e998');
const glass=ramp('122541 124779 157da8 5dcce5 dbfffb');

function wheel(g,x,y,r,a) {
    g.jewel(x,y,r,r,night);
    const hub=round(.63*r);
    if (r>8) {
        for(let i=0;i<20;i++) {
            const t=i*tau/20+a/5;
            g.line(x+cos(t)*(r-3),y+sin(t)*(r-3),x+cos(t+.12)*(r-1),y+sin(t+.12)*(r-1),night[1]);
        }
        g.oval(x,y,hub+1,hub+1,steel[4]);
    }
    g.jewel(x,y,hub,hub,steel);
    for(let i=0;i<5;i++){
        const t=i*tau/5+a/5;
        g.line(x,y,x+cos(t)*(hub-1),y+sin(t)*(hub-1),night[1]);
        if (r>8) g.jewel(round(x+cos(t)*hub*.73),round(y+sin(t)*hub*.73),2,2,night);
        g.dot(x+cos(t)*(r-1),y+sin(t)*(r-1),night[3]);
    }
    g.dot(x,y,white);
    if(r>8)g.jewel(x,y,round(r/5),round(r/5),gold);
}

function rotor(g,x,y,r,a,squash=1,vertical=false) {
    for(let k=0;k<4;k++){
        const angle=k*tau/4+a/4;
        const at = (u,v=0) => {
            const dx=round(u*cos(angle)-v*sin(angle)), dy=round((u*sin(angle)+v*cos(angle))*squash);
            return vertical?[x+dy,y+dx]:[x+dx,y+dy];
        };
        g.poly(steel[1],...at(0),...at(r-5,-2),...at(r,-1),...at(r,1),...at(5,1));
        g.line(...at(4),...at(r-3,-1),steel[4]);
        g.line(...at(r-3),...at(r),gold[4]);
    }
    g.jewel(x,y,3,3,gold);
}

function car(g,type,top,i,a) {
    const bike=type==='motorcycle', tractor=type==='tractor', jeep=type==='jeep';
    const p=bike?ruby:tractor?gold:jeep?jade:ice;
    if(top){
        const w=bike?6:jeep?15:13;
        for(const y of [15,47]) for(const d of [-1,1]){
            const x=d*(bike?0:w),r=tractor&&y>20?10:7;
            g.panel(x-4,y-r,9,2*r,night);
            for(let v=y-r+1+i;v<y+r-1;v+=5)g.box(x-3,v,7,1,steel[2]);
        }
        g.panel(-w,9,w*2+1,46,p);
        for (const d of [-1,1]) {
            g.box(d*(w-3)-1,10,3,3,gold[5]);
            g.box(d*(w-3)-1,51,3,3,ruby[3]);
            g.line(d*(w-3),13,d*(w-3),20,p[4]);
        }
        if(bike) {
            g.bone(-11,21,11,21,2,steel);g.jewel(0,20,6,6,p);
            g.panel(-4,28,9,20,night);g.panel(-2,29,5,8,leatherSeat);
            g.panel(5,36,4,16,steel);
        } else {
            g.panel(2-w,21,w*2-3,24,glass);g.panel(4-w,28,w*2-7,13,p);
            g.line(4-w,27,9-w,22,white);g.line(7-w,27,12-w,22,glass[4]);
            for (const d of [-1,1]) {
                g.box(d*(w-1),23,1,20,p[2]);
                g.box(d*w-2,24,5,3,p[1]);g.box(d*w-1,24,3,1,white);
                g.line(d*5,13,d*7,19,p[2]);
                g.box(d*5-1,47,3,1,p[4]);
            }
            g.box(-5,9,11,2,night[1]);g.box(-5,11,11,1,steel[4]);
            if(jeep) {
                g.jewel(0,49,7,7,night);g.jewel(0,49,4,4,steel);
                for(const y of [30,34,38])g.box(-9,y,19,1,jade[1]);
            } else if(tractor) {
                g.panel(5,11,5,16,night);g.box(-5,12,8,7,gold[2]);
                for(const y of [13,15,17])g.box(-4,y,6,1,night[1]);
                for(const x of [-9,7])g.panel(x,31,4,6,gold);
            } else {
                g.box(-4,30,9,7,glass[1]);g.box(-3,30,7,5,glass[2]);
                g.line(-3,33,0,30,glass[4]);g.line(-10,43,-6,42,glass[4]);
            }
        }
        for(const d of [-1,1]){
            const x=d*(bike?3:w-2);
            g.box(x-1,52,3,2,ruby[3]);g.box(x,52,1,1,white);
            g.box(x-1,54,3,2,steel[2]);g.dot(x,54,steel[4]);
            g.box(x-1,56+i,3,1,steel[i<3?3:2]);
        }
    } else {
        const back=tractor?11:7, front=7;
        if(bike) {
            g.bone(-17,52,-7,42,2,steel);g.bone(17,52,10,33,2,steel);
            g.bone(-12,46,16,46,3,steel);g.jewel(0,46,6,6,night);
            g.panel(-21,37,19,6,night);g.jewel(4,39,9,5,p);
            g.line(4,31,13,31,steel[5]);g.jewel(14,35,3,3,gold);
            g.bone(-20,49,1,49,2,steel);
        } else {
            g.panel(-25,40,51,15,p);g.panel(-26,49,53,6,night);
            const roof=tractor?19:jeep?25:28;
            const end=tractor?1:jeep?10:14;
            g.poly(p[2],-22,41,-16,roof,end-8,roof,end,40);
            g.poly(glass[3],-19,39,-15,roof+3,end-9,roof+3,end-3,39);
            g.line(-15,37,-10,roof+3,glass[5]);g.line(-10,38,-5,roof+3,glass[4]);
            g.box(tractor?-11:-6,roof+2,2,38-roof,p[1]);g.box(-17,roof,end+11,2,p[4]);
            g.line(-20,39,end-3,39,glass[1]);g.line(end-8,roof+1,end,39,p[4]);
            g.box(-21,47,41,2,p[2]);g.box(-8,50,18,2,steel[2]);g.box(-7,50,16,1,steel[4]);
            g.box(2,42,1,6,p[1]);g.box(6,43,4,1,white);
            g.line(end-2,39,21,39,p[3]);g.line(end,39,21,39,p[5]);
            g.line(20,40,25,43,p[4]);g.panel(20,44,6,4,gold);
            if(jeep){
                g.panel(-19,22,25,5,night);g.line(-16,23,2,23,steel[4]);
                for(const x of [13,16,19])g.box(x,43,1,4,night[1]);
            }
            g.box(-23,41,46,2,p[4]);g.box(-6,43,2,7,p[2]);g.box(-3,44,4,1,steel[5]);
            g.box(21,43,4,3,gold[5]);g.box(-24,43,3,3,ruby[3]);
            if(tractor){
                g.panel(-3,34,26,12,p); g.panel(11,21,4,15,night);
                for(let x=3;x<20;x+=3)g.box(x,38,1,5,wood[1]);
            }
            if(jeep){
                g.panel(-28,33,8,14,night);
                for(const y of [35,38,41,44])g.box(-27,y,5,1,steel[2]);
            }
        }
        wheel(g,-15,59-back,back,a);wheel(g,17,59-front,front,a);
    }
}
const leatherSeat=ramp('321b2b 482139 743639 b55b40 e7a567');

function tank(g,top,i,a) {
    if(top) {
        for(const x of [7,44]){
            g.panel(x,17,13,98,night);
            for(let y=21+i;y<112;y+=5) g.box(x+1,y,11,2,steel[2]);
        }
        g.panel(15,18,34,94,armor);g.panel(20,23,24,67,armor);
        for(let y=88;y<107;y+=4)g.box(20,y,23,2,armor[1]);
        for(const x of [14,45]){
            g.panel(x,24,6,71,armor);
            for (let y=27;y<94;y+=11) {
                g.box(x+1,y,4,2,armor[1]);g.dot(x+2,y,steel[4]);
            }
        }
        g.panel(28,5,8,52,armor);g.panel(27,4,10,14,night);
        g.jewel(32,59,15,21,armor);g.jewel(28,65,8,9,armor);
        g.panel(35,51,9,7,glass);
        g.box(31,19,2,18,armor[5]);g.box(28,24,8,2,armor[1]);
        g.box(23,64,11,2,armor[1]);g.box(25,62,7,2,armor[5]);
        g.panel(36,67,6,8,night);
        for(const x of [22,39])g.panel(x,81,4,7,gold);
        for(const x of [15,43])g.panel(x,105,6,5,ruby);
        for (const x of [21,40])g.box(x,21,3,3,gold[5]);
    } else {
        g.panel(12,37,89,20,night);g.panel(9,30,95,11,armor);
        for(let j=0;j<6;j++)wheel(g,22+j*14,49,7,a);
        for(let x=16+i;x<98;x+=5)g.box(x,56,3,2,steel[2]);
        g.panel(62,18,59,7,armor);g.panel(108,17,13,9,night);
        g.panel(28,13,44,21,armor);g.panel(39,9,18,6,armor);
        g.line(33,14,29,3,night[4]);g.panel(58,18,13,10,glass);
        g.poly(white,44,16,46,21,51,21,47,24,49,29,44,26,39,29,41,24,37,21,42,21);
        for(let j=0;j<7;j++){
            g.panel(14+j*12,33,11,8,armor);
            g.box(17+j*12,35,5,1,armor[1]);g.dot(18+j*12,35,white);
        }
        g.box(72,20,36,1,armor[5]);g.panel(76,17,7,9,armor);
        for(const x of [31,34,37])g.box(x,21,2,8,armor[1]);
        g.panel(96,31,7,5,gold);g.panel(10,31,5,6,ruby);
    }
}

function aircraft(g,heli,top,a) {
    const p=heli?ice:steel;
    if (top && heli) {
        g.panel(27,51,11,69,p);g.panel(15,105,34,7,p);
        for(const x of [17,43])g.panel(x,26,5,53,night);
        g.jewel(32,49,16,33,p);g.jewel(32,37,13,16,glass);
        g.box(31,21,3,26,p[2]);g.panel(25,57,15,24,p);
        for(const y of [60,63,66,69,72,75])g.box(28,y,9,2,ice[1]);
        for(const x of [18,40])g.panel(x,44,7,18,glass);
        for(const y of [86,91,96])g.box(28,y,9,2,gold[4]);
        g.line(23,34,29,25,white);g.line(36,33,40,28,white);
        rotor(g,32,49,28,a);rotor(g,32,109,11,a);
    } else if (top) {
        g.poly(p[3],6,27,64,16,121,27,120,36,64,31,7,36);
        for(const x of [13,20,105,112])g.box(x,27,3,8,ruby[3]);
        g.line(7,28,64,18,white);g.line(64,18,120,28,white);
        for (const d of [-1,1]) {
            g.line(64+d*12,29,64+d*57,33,p[1]);
            for(const x of [23,29,35])g.line(64+d*x,25,64+d*x,30,p[2]);
            g.panel(64+d*43-2,30,5,6,night);
            g.jewel(64+d*17,27,6,4,ice);g.box(64+d*17-2,26,5,2,white);
        }
        g.panel(41,49,46,8,p);g.jewel(64,32,10,26,p);g.jewel(64,27,8,10,glass);
        g.panel(61,41,7,18,ruby);
        g.line(61,30,68,22,glass[5]);g.box(56,15,17,3,ruby[3]);
        for(const x of [43,80])g.box(x,50,5,5,ruby[3]);
        rotor(g,64,6,21,a,.1);
    } else if (heli) {
        g.bone(56,44,48,54,2,steel);g.bone(89,43,95,54,2,steel);g.bone(40,54,103,54,2,night);
        g.poly(p[3],10,16,17,16,24,28,65,33,65,42,15,30);
        g.line(17,26,58,34,p[5]);g.box(23,29,4,5,gold[4]);
        g.panel(50,14,38,11,p);g.jewel(74,34,30,15,p);
        g.jewel(89,32,13,10,glass);g.panel(63,24,13,22,p);g.panel(65,26,10,10,glass);
        g.line(82,34,91,25,white);g.box(67,38,5,1,white);
        g.line(95,25,94,40,glass[1]);g.box(84,42,12,2,gold[4]);
        for (const x of [54,57,60,63])g.box(x,16,2,5,night[1]);
        g.panel(49,28,11,9,glass);g.box(49,39,11,2,white);
        g.line(26,27,46,32,white);g.box(27,28,3,6,ruby[3]);
        g.panel(67,8,8,8,night);
        rotor(g,71,9,51,a,.095);rotor(g,15,22,11,a);
    } else {
        g.poly(p[3],8,11,19,11,31,30,101,25,108,39,26,41,9,35);
        g.poly(ruby[3],9,12,17,12,26,27,11,29);
        g.jewel(12,11,2,2,ruby);g.dot(12,10,cos(a)>.5?white:ruby[3]);
        g.jewel(75,26,14,9,glass);g.box(73,18,2,9,white);
        g.panel(51,26,60,17,p);g.panel(97,26,14,17,gold);
        g.box(22,33,75,3,ruby[3]);g.panel(38,35,48,7,steel);
        g.panel(6,28,28,6,steel);g.box(7,30,26,2,white);
        g.line(12,21,19,19,gold[4]);g.line(12,23,20,21,white);
        g.line(65,24,71,18,white);g.line(78,24,82,21,white);
        g.box(81,28,12,3,steel[4]);g.box(38,37,8,3,ruby[3]);
        for(const x of [83,86,89,92])g.box(x,30,2,3,ink);
        g.jewel(45,29,5,5,ice);g.box(41,28,9,2,white);
        g.bone(22,39,24,46,1,steel);wheel(g,24,47,4,a);
        g.bone(76,43,80,52,2,steel);wheel(g,80,53,5,0);
        rotor(g,112,34,24,a,.12,true);
    }
}

export function machine(asset,i,count,assembly) {
    const g=new Canvas(assembly?.width,assembly?.height);
    const a=tau*i/count,top=asset.view==='top',type=asset.entity;
    if(assembly){
        if(type==='tank')tank(g,top,i,a);
        else aircraft(g,type==='helicopter',top,a);
    } else if (asset.id==='rotor_spin') rotor(g,32,32,27,a);
    else if (asset.id==='wheel_spin') wheel(g,32,32,23,a);
    else if (asset.id==='engine_exhaust'){
        g.panel(22,7,21,14,night);
        for (let j=0;j<3;j++){
            const r=9-j*3;
            g.poly(ice[j+2],32-r,21,32+r,21,32,54-6*j+round(4*sin(a+j)));
        }
        g.box(25,20,15,3,white);
    } else {
        g.x=32;car(g,type,top,i,a);
    }
    g.outline();
    return g;
}
