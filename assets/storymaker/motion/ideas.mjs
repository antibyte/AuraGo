import {
  path as p, line as l, oval as o, dot as d, box as b, group as g, rotate as r,
  shift as t, mirror as m, repeat as n, ring, shine as h, shadow as base, move,
  rock, spin, pulse, float, rise, twinkle, prop
} from './ink.mjs';

const bars=n(5,i=>t(b(0,0,8,[25,42,30,53,18][i],4,['teal','sky','gold','pink','leaf'][i],1.7),15*i-30,0));
const dial=d(60,62,41,'teal')+d(60,62,33,'pearl')+ring(12,l('M60 34v4','#62608a',2),60,62);
const rotor=ring(4,p('M60 60C15 41 59 3 62 27Q56 38 60 60Z','sky',1.8));
const spiral=n(4,i=>t(p('M34 0C34 13 86 13 86 26M86 0C86 13 34 13 34 26','none',4,i%2?'#e95d72':'#3aa8bd'),0,8+i*26));
const head=p('M65 19Q76 4 95 14L78 30L91 42L106 27Q117 66 81 62L37 106Q17 116 11 96L55 47Q47 27 65 19Z','sky')+d(26,95,6,'night')+h('M35 86L59 61');
const pin=p('M60 106C47 85 19 64 25 36C32 0 89 0 95 36C101 64 73 85 60 106Z','coral')+d(60,44,17,'pearl')+h('M36 33Q41 21 55 20');
export const ideas=[
 prop('robot','automation ai assistant machine',base+m(b(15,46,16,30,8,'gold'))+b(23,31,74,60,18,'teal')+b(30,40,60,40,12,'ink')+l('M60 18v12M44 93v10M76 93v10','#272344',5)+m(b(32,98,21,7,3,'night'))+l('M54 68q6 6 12 0','#86ecff',3),
   move(m(o(45,55,5,8,'sky',0)),2.8,{x:60,y:55,dx:3,sy:.3}),pulse(d(60,16,7,'coral'),60,16,1.35)),
 prop('chip','cpu processor ai technology hardware',base+ring(4,n(5,i=>t(b(0,12,6,16,2,'gold',1.7),33+i*12,0)))+b(24,24,72,72,10,'night')+b(37,37,46,46,5,'teal')+d(31,31,2,'white',0),pulse(ring(4,l('M45 45h11v7M64 45h11v7','#c3fff4',3))+d(60,60,6,'cream'),60,60,2,.07)),
 prop('satellite','space communication gps',r(m(b(6,42,36,36,3,'blue')+l('M17 44V75M30 44V75M8 60H40','#b5f5ff',2))+b(43,37,34,46,7,'gold')+d(60,60,11,'night')+d(60,60,6,'teal',1.2),-25),
   rock(p('M44 31Q59 67 92 48Z','pearl')+l('M65 44L76 23')+d(76,23,5,'coral'),58,47,10,5),twinkle()),
 prop('wifi','network wireless internet signal',base+b(15,75,90,23,8,'night')+m(l('M25 73L18 33','#2d3150',5))+n(3,i=>d(30+i*10,86,2.4,'#67f0c6',0))+h('M74 86H94'),move(n(3,i=>g(l('M-26 0Q0 -23 26 0','#178dab',7),'translate(60 '+(26+i*13)+') scale('+(1-.24*i)+')'))+d(60,64,5,'teal',0),2,{x:60,y:64,sy:.12,dim:.45})),
 prop('headphones','audio sound podcast music',l('M21 75V49C21 2 99 2 99 49V75','#25284b',13)+l('M21 75V49C21 2 99 2 99 49V75','#58b7e5',7)+m(b(12,53,22,32,8,'gold')+b(25,49,14,43,6,'night')),
   move(g(bars,'translate(58 59) scale(.43 .56)'),.9,{x:60,y:71,sy:.4})),
 prop('microphone','speech recording voice podcast',base+l('M60 79V99M40 101H80M29 52C29 95 91 95 91 52','#34345b',6)+b(39,14,42,58,21,'teal')+m(n(3,i=>l('M41 '+(33+10*i)+'h10','#202946',3)))+h('M51 24l7 -4'),pulse(m(l('M22 22q-9 10 0 20M14 15Q1 32 14 49','#da5363',3)),60,35,1.2,.09)),
 prop('radio','broadcast news audio signal',base+l('M33 42L81 10','#2b3052',4)+d(81,10,4,'red')+b(11,39,98,60,11,'gold')+b(18,46,84,13,3,'cream')+n(14,i=>l('M'+(21+6*i)+' 48v4','#764551',1.5))+b(18,66,50,24,4,'wood')+n(7,i=>l('M'+(24+i*6)+' 71v14','#382947',3))+d(86,78,13,'night')+d(86,78,8,'teal'),move(l('M59 48V57','#eb3653',4),4,{dx:31})),
 prop('film','video cinema movie film reel',base+b(11,53,96,50,5,'night')+n(3,i=>l('M24 '+(70+i*11)+'h50','#a9cade',2))+b(78,66,17,28,2,'teal'),rock(r(b(11,36,96,17,3,'pearl')+n(5,i=>l('M'+(20+i*18)+' 40l-6 9','#333754',6)),-11,11,53),12,53,9,2.2),d(18,53,6,'gold')),
 prop('gamepad','games controller console',base,rock(p('M17 46C26 19 43 34 60 34C80 34 95 16 104 48L114 79C115 103 96 102 83 78H37C26 101 4 105 6 79Z','plum')+l('M24 55h20M34 45v20','#292c51',8)+d(81,49,6,'gold')+d(94,59,6,'teal')+l('M52 65h6M63 65h6','#312556',3),60,65,6,2.3),twinkle()),
 prop('fan','cooling summer ventilation',base+b(52,66,16,34,3,'night')+b(32,96,56,9,4,'teal')+d(60,49,40,'pearl')+d(60,49,34,'night'),spin(t(rotor,0,-11),60,49,2.25),d(60,49,7,'gold')),
 prop('magnet','physics attraction science force',base,rock(p('M20 22H44V65A16 16 0 0 0 76 65V22H100V65A40 40 0 0 1 20 65Z','red')+m(b(20,21,24,20,2,'pearl')),60,65,6,3),pulse(m(l('M18 10L11 7M43 12L49 6','#499bdd',3)),60,20)),
 prop('flask','chemistry science experiment laboratory',base+p('M48 20H72V48L102 90Q110 103 93 103H27Q10 103 18 90L48 48Z','pearl')+p('M39 69Q51 76 78 65L96 95H24Z','teal',1.7)+b(42,14,36,10,4,'blue')+h('M55 32v18l-8 10',3),rise(d(45,83,4,'sky',1)+d(63,61,6,'teal',1)+d(63,42,3,'pearl',1.5))),
 prop('dna','biology genetics science helix',move(n(8,i=>l('M38 '+(13+i*13)+'h44','#838cb9',3))+spiral,4,{x:60,y:60,sx:.18}),twinkle()),
 prop('telescope','astronomy observe explore',base+l('M60 59V104M60 63L31 104M60 63L89 104','#393357',6),rock(r(b(12,45,33,13,3,'gold')+b(28,38,47,26,4,'teal')+b(62,32,39,37,5,'blue')+b(94,29,11,43,4,'night')+h('M37 44h18M67 39h18'),-28),60,60,9,5),d(60,60,8,'gold'),twinkle()),
 prop('magnifier','search glass detective inspect',base,move(r(b(54,58,16,55,7,'wood')+d(62,40,33,'gold')+d(62,40,26,'sky')+h('M44 36Q46 25 60 22',4)+h('M44 44v2'),-37),3,{dx:6,dy:3}),twinkle()),
 prop('compass','navigation north adventure',d(60,60,47,'wood')+d(60,60,41,'cream')+ring(16,l('M60 23v6','#69546a',2)),rock(r(p('M60 26L49 60H71Z','coral')+p('M60 94L49 60H71Z','teal')+d(60,60,5,'gold'),34),60,60,18,3.8)),
 prop('map-pin','location gps destination route',base+p('M14 75L45 80L77 74L104 81L113 103L81 96L43 107L8 99Z','leaf')+l('M45 81L43 107M77 74L81 96'),float(g(pin,'translate(13 -2) scale(.78)'),5,2)),
 prop('tools','repair wrench settings workshop',base,rock(head,60,60,12,2.7),twinkle()),
 prop('stopwatch','time sports deadline speed',base+b(54,14,12,18,3,'night')+b(46,8,28,10,4,'coral')+dial,spin(l('M60 62V40','#e83850',4)+d(60,62,5,'gold'),60,62,6)),
 prop('target','aim goal focus strategy',base+d(55,64,42,'red')+d(55,64,32,'pearl')+d(55,64,22,'red')+d(55,64,11,'pearl'),move(l('M55 64L97 22','#2d2c50',5)+p('M84 34V20L100 6L101 19L114 20L98 35Z','teal')+l('M86 33L101 19'),2.3,{dx:4,dy:-4}))
];
