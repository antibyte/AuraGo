(function () {
    'use strict';

    // An original biomechanical reliquary. Rigid bone plates lock into a network of
    // fluted dark conduits. Each eye turns separately from the surrounding shell.
    const bone = 3, pewter = 4, lacquer = 5, phosphor = 6;
    const sides = [-1, 1];
    const pi = Math.PI;
    const spindle = (thick, end = .015) => t => end + thick * Math.pow(Math.sin(pi*t), .66);
    function ribbed(radius, count) {
        return t => radius * (.86 + .14 * Math.cos(2*pi*t*count));
    }
    function build({part, group}, wallpaper) {
        const world = group(), badge = group(), frieze = group();

        function socket({oval, hoop, sweep}) {
            oval(lacquer, [0,0,0], [.98,.84,.48]);
            oval(lacquer, [0,0,.42], [.58,.56,.11]);
            for (const sign of sides) {
                for (let i=0; i<4; i++) {
                    const d = sign*(.48+i*.123);
                    sweep(i===0 ? bone : pewter, [[-.94,d*.33,.16],[-.54,d,.29],[0,d*1.07,.34],[.54,d,.29],[.94,d*.33,.16]], spindle(.097),1,24);
                }
            }
            hoop(pewter, [0,0,.39], .48,.069);
        }
        const eye = part(({oval,hoop}) => {
            oval(pewter, [0,0,.42], [.43,.43,.22]);
            hoop(bone, [0,0,.62], .33,.03);
            oval(phosphor, [0,0,.64], [.284,.284,.10]);
            oval(lacquer, [0,0,.74], [.098,.238,.05]);
            oval(bone, [-.1,.09,.8], [.047,.047,.016],0,1.35);
        });
        badge.add(part(socket), eye);
        const iris = eye.clone();
        frieze.add(iris,part(g => {
            socket(g);
            for (const s of sides) {
                const {sweep,oval} = g;
                sweep(pewter,[[.5*s,-.6,0],[1.37*s,.25,.14],[2.5*s,.35,.1],[4.32*s,-.28,0]],ribbed(.17,23),1,138);
                for (let i=0;i<11;i++) {
                    const x=.68+.275*i;
                    const top=.8-.05*i;
                    sweep(i%3===0 ? bone : pewter,[[x*s,top-.24,0],[(x+.34)*s,top,.26],[(x+.64)*s,-.26,.27],
                        [(x+1.35)*s,-top+.23,.05]],spindle(.097),1,13);
                }
                oval(bone,[s*1.1,-.38,.2],[.52,.083,.15],s*.34);
            }
        }));
        let mask, spine, pupil;
        if (wallpaper) {
            spine = part(({oval,sweep,hoop}) => {
                // The vaulted pipe organ recedes into the shadow beyond the shoulders.
                for (let i = 0; i < 7; i++) {
                    const r=1.84+i*.195;
                    hoop(i%3 ? pewter : bone,[0,.64,-1.34-i*.07],r,.062+i*.004,[0,0,0],.49-i*.04,110);
                }
                for (const s of sides) {
                    for (let i=0;i<18;i++) {
                        const t=i/17, x=1.14+3.99*t;
                        sweep(i%4===0 ? bone : pewter, [[s*(x+.48),4,-2],[s*(x+.31),1.6,-1.9],
                            [s*x,-.23,-1.8],[s*(x+.66),-2.2,-1.7],[s*(x+.7),-4.1,-2]],
                        i%4===0 ? ribbed(.124,43) : .113, .32-t*.22, i%4===0 ? 185 : 25,8);
                    }
                    // Mirrored fan of swept metal ribs and welts.
                    for (let i=0;i<15;i++) {
                        const t=i/14, x=.95+t*.66, y=2.22-2.62*t;
                        const pts=[[s*x,y,-.55],[s*(x+.69),y+.21-.24*t,-.28],
                            [s*(2.24+t*.8),y+.87-t*.72,-.44],[s*(2.52+t*1.83),y+1.78-t*1.4,-.64]];
                        sweep(i%5===0 ? bone : pewter,pts,spindle(.077,.018),.7-t*.27,28);
                        sweep(lacquer,pts.map(([x,y,z])=>[x,y-.085,z-.018]),.048,.66,26,6);
                    }
                    for (let i=0;i<6;i++) {
                        const d=i*.192;
                        sweep(i%3 ? pewter : lacquer,[[s*(.68+d*.5),1.54,-.48],[s*(1.71+d),.88,-.43],
                            [s*(1.42+d),-.28,-.38],[s*(1.64+d),-1.09,-.24],[s*(3.46+d),-2.76,-.81]],
                        i%2===0 ? ribbed(.126,35) : .067,.93-i*.06, i%2===0 ? 177 : 54);
                    }
                    // Costal arches bend down from the shoulders toward the spine.
                    for(let i=0;i<10;i++) {
                        const t=i/9, y=-.92-t*2.39;
                        const pts=[[.12*s,y-.39,.47],[s*(.75-t*.15),y-.33,.48],[s*(1.58-t*.5),y+.08,.25],
                            [s*(2.3+t*.32),y+.31,-.02],[s*(3.36+t*.83),y-.34,-.6]];
                        sweep(pewter,pts,spindle(.128,.018),.96-.3*t,36,12);
                        sweep(bone,pts.map(([x,y,z])=>[x,y+.063,z+.071]),spindle(.032,.009),.79-.19*t,32);
                        oval(bone,[.28*s,y-.38,.51],[.14,.096,.135],s*.16,.78);
                    }
                    sweep(bone,[[.14*s,-.84,.49],[.19*s,-1.94,.39],[.55*s,-3.78,.66]],ribbed(.087,24),.83,134);
                }
                for(let i=0;i<11;i++) {
                    oval(pewter,[0,-1.06-i*.234,.48],[.177,.172,.181],0,1-i*.038);
                    oval(lacquer,[0,-1.07-i*.234,.652],[.072,.09,.023]);
                }
            });
            mask=part(({oval,sweep,hoop})=>{
                oval(lacquer,[0,.86,-.14],[1.14,1.69,.75],0,1,52);
                oval(pewter,[0,1.31,-.19],[1.07,1.43,.93],0,.91,48);
                oval(lacquer,[0,-.24,.15],[.65,.96,.53]);
                // A ceramic facial shield with a recessed monocular aperture.
                for(const s of sides) {
                    oval(bone,[s*.424,1.46,.292],[.569,1.085,.47],-.23*s,.91,48);
                    for(let i=0;i<9;i++){
                        const d=i*.058;
                        sweep(i%3 ? pewter : bone,[[s*(.18+d),2.42,.24],[s*(.77+d*.51),2.15,.36],[s*(1.19+d*.42),1.28,.2],
                            [s*(1.2+d*.54),.65,.21],[s*(.91+d*.36),-.1,.22]],spindle(.052),.78,37);
                    }
                    sweep(pewter,[[.032*s,2.4,.51],[s*.14,1.57,.82],[s*.23,.99,.866],[s*.38,.7,.86]],spindle(.055),1,31);
                    for(let i=0;i<4;i++) {
                        const d=i*.09;
                        sweep(i%2 ? pewter : bone,[[.07*s,.52+d,.8],[.49*s,.49+d,.855],[.81*s,.63+d,.67],[1.11*s,.91+d*.41,.32]],spindle(.085),1-i*.094);
                    }
                    oval(lacquer,[.57*s,.282,.61],[.395,.249,.15],s*.35,1,26);
                    // Gas ports, cheek braces, and jointed breathing lines.
                    for(let i=0;i<5;i++){
                        const x=(.39+i*.134)*s;
                        oval(pewter,[x,.258+i*.052,.731],[.053,.114,.048],s*.47,.88);
                    }
                    sweep(bone,[[.18*s,-.41,.7],[.48*s,-.12,.75],[.79*s,.04,.65],[1.05*s,.31,.32]],spindle(.102),.85);
                    sweep(pewter,[[1.04*s,.54,.31],[.82*s,-.21,.56],[.56*s,-.59,.48],[.32*s,-1.01,.44],[.21*s,-1.17,.23]],spindle(.133),1);
                    for(let i=0;i<3;i++){
                        const d=i*.162;
                        sweep(i===1 ? pewter : lacquer,[[s*(.51+d),-.32,.45],[s*(.94+d),-.89,.42],[s*(1.32+d),-1.27,.14],
                            [s*(2.06+d),-1.04,.23],[s*(2.95+d),.03,-.21],[s*(3.62+d),.35,-1.17]],ribbed(.126-i*.01,44),.92,214,11);
                    }
                    hoop(bone,[s*.94,-.155,.587],.137,.041,[0,.14*s,0],.81,30);
                    oval(lacquer,[s*.94,-.155,.597],[.095,.095,.044]);
                    sweep(bone,[[.03*s,.42,.865],[.168*s,.018,1],[.22*s,-.346,.821],[.15*s,-.57,.775]],spindle(.085),.95);
                    for(let i=0;i<6;i++){
                        const y=-.43-i*.096;
                        sweep(i%2 ? pewter : bone,[[.045*s,y,.72],[.23*s,y+.026,.72],[s*(.48-i*.039),y+.181,.571]],spindle(.037),.95);
                    }
                }
                for(let i=0;i<12;i++){
                    oval(pewter,[0,2.51-i*.125,.54+i*.025],[.12,.068,.084],0,.85);
                }
                oval(lacquer,[0,.59,.892],[.401,.41,.122]);
                hoop(lacquer,[0,.59,.9],.35,.098);
                hoop(bone,[0,.59,.94],.307,.028);
                hoop(pewter,[0,.59,.98],.277,.035);
            });
            pupil = eye.clone();
            pupil.scale.setScalar(.596);
            pupil.position.set(0,.59,.757);
            mask.add(pupil);
            world.add(spine,mask);
        }
        return {world,badge,frieze,pose(x,y,pulse) {
            iris.rotation.set(-.14*y,.16*x,0);
            eye.rotation.copy(iris.rotation);
            eye.scale.y=iris.scale.y=1-.33*pulse;
            if(!wallpaper)return;
            spine.rotation.y=x*.047;
            mask.rotation.set(-.054*y,.103*x,.018*x);
            pupil.rotation.set(-.13*y,.16*x,0);
            pupil.scale.y=.596*(1-.59*pulse);
            mask.position.y=.032*pulse;
        }};
    }

    window.AuraSculpture.register('giger', build);
})();
