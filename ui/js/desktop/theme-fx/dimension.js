(function () {
    'use strict';

    // Polished chrome, optical glass and the lit edges of the laminated lens.
    const chrome = 0, glass = 1, light = 2;
    const tau = 2 * Math.PI;
    function build({ part, group }, wallpaper) {
        const world = group(), badge = group(), frieze = group();

        function lens() {
            const rotor = part(({ hoop, oval, add, T }) => {
                hoop(chrome, [0, 0, 0], .86, .112, [.22, -.26, -.28]);
                hoop(light, [0, 0, 0], .712, .018, [.22, -.26, -.28]);
                hoop(glass, [0, 0, 0], .76, .115, [-.16, 1.06, -.6]);
                const jewel = new T.IcosahedronGeometry(.53, 1);
                jewel.rotateX(.3).rotateY(-.35).computeVertexNormals();
                add(jewel, glass, 1.25);
                oval(chrome, [.72, .49, .24], [.128,.128,.128], 0, 1, 24);
            });
            return rotor;
        }
        const hub = lens();
        badge.add(hub);
        const inset = hub.clone();
        inset.scale.setScalar(.91);
        frieze.add(inset);
        frieze.add(part(({ sweep, oval }) => {
            for (const sign of [-1, 1]) {
                for (let i = 0; i < 4; i++) {
                    const d = .19 * i;
                    sweep(i === 1 ? glass : chrome, [[.44*sign, .56-d, -.2], [1.24*sign, .34-d, .02],
                        [2.4*sign, -.36+d, .21], [sign*(4.88-i*.44), .15-d*.42, 0]],
                    t => .102*Math.pow(1-t,.56), 1, 30, 10);
                }
                oval(light, [sign*1.72,.02,.23], [.32,.045,.045], -sign*.14);
                oval(chrome, [sign*3.1,-.28,0], [.132,.132,.132]);
            }
        }));
        let rotor, core, satellites;
        if (wallpaper) {
            // Three offset loops follow a continuous trefoil rather than intersecting at their crossings.
            rotor = part(({ sweep }) => {
                function knot(offset) {
                    return Array.from({length: 120}, (_, i) => {
                        const t = tau*i/120;
                        const r = 1.72 + .62*Math.cos(3*t) + offset;
                        return [r*Math.cos(2*t), r*Math.sin(2*t), .81*Math.sin(3*t)];
                    });
                }
                sweep(glass, knot(0), .365, 1.05, 248, 40, true);
                for (const [offset, width, finish] of [[-.40,.115,chrome],[.40,.065,chrome],[.52,.012,light],[-.575,.036,chrome]]) {
                    sweep(finish, knot(offset), width, 1, 240, 14, true);
                }
            });
            core = part(({ oval, hoop }) => {
                oval(chrome, [0,0,0], [.685,.685,.685], 0, 1, 64);
                hoop(glass, [0,0,.03], .79, .085, [-.12,.34,.3]);
                hoop(light, [0,0,.03], .91, .017, [-.12,.34,.3]);
            });
            satellites = part(({ oval, hoop }) => {
                for (const [x,y,z,r] of [[2.34,1.58,.44,.28],[-2.25,-1.48,.65,.19],[-2.44,-1.12,.84,.069],[2.5,-1.5,-.4,.16],[2.88,-1.64,.15,.057],[-2.14,1.82,-.67,.104]]) {
                    oval(chrome,[x,y,z],[r,r,r],0,1,32);
                }
                hoop(chrome,[0,0,0],3.16,.024,[1.13,.14,-.48],1,156);
                hoop(light,[0,0,0],3.27,.006,[1.13,.14,-.48],.93,144);
                hoop(glass,[0,0,0],2.96,.041,[.24,1.2,.65],.86,144);
            });
            world.add(rotor, core, satellites);
        }
        return {world, badge, frieze, pose(x,y,pulse) {
            hub.rotation.set(-.42*y, .64*x + pulse*1.2, pulse*.48);
            inset.rotation.copy(hub.rotation);
            if (!wallpaper) return;
            rotor.rotation.set(.24-y*.13, -.28+x*.28, -.41 + pulse*.10);
            core.rotation.set(.2 + y*.23, x*.41, .5);
            satellites.rotation.set(.13*y, -.22*x, -.16*pulse);
            world.position.y = .08 + .064*y;
        }};
    }

    window.AuraSculpture.register('dimension', build);
})();
