import { Canvas, ink, white, ramp, steel, gold, ice, wood, ruby, grape, night, tau, sin, cos, round, max, abs } from './pixels.mjs';

const flame = ramp('7d1431 d92d17 ff7111 ffd533 fffca1');
const water = ramp('132573 1569c9 039bea 46ebff dffffe');
function sparkle(g,x,y,r,p){
    g.line(x-r,y,x+r,y,p[4]);g.line(x,y-r,x,y+r,p[4]);g.dot(x,y,white);
}
function fire(g,i,torch){
    if(torch){
        g.panel(27,30,11,29,wood);
        g.box(31,35,2,20,wood[4]);
        for(const y of [35,49])g.panel(25,y,15,5,steel);
        g.panel(21,27,23,10,night);
        g.box(23,33,19,1,gold[3]);
    } else {
        for(let k=0;k<12;k++)g.jewel(32+round(20*cos(k*tau/12)),50+round(5*sin(k*tau/12)),6,5,steel);
        for(let j=0;j<2;j++) {
            g.bone(17,44+j*9,47,53-j*9,4,wood);
            g.jewel(17+j*30,53,4,3,wood);
        }
    }
    const y=torch ? 30 : 48;
    for(let k=0;k<5;k++) {
        const a=tau*i/10+k*1.7,x=32+(k-2)*(torch?3:5);
        const h=round((torch?19:31)-abs(2-k)*5+3*cos(a));
        const dx=round(sin(a)*4);
        for(let j=0;j<3;j++){
            const r=(torch?4:6)-j,u=y-h+5*j;
            g.poly(flame[j+2],x-r,y-1,x-r,y-6,x+dx,u,x+r-1,u+7,x+r,y-3,x+2,y+2);
        }
        const t=((i*2+k*5)%20)/20;
        g.dot(x+round(4*cos(a)),max(3,y-h-2-round(t*6)),flame[4]);
    }
    g.oval(32,y-1,torch?4:7,3,flame[5]);
}

function chest(g,i,blue){
    const p=blue?ice:wood, open=[0,1,3,6,9,12,14,15,15,15][i];
    const y=29-open;
    g.panel(11,y,43,16,p);
    g.panel(14,y+3,37,11,p);
    if(open>3)g.panel(14,y+5,37,open+5,night);
    for(const x of [13,20,41,49])g.box(x,y+1,3,13,gold[3]);
    g.panel(11,39,43,18,p);
    for(let k=0;k<3;k++)g.box(14,42+4*k,37,1,p[2]);
    g.panel(12,37,41,7,open>5?night:p);
    if(open>5)for(let k=0;k<9;k++)
        g.jewel(16+k*4,40-round((open-5)*(.35+sin(k*7)*.23)),4,3,gold);
    for(const x of [13,20,41,49]){
        g.box(x,42,3,14,gold[2]);g.line(x,42,x,54,gold[4]);g.dot(x+1,44,white);
    }
    g.panel(10,41,45,5,gold);
    g.panel(27,40,11,11,gold);g.oval(32,44,2,2,ink);g.line(32,44,32,48,ink);
    g.box(13,54,39,1,gold[3]);
    if(i>5)for(let j=0;j<4;j++)sparkle(g,14+j*12,32-(i-6)*4-j%2*4,1+(i+j)%3,gold);
}

function doorway(g,i,portcullis){
    const stone=ramp('26233d 47425f 716680 9b98a6 ded8cc');
    g.oval(32,28,21,19,ink);g.box(11,29,43,30,ink);
    for(let j=0;j<6;j++)for(const x of [9,48])g.panel(x,23+j*6,8,7,stone);
    for(let k=-4;k<=4;k++){
        const a=k*.34;
        g.jewel(32+round(20*sin(a)),29-round(20*cos(a)),5,5,k?stone:steel);
    }
    if(portcullis){
        const bottom=57-round(37*(1-cos(i*Math.PI/9))/2);
        for(let x=19;x<47;x+=5){
            const y=16+round((x-32)**2/23);
            if(y>=bottom)continue;
            g.box(x-1,y,3,bottom-y,steel[2]);g.line(x,y,x,bottom-1,steel[4]);
            g.poly(steel[3],x-2,bottom-2,x,bottom+1,x+2,bottom-2);
        }
        for(let y=bottom-7;y>22;y-=12)g.panel(17,y,31,5,steel);
    } else {
        const width=round(30*cos(i*Math.PI/18));
        for(let k=0;k<=width;k++){
            const t=k/max(1,width);
            const y=16+round(8*(t*2-1)**2);
            g.line(17+k,y,17+k,57,wood[2+round(t*10)%2]);
        }
        for(const y of [27,49])g.box(17,y,width+1,3,steel[2]);
        g.line(17+width,23,17+width,57,wood[4]);
        if(width>5)g.jewel(14+width,39,3,3,gold);
    }
}

export function effect(asset,i,count){
    const g=new Canvas(),a=i*tau/count,id=asset.id;
    if(id==='campfire'||id==='torch')fire(g,i,id==='torch');
    else if(id==='chest_open')chest(g,i,asset.action==='open');
    else if(id==='door_open'||id==='gate_open')doorway(g,i,id==='gate_open');
    else if(id==='coin_spin'){
        const r=max(1,round(16*abs(cos(a/2))));
        g.oval(33,32,r+1,17,gold[1]);g.oval(31,32,r,17,gold[4]);
        if(r>2){
            g.oval(31,32,r-2,15,gold[2]);g.oval(31,33,r-3,13,gold[3]);
            const w=round(.5*r);
            g.poly(gold[5],31,22,31+w,32,31,42,31-w,32);
            g.poly(gold[2],31,24,30+w,32,31,39);
        }
        g.line(31-r,28,31-r,33,white);
        if(i<3)sparkle(g,41,20,3-i,gold);
    } else if(id==='spike_trap'){
        const h=[0,1,5,14,24,30,24,14,5,1][i];
        g.panel(8,50,49,10,steel);
        for(let j=0;j<4;j++){
            const x=14+j*12;
            g.box(x-4,51,9,2,night[1]);
            g.poly(steel[2],x-4,52,x,51-h,x+4,52);
            g.poly(steel[5],x-3,51,x,51-h,x,51);
            g.dot(x,56,steel[5]);
        }
    } else if(id==='portal'){
        g.oval(32,32,22,23,grape[1]);g.oval(32,32,19,20,ink);
        for(let k=0;k<3;k++) for(let j=0;j<62;j++){
            const phase=a/3+k*tau/3+j/14,r=22-j*.27;
            g.oval(32+round(r*cos(phase)),32+round(r*sin(phase)),j<12?2:1,1,grape[j<12?5:j<27?4:j<47?3:2]);
        }
        for(let k=0;k<6;k++)sparkle(g,32+round(26*cos(k*tau/6-a/3)),32+round(26*sin(k*tau/6-a/3)),k%2+1,grape);
    } else if(id==='water_ripple'||id==='magic_platform'){
        const platform=id==='magic_platform',y=platform?48:38;
        if(platform){
            g.panel(8,48,49,12,steel);
            for(let j=0;j<4;j++)g.panel(10+j*11,51,11,7,night);
            g.jewel(32,54,4,4,water);
        }
        g.oval(32,y,23,5,water[2]);
        const ripples=[i,(i+3)%count,(i+6)%count].sort((a,b)=>b-a);
        for(const t of ripples){
            g.oval(32,y,4+t*2,1+round(t*.44),water[t>7?3:4]);
            g.oval(32,y,3+t*2,round(t*.44),water[2]);
        }
        for(let j=-2;j<=2;j++){
            const t=((i+count+j*2)%count)/count;
            const x=32+round(j*(2+5*t)), h=round((platform?30:14)*sin(Math.PI*t)**2);
            if (h>0) g.jewel(x,y-h,h<5?1:2,h<5?1:3,water);
            if (h>4) g.dot(x+2,y-h-5,water[4]);
        }
    } else throw Error('Unsupported effect '+id);
    g.outline();return g;
}
