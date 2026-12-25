import {
  path as p, line as l, oval as o, dot as d, box as b, group as g, rotate as r,
  shift as t, mirror as m, repeat as n, ring, shine as h, glint as star, shadow as base,
  eye, smile, wheel, steam, rock, spin, pulse,
  float, rise, twinkle, prop
} from './ink.mjs';

const flame = p('M61 35Q41 31 60 8Q79 31 61 35Z','gold')+d(60,28,4,'cream',0);
const string = l('M60 100Q51 92 62 84V63');
const bow = m(p('M60 38C15 31 38 3 48 19Q55 24 60 38Z','coral')+l('M60 38L42 26','#af3054',1.8))+d(60,37,8,'gold');
const ball = d(60,60,43,'pearl')+p('M42 54L60 42L78 54L71 74H49Z','ink')+ring(5,p('M48 20Q60 15 72 20L69 26H51Z','ink',1)+l('M60 25V43'));
const coin = (x,y)=>d(x,y,16,'gold')+d(x,y,11,'gold',1.6,'#ad5433')+star(x,y,9,'cream');
const steamPot = b(21,46,78,56,17,'teal')+m(b(10,54,18,10,5,'ink'))+l('M30 79Q31 93 47 93','#afffe9',4);
const bread = p('M19 54C-14 3 133 3 101 54V94Q100 102 89 102H31Q20 102 19 94Z','wood')+p('M27 50C-1 16 120 16 93 50V93H27Z','cream',1.4);
const mug = b(72,49,32,33,12,'cream')+b(78,56,19,17,6,'night')+p('M21 45H86Q88 95 59 99H47Q21 93 21 45Z','pearl')+o(54,45,33,8,'cream')+o(54,46,27,5,'wood',1.4)+h('M31 59l3 13');
const candle = b(39,39,42,61,6,'coral')+o(60,40,21,6,'cream')+l('M60 40V29')+p('M39 40Q47 47 67 44Q81 40 77 51Q77 68 70 61L67 51Q57 56 48 50Z','cream',1.5);
const bubbles = n(3,i=>d(43+17*i,23+(i%2)*10,4+i,'sky',1.5));
const halo = g(d(60,27,24,'#ffb53b',0),'translate(0 0)',.24);
export const life = [
 prop('tea','drink breakfast kitchen hot',base+mug+smile(52,70),rise(steam)),
 prop('pot','cooking kitchen soup meal',base+steamPot,rise(steam),rock(b(14,42,92,10,5,'night')+b(46,32,26,10,4,'wood')+h('M21 46h29'),98,48,5,1.3)),
 prop('toast','bread breakfast sandwich',base+bread+smile(60,66),rock(b(42,33,37,19,5,'gold',1.6)+h('M49 38h16'),60,43,9,3),twinkle()),
 prop('pizza','food dinner slice cheese',base,rock(p('M16 35Q60 9 104 35L60 108Z','gold')+p('M17 40L11 29Q60 -1 109 29L103 40Q60 17 17 40Z','wood')+h('M34 22Q57 12 74 19')+d(43,44,9,'red')+d(75,49,10,'red')+d(58,74,8,'red')+l('M52 56l5 4M49 34l9 1M71 68l3 -4','#40915a',4),60,61,6,3),twinkle()),
 prop('cake','birthday party celebration dessert',base+b(17,48,86,53,9,'cream')+b(17,74,86,10,2,'pink')+p('M17 59Q16 42 27 42H93Q105 43 103 58Q100 70 89 60Q78 48 72 63Q60 75 54 60Q47 52 38 61Q25 74 17 59Z','coral')+b(55,28,10,21,2,'blue'),
   rock(g(flame,'translate(18 3) scale(.7)'),60,28,8,1),twinkle()),
 prop('ice-cream','dessert summer ice waffle',p('M30 55H90L60 111Z','gold')+l('M49 90L72 61M40 77L54 61M71 90L48 61M80 77L66 61','#b26337',2),
   rock(p('M30 63Q13 60 24 44Q31 38 31 31C41 1 86 5 90 38Q111 62 88 64L76 60Q64 72 54 61Q40 70 30 63Z','pink')+smile(59,43)+h('M41 29Q45 21 55 21')+d(73,15,8,'red'),60,60,5,2.7)),
 prop('carrot','vegetables healthy diet farm rabbit',base+p('M32 44Q60 30 88 44Q84 86 55 107Q33 74 32 44Z','gold')+l('M35 55h19M42 74h13M68 64h12M60 87h8','#c96338',3),rock(p('M56 42Q22 32 31 19Q42 11 54 31C36 -4 84 1 66 29C96 1 100 37 63 42Z','leaf'),60,40,10,2.5)),
 prop('egg','breakfast protein fried food',base+p('M17 56Q16 26 49 24Q65 26 79 18Q104 18 102 51Q120 94 78 96Q57 111 33 94Q1 90 17 56Z','pearl'),pulse(d(62,60,24,'gold')+h('M46 55Q50 45 58 45',4),62,60,2,.07)),
 prop('candle','light evening flame memory',base+o(60,98,39,9,'night')+candle,pulse(halo,60,27,1.5,.18),rock(flame,60,35,10,1.1)),
 prop('umbrella','rain shelter insurance weather',base+l('M60 15V92Q60 113 42 101L40 95','#2c2a50',8)+l('M60 15V92Q60 113 42 101L40 95','#ef9d4c',3),
   rock(p('M8 62Q14 18 60 18Q106 18 112 62Q96 48 84 62Q60 46 36 62Q23 50 8 62Z','coral')+p('M36 62Q37 33 60 18Q83 33 84 62Q60 46 36 62Z','cream')+h('M23 41l12 -11'),60,19,4,3),rise(t(bubbles,-24,-5))),
 prop('gift','present birthday christmas surprise',base+b(22,45,76,58,5,'teal')+b(51,46,18,57,1,'gold')+h('M29 64V89'),float(bow+b(16,36,88,17,4,'teal')+b(50,36,20,17,2,'gold'),-4),twinkle()),
 prop('party-balloon','birthday celebration party',base+string,rock(o(60,44,32,36,'coral')+p('M60 77L54 85H66Z','red')+h('M38 40Q40 24 53 21',5)+star(73,55,9,'cream'),60,84,8,3.8)),
 prop('football','soccer goal team sport',base,spin(ball,60,60,6)),
 prop('trophy','award sport winner champion',base+b(53,61,14,32,3,'gold')+b(31,88,58,17,5,'night')+b(46,92,28,8,2,'gold',1)+m(p('M31 54Q8 47 10 26H35L37 33H19Q21 47 36 46Z','gold'))+p('M27 20H93Q91 76 60 76Q29 76 27 20Z','gold')+b(22,15,76,10,5,'cream')+h('M36 32Q37 47 43 52'),pulse(star(60,44,17,'cream'),60,44),twinkle()),
 prop('medal','reward champion prize rank',m(p('M18 10H44L70 56L50 71Z','blue')+l('M31 14L51 48','#a9fbf3',4)),rock(d(60,74,31,'gold')+d(60,74,24,'cream',1.8)+p('M60 54L66 67L81 69L70 79L73 93L60 86L47 93L50 79L39 69L54 67Z','gold'),60,45,9,3.3)),
 prop('piggy-bank','bank saving budget money',base+m(b(32,85,14,19,5,'pink'))+l('M91 67C119 73 107 47 101 59Q100 66 113 55')+o(60,68,43,29,'pink')+p('M30 50L28 30L49 43','pink')+eye(34,61)+b(9,65,21,16,6,'coral')+l('M15 71v4M23 71v4M54 46H77'),float(coin(66,22),5)),
 prop('wallet','money shopping payment cash',base,rock(b(28,24,66,42,3,'leaf')+b(34,29,54,30,3,'pine',1.5)+d(60,43,11,'gold'),58,67,13,3),b(13,46,89,55,9,'wood')+b(16,55,86,42,7,'coral')+b(72,64,37,19,8,'night')+d(82,73,4,'gold',1)+h('M24 63v18')),
 prop('cart','shopping groceries store basket',base+l('M7 25h13l12 55h65','#323056',5),rock(b(36,20,21,35,4,'teal')+d(70,34,14,'red')+p('M78 40L95 15L103 25L97 45Z','gold'),65,70,6),p('M22 39H112L99 72H32Z','sky')+l('M49 44l4 22M68 44v22M89 44l-4 22M31 55h72','#447aa2',2)+wheel(42,93,9)+wheel(88,93,9)),
 prop('parcel','package shipping delivery box',base+p('M13 44L60 59L107 44V89L60 107L13 89Z','wood')+l('M60 59V107')+p('M32 51L43 54V71L32 67Z','cream')+b(72,66,22,14,2,'pearl')+l('M76 71h13M76 75h7','#474164',1.5),rock(p('M13 44L58 29L60 59L19 72Z','cream'),13,44,11),rock(p('M60 59L107 44L100 23L57 34Z','gold'),107,44,-12),twinkle()),
 prop('suitcase','holiday vacation luggage trip',base+b(41,16,38,26,6,'night')+b(48,22,24,14,2,'pearl',1.6)+b(12,34,96,63,10,'teal')+m(b(29,34,11,63,3,'wood')+d(34,66,4,'gold',1.3)+d(31,100,6,'ink'))+r(b(46,62,23,17,1,'pearl')+d(57,70,5,'red',0),-17),
   rock(l('M78 29L92 48')+b(86,45,15,21,3,'gold')+d(93,50,2,'night',0),78,29,19,2.6))
];
