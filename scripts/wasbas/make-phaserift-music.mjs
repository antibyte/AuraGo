// "Periapsis" — Phase Rift, 120 BPM. Original 10-channel ProTracker-style
// score with self-contained one-shots. The tracker owns time, even at low FPS.
import { mkdirSync, writeFileSync } from 'node:fs';

const dest = new URL('../../internal/wasbas/examples/phaserift/assets/', import.meta.url);
const clock = 3546895;
const tau = Math.PI * 2;
const sine = x => Math.sin(tau * x);
const hz = key => 440 * 2 ** ((key - 69) / 12);
const samples = [];
let seed = 727;
function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
}

// A sample's reference pitch plays at period 428 (or 214 for cymbals).
function sample(name, length, volume, wave, key = 48, base = 428) {
    const rate = clock / base;
    const pcm = new Float32Array(2 * Math.floor(rate * length / 2));
    let peak = 0;
    for (let i=0; i<pcm.length; i++) {
        const t=i/rate;
        pcm[i] = wave(t) * Math.min(1, t*900, (length-t)*45);
        peak = Math.max(peak, Math.abs(pcm[i]));
    }
    const data=Buffer.from(pcm.map(x=>Math.round(x/peak*125)));
    samples.push({name,volume,data});
    return {id:samples.length, key, base, volume};
}

const kick=sample('Magnetic',0.46,57,t=>{
    const f=49*t + 1.65*(1-Math.exp(-65*t)) + 0.39*(1-Math.exp(-490*t));
    return Math.tanh(2.4*sine(f)*Math.exp(-10*t)) + 0.22*noise()*Math.exp(-310*t);
});
let previous=0;
function air() {
    const a=noise(), difference=a-previous;
    previous=a;
    return difference;
}
const snare=sample('Gated snare',0.36,40,t=> {
    const body=sine(178*t+0.38*(1-Math.exp(-105*t)))*Math.exp(-24*t);
    const clap=[0,0.012,0.021].reduce((n,d)=>n+(t>=d?Math.exp(-(t-d)*49):0),0);
    return body + noise()*(clap*0.49+0.57*Math.exp(-10*t)) + 0.15*air()*Math.exp(-16*t);
},48,214);
const hat=sample('Chrome',0.3,15,t=> (air()+0.18*sine(3281*t))*Math.exp(-48*t),48,214);
const open=sample('Open',0.39,17,t=> (air()+0.22*noise())*Math.exp(-11*t),48,214);
const crash=sample('Comet',1.8,20,t=> (air()+0.4*noise())*Math.exp(-3.2*t),48,214);
const lift=sample('Updraft',2,27,t=> (air()+noise()*0.5)*Math.exp((t-2)*2.1),48,214);
const bass=sample('Undertow',0.42,42,t=>{
    const f=hz(36)*t+0.045*(1-Math.exp(-140*t));
    const drop=Math.exp(-22*t);
    return (1-Math.exp(-310*t))*Math.exp(-5*t)*Math.tanh(1.3*(sine(f)+0.4*sine(f*2.004)+
        0.2*sine(3*f)+drop*(0.25*sine(4*f)+0.17*sine(5*f)+0.12*sine(8*f))));
},36);
const spark=sample('Ice pluck',0.8,18,t=>{
    const f=hz(72)*t;
    return (1-Math.exp(-440*t))*Math.exp(-7*t)*(sine(f+0.21*Math.exp(-9*t)*sine(2*f))+
        0.49*sine(1.005*f)+0.22*sine(3.008*f)*Math.exp(-8*t));
},72);
const voice=sample('Skylines',1.35,24,t=>{
    const f=hz(72)*t-0.058*(1-Math.exp(-56*t))+0.067*sine(5.2*t)*Math.min(1,t*3);
    const base=0.55*sine(f)+0.36*sine(f*1.005)+0.36*sine(f*0.996);
    return (1-Math.exp(-52*t))*Math.exp(-2.2*t)*(base+0.41*sine(f*2)+0.08*sine(6*f)+
        (0.23+0.15*Math.exp(-10*t))*sine(3*f)+0.12*sine(4.01*f)+0.3*sine(f/2));
},72);

const harmony=[
    [33,52,55,59,60,64], // Am9
    [29,52,57,60,64,67], // Fmaj9
    [36,52,55,59,62,67], // Cmaj9
    [31,50,55,59,64,67], // G6
    [38,53,57,60,64,69], // Dm9
    [40,52,55,59,62,67], // Em7
];
const chords=harmony.map(([root,...keys],index)=>[-1,1].map(side=>
    sample('Aurora '+index+(side<0?' L':' R'),2,22,t=>{
        // Soft detuned strings with a quarter-note swell behind each kick.
        let sum=0;
        for (const [k,key] of keys.entries()) {
            const f=hz(key)*t, drift=(0.0026+0.00024*k)*side;
            sum+=(sine(f*(1+drift)+k*0.07)+0.64*sine(f*(1-drift*0.48)+k*0.28)
                +0.31*sine(2*f*(1+drift))+0.16*sine(3*f*(1+drift)))/(1+0.17*k);
        }
        const swell=0.83-0.17*Math.cos(t*tau*2);
        return Math.tanh(sum*0.53)*swell*(1-Math.exp(-16*t))*Math.min(1,(2-t)*3.2);
    })
));

const channels=10;
const form=[
    [0,1,2,3], [0,1,2,3], [0,1,2,3], [0,1,4,3],
    [1,3,0,2], [1,3,4,5], [0,1,2,3], [0,1,4,5],
    [4,1,0,5], [1,3,0,5], [1,3,0,2], [1,3,4,5],
];
// Time in sixteenths. Pairs of phrases answer each other over eight bars.
const hook=[
    [[0,76],[3,72],[6,71],[8,69],[14,72]],
    [[2,76],[5,79],[10,76],[12,72]],
    [[0,74],[3,72],[6,71],[10,67],[13,71]],
    [[0,69],[4,67],[7,62],[12,67],[14,71]],
    [[0,76],[3,72],[6,71],[8,69],[11,72],[14,76]],
    [[2,79],[5,81],[11,79],[14,76]],
    [[0,77],[3,76],[6,74],[10,69],[13,72]],
    [[0,71],[4,74],[8,76]],
];
const refrain=[
    [[0,81],[6,79],[9,76],[12,72]],
    [[0,74],[3,76],[6,79],[12,74]],
    [[0,76],[6,72],[10,69],[13,67]],
    [[0,71],[6,72],[8,74],[14,76]],
    [[0,81],[3,79],[6,76],[9,72],[12,76]],
    [[0,79],[6,74],[9,71],[12,67]],
    [[0,69],[4,72],[7,74],[12,77]],
    [[0,76],[6,74],[10,71],[14,67]],
];
const rows=form.length*64;
const score=Buffer.alloc(rows*channels*4);
function put(row,ch,s,key=s.key,vol=s.volume,effect=12,arg=vol) {
    const offset=((row%rows)*channels+ch)*4;
    const period=Math.round(s.base*2**((s.key-key)/12));
    score[offset]=(s.id&240)|(period>>8);
    score[offset+1]=period&255;
    score[offset+2]=(s.id<<4)|effect;
    score[offset+3]=arg;
}
for(const [part,bars] of form.entries()) {
    for(const [b,index] of bars.entries()){
        const at=part*64+b*16, bar=part%2*4+b;
        const quiet=part===8, sparse=quiet||part===0;
        const [root,...keys]=harmony[index];
        const drop=b===3 && [1,5,9,11].includes(part);
        const hit=(row,ch,s,n=s.key,v=s.volume)=>put(at+row,ch,s,n,v);
        hit(0,4,chords[index][0]);
        hit(0,5,chords[index][1]);
        for(const row of sparse?[0,8]:[0,4,8,12]){
            if(drop&&row>=12)continue;
            hit(row,0,kick,48,quiet?27:46);
        }
        if(!quiet) {
            for(const row of [4,12]) hit(row,1,snare,48,sparse?30:42);
            for(const row of [2,6,10,14]) hit(row,2,sparse?hat:open,48,drop?13:18);
            if(!sparse) for(const row of [1,5,7,9,13,15]) hit(row,2,hat,48,row===7?14:10);
            if(drop)for(const row of [10,11,13,14,15])hit(row,1,snare,48,14+(row-10)*4);
        }
        if(!quiet) {
            for(const row of (sparse?[0,6,10,14]:[0,2,3,6,8,10,11,14])){
                if(drop&&row>11)continue;
                hit(row,3,bass,root+(row===3||row===11?12:0),row%4===0?28:row%2?21:36);
            }
        }
        const figure=(part%2?[1,3,4,2,3,1,2,0]:[0,2,3,1,4,3,1,2]);
        for(let i=0;i<8;i++){
            if(sparse&&i%2===0)continue;
            hit(i*2,6,spark,keys[figure[i]]+12,i%3?13:19);
        }
        if(b===0 && (part%2===0||part===9))hit(0,9,crash);
        if(b===3 && [1,3,5,9].includes(part))hit(0,9,lift);
        const line=([4,5,10,11].includes(part)?refrain:hook)[bar];
        for(const [row,key] of line){
            if((part===1||quiet)&&row>3)continue;
            const volume=part===0||quiet?21:26;
            hit(row,7,voice,key,volume);
            hit(row+3,8,voice,key,Math.round(volume*0.34));
        }
    }
}
// 8xx pan. The empty effects on the first row do not retrigger instruments.
for(const [i,p] of [128,128,157,128,33,223,88,122,192,109].entries()){
    score[4*i+2]=(score[4*i+2]&240)|8;
    score[4*i+3]=p;
}
score[4*channels+2]=15;
score[4*channels+3]=120;
const header=Buffer.alloc(1084);
header.write('Periapsis / AuraGo');
for(let i=0;i<31;i++){
    const s=samples[i], offset=20+30*i;
    header.writeUInt16BE(1,offset+28);
    if(!s)continue;
    header.write(s.name,offset);
    header.writeUInt16BE(s.data.length/2,offset+22);
    header[offset+25]=s.volume;
}
header[950]=form.length;
form.forEach((v,i)=>{header[952+i]=i;});
header.write('10CH',1080);
const bytes=Buffer.concat([header,score,...samples.map(s=>s.data)]);
if(bytes.length>512*1024)throw Error('MOD too large');
mkdirSync(dest,{recursive:true});
writeFileSync(new URL('periapsis.mod',dest),bytes);
console.log('Periapsis',bytes.length,'bytes');
