// Shared cut-paper palette. Silhouettes, highlights and mechanical pivots use the same 120-unit artboard.
const colors = {
  teal: '80f3da 23bec0 177392', blue: '9deaff 499af4 4547a6', sky: 'ecffff 9addff 62a6ed',
  night: '6478af 364271 212440', ink: '4a517c 272943 151831', pearl: 'ffffff e7f5fc aac3e2',
  gold: 'fff5a8 ffb734 e87727', coral: 'ffb192 ff7168 d23865', pink: 'ffe0ef fa86b3 c43d88',
  plum: 'dec9ff 9e76f3 6146b4', wood: 'f4c18b c17c50 7d4442', cream: 'fffef1 ffe8b7 f3b16d',
  leaf: 'e0fc87 7ecc4e 329466', pine: '96e9ae 35b289 197174', red: 'ff8e88 eb4053 ac2955'
};
const defs = Object.entries(colors).map(([id, stops]) =>
  '<linearGradient id="'+id+'" x1="20%" y1="0%" x2="70%" y2="100%">'+stops.split(' ').map((color,i)=>
    '<stop offset="'+[0,57,100][i]+'%" stop-color="#'+color+'"/>').join('')+'</linearGradient>').join('');
const paint = color => colors[color] ? 'url(#'+color+')' : color;
const edge = '#2c2a50';
const style = (fill, width, stroke) => ' fill="'+paint(fill)+'" stroke="'+(width ? paint(stroke) : 'none')+'" stroke-width="'+width+'"';
export const svg = body => '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 120 120"><defs>'+defs+'</defs><g stroke-linecap="round" stroke-linejoin="round">'+body+'</g></svg>';
export const path = (d, c, w=2.4, s=edge) => '<path d="'+d+'"'+style(c,w,s)+'/>';
export const line = (d, c=edge, w=2.4) => path(d,'none',w,c);
export const oval = (x,y,rx,ry,c,w=2.4,s=edge) => '<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'"'+style(c,w,s)+'/>';
export const dot = (x,y,r,c,w=2.4,s=edge) => oval(x,y,r,r,c,w,s);
export const box = (x,y,width,height,r,c,w=2.4,s=edge) => '<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" rx="'+r+'"'+style(c,w,s)+'/>';
export const group = (body,transform,alpha=1) => '<g transform="'+transform+'" opacity="'+alpha+'">'+body+'</g>';
export const rotate = (body,a,x=60,y=60) => group(body,'rotate('+a+' '+x+' '+y+')');
export const shift = (body,x,y) => group(body,'translate('+x+' '+y+')');
export const mirror = body => body+group(body,'translate(120 0) scale(-1 1)');
export const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
export const ring = (n,body,x=60,y=60) => repeat(n,i=>rotate(body,360*i/n,x,y));
export const shine = (d,w=2.5) => line(d,'#fff9e7',w);
export const glint = (x,y,r=7,c='gold') => group(path('M0 -10 Q1 -1 8 0 Q1 1 0 10 Q-1 1 -8 0 Q-1 -1 0 -10Z',c,1.4),'translate('+x+' '+y+') scale('+r/10+')');
export const shadow = oval(60,106,38,5,'#352456',0).replace('<ellipse','<ellipse opacity=".16"');
export const eye = (x,y,r=4) => dot(x,y,r,'#272344',0)+dot(x-1,y-1,r*.37,'white',0);
export const smile = (x,y) => shift(eye(-11,-3)+eye(11,-3)+line('M-4 3 Q0 8 4 3')+mirrorCheek(),x,y);
const mirrorCheek = () => oval(-16,3,4,2,'#fd8c7d',0)+oval(16,3,4,2,'#fd8c7d',0);
export const wheel = (x,y,r=12) => dot(x,y,r,'ink')+dot(x,y,r*.66,'pearl',1.6)+ring(5,line('M'+x+' '+y+'v-'+r*.55,'#575889',1.5),x,y)+dot(x,y,r*.24,'gold',1.4);
export const sparks = glint(18,30,9)+glint(99,16,6,'pearl')+glint(106,45,10)+dot(29,15,2,'#ec8e4a',0);
export const steam = line('M46 35c-12 -11 9 -15 0 -25M61 31c-10 -10 8 -14 0 -24M76 35c-9 -10 8 -13 1 -22','#628bad',4)+shine('M45 34c-12 -11 9 -15 0 -25M60 30c-10 -10 8 -14 0 -24M75 34c-9 -10 8 -13 1 -22',2);
export const move = (body,seconds,track) => ({body,seconds,...track});
export const rock = (body,x,y,angle=10,seconds=2) => move(body,seconds,{x,y,angle});
export const spin = (body,x=60,y=60,seconds=5) => move(body,seconds,{x,y,turn:1});
export const pulse = (body,x=60,y=60,seconds=2,amount=.13) => move(body,seconds,{x,y,grow:amount,dim:.32});
export const float = (body,dy=4,seconds=2.6) => move(body,seconds,{dy});
export const rise = body => move(body,2.4,{dy:-5,dx:2,dim:.48});
export const twinkle = () => pulse(sparks,60,30,2.2,.06);
export const prop = (id,tags,...layers) => ({id,tags:tags.split(' '),layers:layers.map(l=>typeof l==='string'?{body:l}:l)});
