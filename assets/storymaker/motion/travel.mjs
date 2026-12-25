import {
  path as p, line as l, dot as d, box as b, shift as t, mirror as m, repeat as n,
  ring, shine as h, shadow as base, wheel, move, rock, spin,
  pulse, float, rise, twinkle, prop
} from './ink.mjs';

const win=(x,y,w=14,a=19)=>b(x,y,w,a,3,'sky',2)+h('M'+(x+4)+' '+(y+7)+'l3 -3',1.8);
const windows=(k,x,y,step=18)=>n(k,i=>win(x+i*step,y));
const roll=(x,y=87,size=11)=>spin(wheel(x,y,size),x,y,1.8);
const foam=l('M9 99q8 6 17 0t17 0t17 0t17 0t17 0t17 0','#1585ba',4);
const hull=p('M9 77H111L95 96H28Z','red')+h('M22 83H99');
const roof=p('M12 47L60 10L108 47Z','coral')+h('M46 29L60 19');
const flag=move(p('M60 29V8Q75 3 90 14Q76 25 60 21Z','coral'),2,{x:60,y:15,sx:.14});
const tower=b(39,44,42,58,4,'cream')+win(53,54)+b(51,84,18,18,8,'wood');
const flame=p('M45 77Q35 93 60 113Q84 90 75 77Z','coral')+p('M51 80L60 102L68 80Z','gold',0);
const sail=p('M54 12V73H16Q25 37 54 12Z','cream')+p('M64 24Q91 37 99 73H64Z','teal')+h('M72 40l13 16');
export const travel=[
 prop('bus','school transport transit city',base+b(8,28,104,57,12,'gold')+windows(4,14,37)+win(87,37,19,32)+l('M11 70H77M81 33V83')+b(99,73,11,7,3,'cream',1.5)+h('M23 32H68'),roll(30),roll(89)),
 prop('train','rail railway transport travel metro',base+b(9,64,99,21,6,'night')+p('M10 73V33H76Q96 33 111 64L108 74Z','pearl')+windows(3,17,40)+p('M75 41H88L102 59H75Z','blue')+l('M13 67H107','#e9555f',5)+l('M41 32L59 19H31M27 15H69'),roll(29,88,9),roll(82,88,9)),
 prop('truck','delivery cargo logistics shipping van',base+b(7,28,63,52,5,'teal')+p('M70 46H95L111 64V82H70Z','coral')+p('M79 52H93L103 65H79Z','sky')+b(8,79,105,9,4,'night')+l('M24 55h29l-9 -9M53 55l-9 9','#fffada',5),roll(30,89),roll(91,89)),
 prop('ambulance','emergency medicine hospital rescue',base+b(8,38,69,46,7,'pearl')+p('M77 46H96L112 70V84H77Z','teal')+win(81,51,14,14)+l('M30 59H52M41 48V70','#fa485c',8)+l('M9 77H111','#ef5056',4),pulse(b(63,26,16,12,4,'red')+l('M57 18l-6 -5M71 17v-8M85 18l6 -5','#ef5e53',4),71,32,1.3,.09),roll(28),roll(90)),
 prop('scooter','motorbike commute delivery transport',base+wheel(28,85,16)+wheel(92,85,16)+p('M12 80Q10 51 49 51L57 73H73L84 34H97L91 66Q66 66 66 87H44Q40 72 12 80Z','coral')+b(21,46,34,10,5,'ink')+l('M90 36L79 25H68M88 61L93 85','#292d4e',5)+h('M23 64l12 -4'),pulse(d(96,36,9,'gold')+p('M104 32L114 27V45L104 41Z','cream',0),96,36)),
 prop('plane','airplane flight airport travel',float(p('M6 38L23 38L38 53H93Q114 54 114 66Q110 73 91 73H27L12 66Z','pearl')+p('M33 53L8 53V38H21Z','coral')+p('M58 53L40 23H52L86 53Z','blue')+p('M52 67L27 97H44L83 67Z','blue')+n(6,i=>d(40+i*9,60,2.5,'#2c4267',0))+l('M100 58l7 3'),4,3.8),move(l('M12 83H32M7 92H21M78 83H100','#369dc6',3),1.6,{dx:-5,dim:.5})),
 prop('helicopter','flight rescue air',l('M45 88l-5 10M84 88l5 10M29 99H99l7 -6M68 29V49','#34365b',4)+p('M42 60L15 52V67L40 78Q48 92 92 89Q124 83 99 56Q88 41 59 44Z','gold')+p('M71 50Q99 47 106 71H71Z','blue')+win(51,54,13,16),
   move(b(23,24,90,6,3,'night'),.72,{x:68,y:27,sx:.12}),spin(ring(3,l('M17 57V43','#40385b',5),17,57)+d(17,57,4,'coral'),17,57,.95)),
 prop('balloon','hot air balloon adventure flight travel',l('M37 67L49 90M83 67L71 90M60 74V89')+b(45,87,30,19,5,'wood')+b(42,85,36,7,3,'gold')+l('M53 95v7M61 95v7M69 95v7'),rock(p('M46 78C-45 -16 165 -16 74 78Z','coral')+p('M52 77C8 -16 112 -16 68 77Z','cream')+p('M57 76Q41 43 60 8Q79 43 63 76Z','gold',0)+b(45,72,30,7,3,'night'),60,84,5,4.7)),
 prop('sailboat','ocean sailing sea ship holiday',rock(hull+l('M59 12V76','#48334d',4)+sail,60,86,6,4),float(foam,3)),
 prop('submarine','sea deep diving underwater',p('M52 47V29H64V18H79V28H73V49M33 72L8 53V90Z','teal')+b(19,43,94,50,24,'gold')+n(3,i=>d(43+i*25,67,10,'night')+d(43+i*25,67,7,'sky',1)+h('M'+(40+i*25)+' 65l2 -2',1.5))+h('M43 49H86'),rise(d(23,28,7,'sky')+d(38,17,4,'sky')+d(12,40,3,'teal'))),
 prop('rocket','space launch startup flight',move(flame,1.1,{x:60,y:78,sy:.18,sx:-.12}),m(p('M45 52Q21 61 26 94L44 79Z','coral'))+p('M44 83Q25 42 60 8Q95 42 76 83Z','pearl')+p('M44 30Q49 15 60 8Q71 15 76 30Z','coral')+d(60,49,13,'night')+d(60,49,9,'teal',1.5)+h('M56 47l3 -3')+b(41,76,38,9,4,'night'),twinkle()),
 prop('lighthouse','coast beacon navigation harbour',base+p('M39 99L49 36H71L81 99Z','pearl')+p('M44 66L73 50L76 66L41 82Z','red')+b(43,26,34,19,2,'gold')+p('M38 26L60 9L82 26Z','night')+b(37,44,46,6,3,'night')+b(54,85,12,16,5,'night'),move(m(p('M44 32L6 17V51L44 40Z','gold',0)),3.6,{x:60,y:35,sy:.32,dim:.85}),float(foam,2)),
 prop('windmill','farm countryside grain flour',base+p('M31 103L45 45H75L89 103Z','cream')+roof+b(51,76,18,27,9,'wood'),spin(ring(4,p('M60 53L49 17L61 13L65 46Z','pearl',1.9)+l('M54 26l7 -2M57 36l5 -2','#987152',1.5),60,53)+d(60,53,7,'gold'),60,53,8)),
 prop('castle','fairytale kingdom palace history',base+tower+m(b(13,49,26,53,3,'plum')+p('M9 49L26 19L43 49Z','blue')+win(20,56,11))+b(37,32,46,13,3,'gold')+l('M60 32V9'),flag),
 prop('tent','camping outdoor adventure hiking',base+p('M7 100L45 30L80 26L113 95L78 102Z','coral')+p('M7 100L45 30L80 102Z','gold')+p('M25 100L45 61L62 101Z','night')+l('M11 69L4 100M87 49L114 89')+h('M59 37l27 53'),rock(p('M44 60L39 99H61Z','cream'),45,60,13,3),twinkle()),
 prop('hospital','medical clinic doctor health',base+m(b(10,49,30,53,3,'teal')+n(2,i=>win(17,56+i*21,13,14)))+b(35,21,50,81,4,'pearl')+windows(2,44,55)+b(46,81,28,21,2,'night')+l('M60 83V100','#d0edfa',2),pulse(l('M49 38H71M60 27V49','#e93e58',8),60,38)),
 prop('school','education building college class',base+b(14,48,92,55,2,'gold')+windows(5,17,55)+roof+b(50,81,20,22,3,'wood')+m(win(24,81,14,14))+d(60,36,10,'cream')+l('M60 30v6h6M60 21V10'),flag),
 prop('factory','industry manufacturing pollution',base+b(18,33,16,53,2,'coral')+b(42,22,14,62,2,'wood')+p('M9 101V65L43 51V65L76 51V65L109 49V101Z','night')+windows(5,17,73),rise(d(23,19,8,'sky',1.4)+d(36,13,6,'pearl',1.3)+d(59,12,5,'pearl',1.4))),
 prop('store','shop shopping market business',base+b(16,35,88,67,3,'cream')+win(25,57,38,33)+b(73,57,22,45,2,'teal')+d(89,80,2,'gold',1.5),move(n(7,i=>t(p('M1 0H13L15 23Q7 38 -1 23Z',i%2?'cream':'red',1.8),11+i*14,23)),3.6,{x:60,y:23,sy:.09})),
 prop('traffic-light','road stop go signal safety',base+b(55,75,10,27,3,'night')+b(37,8,46,82,12,'night')+b(37,98,46,7,3,'ink')+d(60,49,10,'gold'),move(d(60,24,11,'red')+h('M56 20l3 -2'),5,{dim:.8}),move(d(60,74,11,'leaf')+h('M56 71l3 -2'),5,{dim:.8,phase:.5}))
];
