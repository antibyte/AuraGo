import {
  path as p, line as l, oval as o, dot as d, box as b, group as g, rotate as r,
  shift as t, mirror as m, repeat as n, ring, shine as h, shadow as base, eye,
  smile, move, rock, pulse, rise, prop
} from './ink.mjs';

const whiskers=m(l('M36 58L14 54M36 64L13 69','#393255',1.8));
const nose=p('M54 57Q60 54 66 57Q64 63 60 63Q56 63 54 57Z','ink',1)+l('M60 63Q54 70 50 64M60 63Q66 70 70 64','#392946',1.8);
const look=m(eye(43,49,5)+o(37,56,4,2,'#fc968e',0));
const paws=c=>m(o(46,99,11,6,c)+l('M43 101v3M48 101v3','#855f69',1.3));
const body=c=>o(60,79,26,24,c)+o(60,86,17,14,'cream',0)+paws('cream');
const tail=(c,tip)=>rock(p('M74 90Q105 97 91 61C87 45 110 46 109 68Q113 107 75 102Z',c)+p('M91 61C87 45 110 46 109 68L99 63L96 67Z',tip,1.5),78,94,12,1.6);
const ears=c=>m(p('M24 46L28 12L49 31Z',c)+p('M29 36L31 21L41 31Z','pink',0));
const pawWave=rock(o(83,78,10,14,'cream')+d(83,80,5,'pink',0)+n(3,i=>d(78+i*5,72+(i===1?-2:0),2,'pink',0)),79,93,15,1.3);
const fur=o(60,50,35,27,'gold')+m(p('M28 48Q40 46 60 65V76Q35 76 28 48Z','cream',0));
const beak=p('M53 54L67 54L60 64Z','gold',1.8);
const wings=c=>m(p('M39 62Q14 61 24 96Q42 91 44 69Z',c));
const feet=m(o(45,99,12,5,'gold'));
const bubbles=rise(d(24,22,6,'sky',1.8)+d(38,13,3,'pearl',1.4)+d(34,35,4,'teal',1.5));
const tentacle=p('M32 64Q14 72 12 95Q30 84 41 74Z','pine');
const wing=p('M55 48Q27 8 18 25Q6 48 55 54Z','sky',2)+h('M24 27L35 31');
export const animals=[
 prop('cat','pet kitten meow haustier',base,tail('gold','cream'),body('gold')+ears('gold')+fur+look+nose+whiskers+l('M54 26l2 9M65 26l-2 9','#b65e35',3),pawWave),
 prop('dog','puppy pet bark haustier',base,tail('wood','cream'),body('wood'),rock(o(60,49,34,29,'cream')+o(43,44,12,17,'wood',0)+m(p('M40 25C21 9 8 52 17 64Q32 69 40 25Z','wood'))+look+p('M53 64Q60 80 67 64Z','pink',2)+nose,60,74,7,3.8)),
 prop('rabbit','bunny easter meadow hare',base+body('pearl'),rock(o(43,31,11,26,'pearl')+o(43,30,5,19,'pink',0),44,53,-10,2.4),rock(o(77,31,11,26,'pearl')+o(77,30,5,19,'pink',0),76,53,9,2.7),o(60,59,35,24,'pearl')+t(look+nose+whiskers,0,9)),
 prop('fox','woods wildlife clever forest',base,rock(p('M68 97Q92 91 95 59Q96 44 111 33Q116 108 68 103Z','coral')+p('M96 56Q99 41 111 33L112 65L104 57L100 61Z','cream',1.5),77,98,8,2.8),body('coral'),
   rock(ears('coral')+p('M18 54Q26 26 60 26Q94 26 102 54L60 80Z','coral')+m(p('M21 54Q38 49 60 62V78Z','cream',0))+look+t(nose,0,3),60,73,-6,3.6)),
 prop('bear','teddy honey wild forest',base+body('wood')+m(d(32,29,14,'wood')+d(32,29,7,'cream',0))+o(60,50,37,29,'wood')+o(60,60,17,12,'cream',0)+look+nose,pawWave),
 prop('panda','bamboo conservation wildlife',base+body('ink')+m(d(30,27,15,'ink'))+o(60,48,39,31,'pearl')+m(r(o(42,49,11,15,'night',0),29,42,49))+look+nose,
   rock(l('M17 104L34 44','#278159',5)+p('M28 65Q5 66 7 44Q27 47 28 65Z','leaf')+p('M33 53Q22 32 41 26Q46 41 33 53Z','pine'),18,101,6,2.6),o(32,81,12,9,'ink')),
 prop('lion','safari jungle king strength',base+body('gold'),rock(ring(12,o(60,25,12,18,'wood',1.8),60,50)+o(60,50,35,35,'wood',0)+m(d(37,34,10,'gold'))+o(60,51,28,25,'gold')+o(60,60,15,12,'cream',0)+look+nose,60,73,6,3.2)),
 prop('elephant','safari memory zoo',base+b(36,52,48,48,14,'blue')+m(b(34,85,23,19,6,'sky')+o(28,49,23,30,'blue')+o(25,49,13,19,'plum',0))+o(60,48,30,29,'sky')+look,
   rock(p('M50 61Q47 103 80 90L77 78Q65 86 69 61','sky')+l('M56 70h8M57 77l6 -1','#427294',2),60,62,15,2.6)),
 prop('owl','knowledge education night wisdom',base+feet+o(60,69,34,32,'wood')+o(60,78,23,20,'cream',0)+wings('wood')+m(l('M49 81l4 4 4 -4','#aa714b',2.4)),
   rock(p('M23 14L47 24H73L97 14L94 51Q88 73 60 72Q32 73 26 51Z','wood')+m(d(42,45,19,'cream')+d(42,45,12,'gold',1.6)+eye(42,45,9))+beak,60,68,12,3.5)),
 prop('penguin','polar antarctica winter ice',base+feet+o(60,59,33,43,'ink')+wings('night')+o(60,74,24,24,'pearl',0)+m(o(48,48,15,17,'pearl',0))+look+beak,
   rock(p('M72 71Q85 79 105 60L106 77Q94 92 70 80Z','red')+l('M96 69L99 80','#ffb56f',3),73,76,11,2),b(28,65,64,12,6,'coral')),
 prop('bird','song flight robin nature',p('M44 62L11 46L19 77L44 82Z','teal')+o(59,64,36,26,'blue')+d(78,47,22,'blue')+p('M76 58Q100 63 80 83Q55 98 47 73Z','cream',0)+eye(84,43,5)+p('M98 45L113 53L96 55Z','gold')+l('M54 90v7h7M69 90v7h7'),
   rock(p('M66 61Q42 61 24 28Q7 56 34 71Q48 79 66 61Z','sky')+h('M30 50l17 14'),64,61,23,1.15)),
 prop('butterfly','insect spring change metamorphosis',
   move(m(p('M60 60C5 -52 -12 65 34 67C-5 105 53 120 60 72Z','plum')+p('M50 55Q17 5 17 44Q24 62 50 55Z','pink',1.6)+d(37,82,9,'gold')+d(26,41,5,'cream',0)),1.5,{x:60,y:60,sx:.14}),
   l('M60 44Q56 22 46 19M60 44Q64 22 74 19')+o(60,63,7,29,'ink')+d(60,43,9,'night')+m(d(57,42,1.6,'white',0))),
 prop('bee','insect pollination honey garden',rock(wing+r(wing,40,55,51),55,52,12,.55),p('M22 58L7 67L25 72Z','ink')+o(55,66,38,25,'gold')+l('M34 50Q26 68 35 83M53 46Q43 69 53 86','#30314c',9)+l('M81 42L75 28M91 45L99 31')+d(84,60,22,'gold')+smile(84,61)),
 prop('ladybug','beetle insect luck ladybird',base+m(l('M34 52L16 43L11 46M30 66L12 67L8 72M34 85L18 95L18 100','#332a48',3))+d(60,33,21,'ink')+m(d(52,27,4,'white',0)+eye(52,28,2))+o(60,68,35,36,'ink'),move(m(p('M60 33Q15 36 23 84Q33 107 60 103Z','red')+d(38,61,7,'ink',0)+d(46,84,8,'ink',0)+h('M36 48l6 -4')),2.2,{x:60,y:33,sx:.055,sy:-.035})),
 prop('snail','patience slow garden',base+p('M9 99Q39 83 66 88Q80 82 75 49H96Q101 90 107 95Q105 109 9 99Z','leaf')+l('M82 54L76 30M94 55L102 29','#354764',4)+mEyes()+l('M83 64Q89 70 95 63'),
   rock(d(44,63,30,'gold')+l('M52 91C15 80 21 41 48 44C77 47 64 84 45 76C31 71 38 55 49 59Q55 63 49 67','#b65246',4)+h('M23 53Q28 43 37 41'),44,63,13,3.4)),
 prop('frog','pond nature jungle amphibian',base+m(o(27,86,19,14,'pine')+o(27,98,19,6,'leaf'))+o(60,79,29,25,'pine'),pulse(o(60,79,20,19,'cream'),60,84,2,.12),o(60,58,39,23,'leaf')+m(d(39,39,18,'leaf')+d(39,39,13,'pearl',1)+eye(39,39,9))+l('M37 59Q60 80 83 59')),
 prop('fish','aquarium water goldfish',rock(p('M43 61L9 39Q16 62 8 85Z','coral')+l('M19 54L34 62L19 72','#ae3a59',1.8),41,61,20,1.4),p('M45 42Q37 11 76 34L88 52M46 81Q49 107 78 83Z','coral')+o(67,61,39,27,'gold')+l('M73 40Q58 60 73 82','#d66b37',3)+eye(87,58,6)+l('M91 70Q97 73 101 68'),rock(p('M61 60Q35 48 43 70Q57 81 61 60Z','coral'),60,60,16,1.7),bubbles),
 prop('whale','ocean mammal blue sea',rock(p('M26 70Q-3 63 8 38Q17 39 22 48Q23 34 39 32Q46 49 26 70Z','blue'),26,66,13,2.9),p('M19 57Q38 73 50 55C73 12 123 49 107 81C93 116 11 103 19 57Z','blue')+p('M33 86Q84 98 108 72Q104 96 76 99Q45 101 33 86Z','sky')+eye(87,65,5)+h('M62 50Q70 44 79 45'),rise(l('M71 30Q68 13 53 18M75 30Q77 9 92 17M73 25V9','#32b9c9',4))),
 prop('turtle','ocean reptile patience',rock(tentacle+g(tentacle,'translate(95 103) scale(-.76 -.76)'),60,60,12,2.7),o(52,62,40,27,'pine')+p('M26 59L41 42H63L78 62L65 76H40Z','leaf')+l('M41 42L34 37M63 42L71 39M26 59L13 57M40 76L34 84M65 76L72 84')+d(93,56,18,'leaf')+eye(98,52,4)+l('M95 63Q100 69 108 62'),rock(t(tentacle,30,0),67,68,-17,2.5),bubbles),
 prop('octopus','ocean sea underwater tentacles',move(n(5,i=>t(p('M-8 0Q-16 31 2 28Q12 26 7 18Q3 23 5 0Z','plum',2),23+i*19,71)),2,{x:60,y:69,sx:.1,sy:.2}),o(60,51,41,36,'pink')+smile(60,58)+h('M31 40Q35 29 47 28',4)+d(83,34,4,'#ffe9d3',0),bubbles)
];
function mEyes(){return d(76,30,9,'pearl')+eye(78,30)+d(102,29,9,'pearl')+eye(104,29);}
