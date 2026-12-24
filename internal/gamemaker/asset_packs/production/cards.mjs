import { Canvas, ink, white, ruby, ice, gold, grape, steel } from './pixels.mjs';

const glyphs = {
    A:'25755', 2:'61747', 3:'61716', 4:'55711', 5:'74716', 6:'34752', 7:'71122',
    8:'75757', 9:'25716', 1:'26227', 0:'75557', J:'31152', Q:'25573', K:'55655'
};
function pip(g,suit,x,y,p){
    if(suit==='hearts'){
        g.oval(x-2,y-2,2,2,p);g.oval(x+2,y-2,2,2,p);
        g.poly(p,x-4,y-1,x+4,y-1,x,y+4);
    }else if(suit==='diamonds')g.poly(p,x-3,y,x,y-4,x+3,y,x,y+4);
    else {
        g.poly(p,x,y,x-1,y+4,x+1,y+4);
        if(suit==='clubs'){
            g.oval(x-2,y,2,1,p);g.oval(x+2,y,2,1,p);
            g.oval(x,y-2,1,2,p);g.line(x-1,y,x+1,y,p);
        }else{
            g.poly(p,x-4,y,x+4,y,x,y-5);
            g.oval(x-2,y,2,1,p);g.oval(x+2,y,2,1,p);
        }
    }
}
function court(g,rank,p){
    for(let i=0;i<2;i++){
        g.x=32-i;g.y=32-i;g.flip=!!i;
        const d=i?-1:1;
        g.poly(p[2],-10,0,-10,-6*d,-4,-10*d,5,-10*d,10,-6*d,10,0);
        g.line(-9,-5*d,3,0,gold[3]);g.line(-7,-6*d,7,0,gold[4]);
        g.jewel(-5,-10*d,5,7,rank==='queen'?gold:inkHair);
        g.oval(0,-11*d,5,6,0xf5ae71);g.oval(2,-11*d,4,5,0xffdb96);
        g.dot(3,-12*d,ink);g.line(3,-9*d,5,-9*d,ruby[2]);
        if(rank==='king')g.poly(inkHair[2],-3,-9*d,4,-7*d,0,-3*d);
        if(rank==='violet'||rank==='red'){
            for(const sign of [-1,1]){
                g.poly(sign<0?grape[3]:ruby[3],0,-15*d,sign*7,-15*d,sign*9,-19*d,sign*11,-17*d,sign*9,-22*d,sign*4,-21*d);
                g.jewel(sign*11,-16*d,2,2,gold);
            }
        } else if(rank==='jack'){
            g.oval(-1,-16*d,8,3,p[3]);
            g.line(-5,-16*d,4,-21*d,gold[3]);
        } else {
            g.poly(gold[3],-6,-15*d,-7,-21*d,-3,-18*d,0,-22*d,3,-18*d,7,-21*d,6,-15*d);
            g.line(-5,-16*d,5,-16*d,gold[5]);
        }
        g.jewel(0,-16*d,2,2,p);
        if(rank==='king'||rank==='queen'){
            g.line(9,-2*d,9,-11*d,gold[2]);
            if(rank==='king')g.jewel(9,-12*d,3,3,gold);
            else {
                for(const sign of [-1,1]) g.oval(9+2*sign,-12*d,1,2,ruby[3]);
                g.jewel(9,-12*d,2,2,gold);
            }
        }
    }
}
const inkHair=[ink,0x331638,0x643235,0x904321,0xc96a37,0xfcb051];

export function card(asset){
    const g=new Canvas(),[suit,rank]=asset.id.split('_');
    const p=suit==='joker'?(rank==='violet'?grape:ruby):['hearts','diamonds'].includes(suit)?ruby:ice;
    const c=p===ruby?0xc41633:ink;
    g.panel(11,2,42,60,steel);g.box(13,4,38,56,white);
    for(const d of [1,-1]){
        const key=Number(rank)?rank:rank[0].toUpperCase();
        if(suit==='joker'){
            g.jewel(17,10,4,4,p);g.jewel(46,53,4,4,p);
            continue;
        }
        const x=d===1?17:46,y=d===1?6:57;
        for(let i=0;i<key.length;i++) {
            const glyph=glyphs[key[i]];
            for(let j=0;j<5;j++)for(let k=0;k<3;k++)
                if(Number(glyph[j])&(4>>k))g.dot(x+d*(k-1+4*i-(key.length===2?2:0)),y+d*j,c);
        }
        // Keep corner indices separate from the central pip count.
        if(suit==='diamonds')g.poly(c,x,y+d*7,x-2,y+d*10,x,y+d*13,x+2,y+d*10);
        else if(suit==='hearts'){
            g.box(x-2,y+d*9,2,2,c);g.box(x+1,y+d*9,2,2,c);
            g.poly(c,x-2,y+d*10,x+2,y+d*10,x,y+d*13);
        }else if(suit==='clubs'){
            g.oval(x,y+d*8,1,1,c);
            for(const sign of [-1,1])g.oval(x+2*sign,y+d*10,1,1,c);
            g.line(x,y+d*9,x,y+d*13,c);
        }else{
            g.poly(c,x-2,y+d*11,x,y+d*7,x+2,y+d*11);
            g.line(x,y+d*10,x,y+d*13,c);
        }
    }
    const n=rank==='ace'?1:Number(rank);
    if(!n) court(g,rank,p);
    else if(n<=3){
        if(n%2)pip(g,suit,32,32,c);
        if(n>1)for(const y of [16,48])pip(g,suit,32,y,c);
    } else {
        const rows=n<6?[15,49]:n<9?[15,32,49]:[15,26,38,49];
        for(const y of rows)for(const x of [25,39])pip(g,suit,x,y,c);
        for(const y of ({5:[32],7:[23],8:[23,41],9:[32],10:[20,44]}[n]||[]))pip(g,suit,32,y,c);
    }
    return g;
}
