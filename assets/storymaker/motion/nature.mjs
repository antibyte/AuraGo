import {
  path as p, line as l, oval as o, dot as d, box as b, group as g, rotate as r,
  shift as t, mirror as m, repeat as n, ring, shine as h, glint as star, shadow as base,
  smile, move, rock, spin, pulse, float, rise,
  twinkle, prop
} from './ink.mjs';

const cloud = p('M26 69C-2 68 3 35 27 35C34 7 76 8 82 32C108 23 126 67 95 69Z','pearl')+h('M35 32Q46 14 65 23M15 48Q17 43 23 43',4);
const drops = n(5,i=>t(p('M0 0Q-9 12 0 12Q8 12 0 0Z','blue',1.6),24+i*18,78+i%2*13));
const flame = p('M37 99Q11 77 39 48L42 61Q60 45 52 13Q85 31 79 60L90 47Q111 96 65 101Z','coral');
const leaf = p('M60 67Q23 70 16 32Q54 28 60 67Z','leaf')+l('M33 46L60 67','#258365',2);
const petal = p('M60 45Q39 19 60 12Q81 19 60 45Z','gold',1.7);
const waves = p('M8 80Q20 88 34 78T60 78T86 78T112 78L110 94Q98 99 84 92Q72 100 59 92Q46 100 33 92Q20 98 10 92Z','teal')+h('M19 87l7 -1M69 86q5 2 10 0');
const trees = n(4,i=>t(p('M0 0l-9 17h5l-8 13h24L5 17H9Z',i%2?'pine':'teal',1.7),19+i*26,70-i%2*9));
const snow = ring(6,l('M60 60V16M60 37L48 25M60 37L72 25','#32396d',7))+ring(6,l('M60 60V16M60 37L48 25M60 37L72 25','#a4ecff',3.3))+d(60,60,10,'pearl');
export const nature = [
 prop('rain','weather wetter water regen cloud',cloud,float(drops,5,1.15)),
 prop('storm','weather gewitter electricity bolt',float(cloud,2),pulse(p('M56 49L84 47L64 73H77L39 111L48 83H34Z','gold')+h('M59 55h12'),56,74,1.55,.08)),
 prop('snowflake','winter ice frost snow',spin(snow,60,60,16),twinkle()),
 prop('rainbow','weather hope pride farben',n(6,i=>l('M'+(12+i*6)+' 83a'+(48-i*6)+' '+(48-i*6)+' 0 0 1 '+(96-i*12)+' 0',['#ee5274','#ff934d','#ffdc67','#66d898','#54b1ff','#9971eb'][i],7)),
   float(g(cloud,'translate(0 63) scale(.43)'),2),float(g(cloud,'translate(68 63) scale(.43)'),-3),twinkle()),
 prop('tornado','whirlwind weather wind hurricane',n(4,i=>r(b(9+i*9,17+i*20,102-i*19,18,9,['sky','blue','teal','night'][i])+h('M'+(19+i*9)+' '+(23+i*20)+'h18'),-6)),
   move(l('M6 48Q16 56 48 53M67 70Q102 68 110 61M22 90Q37 98 71 96','#399ecc',3),1.2,{dx:6,dy:2}) ,rock(p('M62 88L41 109L45 88Z','night'),55,88,26,1.5)),
 prop('campfire','fire camping heat flame feuer',base+m(r(b(23,88,74,15,7,'wood')+o(30,95,6,7,'cream'),17,60,95)),move(flame,1.5,{x:60,y:94,angle:4,sy:.08}),
   rock(p('M49 94Q33 78 54 62L55 70Q66 62 65 46Q91 81 70 94Q60 100 49 94Z','gold',1.5)+p('M52 91Q49 85 64 73Q76 99 52 91Z','cream',0),60,96,-9,.84),rise(star(34,31,6)+star(91,26,8))),
 prop('volcano','eruption lava mountain geology',base+p('M9 99Q36 68 42 39H77Q89 76 111 99Z','night')+p('M39 49L31 74L44 65L52 95L61 61L72 88L80 60L90 74L79 46Z','wood',0),
   pulse(p('M40 39Q59 33 79 39L86 62Q78 69 70 50L66 74Q57 81 53 53L40 63Q31 67 40 39Z','coral')+h('M48 42H69'),60,40,1.8,.06),rise(d(57,22,10,'pearl')+d(72,19,8,'pearl')+d(41,15,5,'coral'))),
 prop('mountains','hiking alps landscape summit snow',base+p('M6 96L35 42L47 53L70 17L113 96Z','blue')+p('M23 64L35 42L47 53L35 69L32 60Z','pearl')+p('M45 55L70 17L89 53L73 46L67 56L59 44Z','pearl')+trees,move(g(cloud,'translate(3 5) scale(.39)'),5,{dx:6})),
 prop('wave','sea ocean water beach meer',p('M8 89C40 82 25 6 94 27C63 33 72 79 107 80L110 97H9Z','blue')+p('M12 88Q46 85 48 54Q46 95 103 89L104 96H12Z','sky',0),
   rock(p('M37 46C52 6 113 12 105 53Q94 39 91 56Q79 43 68 49L65 37L54 50L51 39Z','pearl')+d(81,61,4,'sky'),61,50,6,3),float(waves,3)),
 prop('waterfall','rainforest river water cliffs',base+m(p('M6 98L13 43L25 40L30 20L52 22V100Z','pine')+p('M10 58L27 52L35 70L33 100H10Z','night')),
   p('M41 25H79L94 99H26Z','sky'),float(h('M46 40L41 75M59 32V62M74 49L79 78',4),6,1.35),float(n(6,i=>d(25+i*14,94+i%2*4,11,'pearl',1.6)),2,1.8)),
 prop('seedling','growth ecology sprout garden seed',base+o(60,95,37,11,'wood')+l('M60 94V46','#246c57',6),rock(leaf,60,67,6,3.8),rock(g(leaf,'translate(120 -21) scale(-1 1)'),60,46,-7,4.2),twinkle()),
 prop('sunflower','garden summer blossom pollen',base+l('M60 100V48','#245e53',7)+t(leaf,0,23),rock(ring(12,petal,60,46)+d(60,46,19,'wood')+ring(12,d(60,33,1.7,'#ffe29d',0),60,46)+smile(60,47),60,96,5,3.7)),
 prop('pine','forest evergreen winter fir christmas',base+b(51,78,18,26,3,'wood'),rock(p('M60 10L32 44H42L20 70H33L12 92Q60 101 108 92L87 70H100L78 44H88Z','pine')+p('M32 44L60 10L88 44Q62 54 32 44Z','leaf')+l('M33 70Q61 78 87 70')+h('M47 36L59 21M40 59l7 -7'),60,99,3,4.6)),
 prop('cactus','desert drought plant heat',base+p('M45 80V62Q13 63 13 42V31Q21 20 30 31V40Q30 46 45 45V28C45 3 75 3 75 28V55Q90 57 90 43V39Q97 29 105 39V51Q105 72 75 71V85Z','pine')+h('M54 26V67M65 30V67M21 33V43')+p('M33 77H87L80 104H40Z','coral')+b(29,72,62,11,5,'gold'),pulse(g(ring(6,petal,60,46)+d(60,46,10,'pink'),'translate(55 2) scale(.39)'),78,20)),
 prop('mushroom','autumn fungi forest toadstool',base+p('M45 55Q48 73 37 96Q57 112 83 96Q72 71 75 54Z','cream')+smile(60,80),rock(p('M15 59C5 32 43 13 60 13S115 32 105 59Q60 74 15 59Z','red')+o(36,38,10,8,'#fff6dd',0)+d(65,49,9,'white',0)+d(82,31,6,'#fff6dd',0)+h('M46 23L55 21'),60,61,6,3)),
 prop('island','vacation palm tropical beach',o(60,96,51,13,'teal')+o(60,90,39,12,'cream')+p('M47 90Q70 64 62 33H72Q84 65 62 91Z','wood')+l('M63 63l10 3M57 77l10 3'),rock(n(5,i=>r(p('M66 40Q37 40 29 55Q30 24 66 40Z',i%2?'leaf':'pine',1.8),i*43,66,40))+d(61,44,6,'wood')+d(73,45,6,'wood'),66,40,6,3.7)),
 prop('crystal','gem diamond mineral ice treasure',base+m(r(p('M39 99L24 58L33 42L45 53L54 99Z','plum')+h('M33 52l5 23'),-10,46,94))+p('M47 102L38 39L58 12L80 37L72 102Z','teal')+p('M38 39L58 12L80 37L63 47Z','sky')+l('M63 47L60 101')+h('M46 45L50 85'),twinkle()),
 prop('planet','space saturn astronomy orbit',float(d(60,60,36,'plum')+r(l('M31 49Q57 57 89 49M34 76Q62 83 87 76','#ffc49b',6),-20),2),rock(r(p('M27 51C-27 53 3 72 60 72S147 53 93 51L93 56C120 60 98 63 60 63S0 60 27 56Z','gold'),-20),60,60,8,7),twinkle()),
 prop('comet','meteor stars space speed',move(p('M17 79Q20 38 108 12L82 39L105 33L52 95Z','coral')+p('M25 79L81 35L58 63L77 56L43 89Z','gold',0),1.4,{dx:3,dy:-3}),float(d(39,81,22,'night')+d(31,74,6,'#343553',1.5)+d(44,88,5,'#515a87',1)+h('M26 68L32 64'),2),pulse(star(87,78)+star(35,24),60,60,1)),
 prop('constellation','night star galaxy sky',l('M13 56L37 29L59 50L79 35L104 68L65 90L59 50','#6c71b0',3),pulse(star(13,56,11)+star(37,29,12)+star(59,50,16)+star(79,35,9)+star(104,68,12)+star(65,90,13),60,60,3,.04),twinkle())
];
