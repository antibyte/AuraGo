/* Aura Drift - 3D procedural weapon, trap and projectile meshes.
   Separated from aura-drift-actors.js; called by AD.createActors to register makers
   on the shared pool registry while keeping `POOLS` owned by aura-drift-actors.js. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    AD.createWeaponMeshBuilders = function (T, ctx) {
        const {
            makers, canvasTex, grp, P, basic, road, glowMat, sprite, itemMaker, centred,
            ADD, FLAGS, discGeo, sphereGeo, iceGeo, oilGeo, crystalGeo, coneGeo, quadGeo, ringGeo,
            glowTex, swirlTex
        } = ctx;

        makers.holeShot = () => {
            const core = new T.Mesh(sphereGeo, basic({ color: 0x07030f, transparent: false }));
            const halo = sprite({ map: glowTex, color: 0xb46bff });
            core.scale.setScalar(0.8);
            halo.scale.setScalar(4.5);
            return { group: grp(core, halo) };
        };

        const oilPool = canvasTex(128, (g, n) => {
            const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
            gr.addColorStop(0, 'rgba(14,12,24,0.78)');
            gr.addColorStop(0.62, 'rgba(18,14,30,0.66)');
            gr.addColorStop(0.9, 'rgba(24,18,40,0.3)');
            gr.addColorStop(1, 'rgba(24,18,40,0)');
            g.fillStyle = gr;
            g.fillRect(0, 0, n, n);
        });
        const oilFilm = canvasTex(128, (g, n) => {
            const cg = g.createConicGradient(0.6, n / 2, n / 2);
            ['#ff4fa0', '#ffb347', '#7dff8a', '#4fc3ff', '#9a6bff', '#ff4fa0'].forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
            g.fillStyle = cg;
            g.fillRect(0, 0, n, n);
            g.globalCompositeOperation = 'destination-in';
            const m = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
            m.addColorStop(0, 'rgba(0,0,0,0)');
            m.addColorStop(0.42, 'rgba(0,0,0,0)');
            m.addColorStop(0.7, 'rgba(0,0,0,0.85)');
            m.addColorStop(0.92, 'rgba(0,0,0,0.3)');
            m.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = m;
            g.fillRect(0, 0, n, n);
        });
        makers.oil = () => {
            const body = new T.Mesh(oilGeo, basic(road({ map: oilPool, color: 0xffffff, opacity: 0.9 })));
            const sheen = new T.Mesh(oilGeo, basic(road(Object.assign({ map: oilFilm, color: 0xffffff, opacity: 0.3 }, ADD))));
            sheen.position.y = 0.01;
            /* aura-drift-fx-weapons.js draws the slick, the frost patch and the disco cones; these are the fallback. */
            if (AD.createWeaponFx) body.visible = sheen.visible = false;
            return { group: grp(body, sheen), body: body, sheen: sheen };
        };

        makers.bubblegum = () => {
            const gum = P(new T.MeshStandardMaterial({ color: 0xff74ae, roughness: 0.23, emissive: 0x5d1537 }));
            const base = new T.Mesh(oilGeo, gum);
            const bubble = new T.Mesh(sphereGeo, gum);
            bubble.position.set(0.15, 0.23, -0.08);
            bubble.scale.set(0.5, 0.55, 0.5);
            return { group: grp(base, bubble), bubble: bubble };
        };

        makers.ice = () => {
            const disc = new T.Mesh(discGeo, P(new T.MeshStandardMaterial(road({ color: 0x8fd8f5, roughness: 0.15, envMapIntensity: 0.5, opacity: 0.78, emissive: 0x2a90d0, emissiveIntensity: 0.35 }))));
            const cm = P(new T.MeshStandardMaterial({ color: 0xe6fbff, roughness: 0.1, transparent: true, opacity: 0.85, emissive: 0x6cc8f0, emissiveIntensity: 0.4, flatShading: true }));
            const crystals = [];
            for (let i = 0; i < 9; i++) {
                const c = new T.Mesh(crystalGeo, cm);
                c.rotation.set(Math.sin(i * 3.1) * 0.35, 0, Math.cos(i * 1.7) * 0.35);
                c.userData.h = 0.9 + 0.9 * ((i * 53 % 7) / 7);
                crystals.push(c);
            }
            if (AD.createWeaponFx) for (const m of [disc, ...crystals]) m.visible = false;
            return { group: grp(disc, ...crystals), disc: disc, crystals: crystals };
        };

        makers.hole = () => {
            const core = new T.Mesh(sphereGeo, basic({ color: 0x030108, transparent: false }));
            const halo = sprite({ map: glowTex, color: 0x7b3cff, opacity: 0.7 });
            const a = sprite({ map: swirlTex, opacity: 0.95 });
            const b = sprite({ map: swirlTex, color: 0xa070ff, opacity: 0.8 });
            a.scale.setScalar(15);
            b.scale.setScalar(24);
            halo.scale.setScalar(36);
            core.scale.setScalar(2.6);
            for (const o of [halo, b, a, core]) o.position.y = 2.6;
            return { group: grp(halo, b, a, core), a: a.material, b: b.material, core: core };
        };

        makers.disco = () => {
            const ball = itemMaker('disco_ball', centred)();
            const g = grp(ball.group);
            const spots = [];
            const beam = new T.Mesh(coneGeo, basic(Object.assign({ color: 0xffffff, opacity: 0.07, side: T.DoubleSide }, ADD)));
            for (let i = 0; i < 10; i++) {
                const s = new T.Mesh(quadGeo, glowMat({ opacity: 0.8 }));
                s.position.y = 0.09;
                spots.push(s);
            }
            beam.visible = ball.group.visible = !AD.createWeaponFx;
            g.add(beam, ...spots);
            return { group: g, ball: ball, beam: beam, spots: spots };
        };

        makers.shadow = () => {
            const ring = new T.Mesh(ringGeo, basic(road({ color: 0xff3030, opacity: 0.9 })));
            const disc = new T.Mesh(discGeo, basic(road({ color: 0x000000, opacity: 0.4 })));
            ring.position.y = 0.01;
            return { group: grp(disc, ring), ring: ring, disc: disc };
        };

        const stinkTex = canvasTex(128, (g, n) => {
            const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
            gr.addColorStop(0, 'rgba(163,230,53,0.6)');
            gr.addColorStop(0.62, 'rgba(132,204,22,0.42)');
            gr.addColorStop(1, 'rgba(101,163,13,0)');
            g.fillStyle = gr;
            g.fillRect(0, 0, n, n);
        });
        makers.stink = () => {
            const pool = new T.Mesh(discGeo, basic(road({ map: stinkTex, color: 0xffffff, opacity: 0.8 })));
            const puffs = [];
            for (let i = 0; i < 7; i++) {
                const s = new T.Sprite(P(new T.SpriteMaterial(Object.assign({}, FLAGS, { map: glowTex, color: i % 2 ? 0xa3e635 : 0x84cc16, opacity: 0.5 }))));
                puffs.push(s);
            }
            return { group: grp(pool, ...puffs), pool: pool, puffs: puffs };
        };

        makers.stinkShot = () => {
            const can = new T.Mesh(sphereGeo, P(new T.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.4, emissive: 0x3f6212, emissiveIntensity: 0.7 })));
            can.scale.set(0.42, 0.58, 0.42);
            const halo = sprite({ map: glowTex, color: 0xa3e635, opacity: 0.55 });
            halo.scale.setScalar(2.6);
            return { group: grp(can, halo), can: can };
        };

        makers.sticky = () => {
            const body = new T.Mesh(sphereGeo, P(new T.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3, emissive: 0x881337, emissiveIntensity: 0.8 })));
            const cap = new T.Mesh(crystalGeo, P(new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })));
            body.scale.setScalar(0.55);
            cap.scale.set(0.7, 0.45, 0.7);
            cap.position.y = 0.5;
            const halo = sprite({ map: glowTex, color: 0xfb7185, opacity: 0.8 });
            return { group: grp(body, cap, halo), halo: halo };
        };

        /* Banana peel trap: splayed curved yellow petals + dark stem tip. */
        const bananaPetalGeo = P(new T.CylinderGeometry(0.14, 0.34, 1.35, 8));
        bananaPetalGeo.translate(0, 0.55, 0);
        bananaPetalGeo.rotateX(0.95);
        makers.banana = () => {
            const peelMat = P(new T.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35, emissive: 0x854d0e, emissiveIntensity: 0.25 }));
            const tipMat = P(new T.MeshStandardMaterial({ color: 0x451a03, roughness: 0.8 }));
            const g = grp();
            for (let i = 0; i < 4; i++) {
                const holder = new T.Group();
                holder.rotation.y = (i / 4) * Math.PI * 2 + 0.3;
                const petal = new T.Mesh(bananaPetalGeo, peelMat);
                petal.position.y = 0.08;
                holder.add(petal);
                g.add(holder);
            }
            const stem = new T.Mesh(crystalGeo, tipMat);
            stem.scale.set(0.55, 0.5, 0.55);
            stem.position.y = 0.75;
            g.add(stem);
            return { group: g };
        };

        /* Spring trampoline pad: coral-white bullseye mat mounted on four visible metal springs. */
        const padMatGeo = P(new T.CylinderGeometry(1, 1, 0.26, 20));
        const rimGeo = P(new T.TorusGeometry(1, 0.12, 8, 22).rotateX(Math.PI / 2));
        const springGeo = P(new T.CylinderGeometry(0.14, 0.14, 0.55, 8));
        makers.trampoline = () => {
            const matM = P(new T.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.45, emissive: 0x9f1239, emissiveIntensity: 0.35 }));
            const centerM = P(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0xfda4af, emissiveIntensity: 0.4 }));
            const metalM = P(new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 }));
            const base = new T.Mesh(rimGeo, metalM);
            base.position.y = 0.12;
            const bounce = new T.Group();
            const mat = new T.Mesh(padMatGeo, matM);
            const bull = new T.Mesh(padMatGeo, centerM);
            bull.scale.set(0.52, 1.06, 0.52);
            bounce.add(mat, bull);
            bounce.position.y = 0.55;
            const legs = [];
            for (let i = 0; i < 4; i++) {
                const a = i * Math.PI / 2 + Math.PI / 4;
                const leg = new T.Mesh(springGeo, metalM);
                leg.position.set(Math.cos(a) * 0.78, 0.28, Math.sin(a) * 0.78);
                legs.push(leg);
            }
            return { group: grp(base, ...legs, bounce), bounce: bounce, legs: legs };
        };

        /* Cast-iron blacksmith anvil: broad base, waist, heavy top face and conical horn. */
        const anvilBoxGeo = P(new T.BoxGeometry(1, 1, 1));
        const anvilHornGeo = P(new T.ConeGeometry(0.45, 1.25, 10).rotateZ(-Math.PI / 2));
        makers.anvil = () => {
            const iron = P(new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.85, emissive: 0x0f172a, emissiveIntensity: 0.25 }));
            const base = new T.Mesh(anvilBoxGeo, iron);
            base.scale.set(2.2, 0.48, 1.45); base.position.y = 0.24;
            const waist = new T.Mesh(anvilBoxGeo, iron);
            waist.scale.set(1.25, 0.75, 0.9); waist.position.y = 0.82;
            const top = new T.Mesh(anvilBoxGeo, iron);
            top.scale.set(2.4, 0.62, 1.3); top.position.y = 1.48;
            const horn = new T.Mesh(anvilHornGeo, iron);
            horn.position.set(1.65, 1.48, 0);
            return { group: grp(base, waist, top, horn) };
        };

        /* Anvil ground telegraph: pulsing dark shadow + bright amber-red crosshairs. */
        makers.anvilShadow = () => {
            const ring = new T.Mesh(ringGeo, basic(road({ color: 0xf43f5e, opacity: 0.92 })));
            const inner = new T.Mesh(ringGeo, basic(road({ color: 0xfbbf24, opacity: 0.85 })));
            const disc = new T.Mesh(discGeo, basic(road({ color: 0x020617, opacity: 0.5 })));
            ring.position.y = 0.02;
            inner.position.y = 0.03;
            return { group: grp(disc, ring, inner), disc: disc, ring: ring, inner: inner };
        };

        /* Shrink-ray plasma bolt: spinning neon magenta-cyan octahedron crystal with halo. */
        const shrinkCoreGeo = P(new T.OctahedronGeometry(0.65, 0));
        makers.shrinkBolt = () => {
            const coreM = P(new T.MeshStandardMaterial({ color: 0xe879f9, roughness: 0.15, emissive: 0xc026d3, emissiveIntensity: 1.4 }));
            const ringM = basic(Object.assign({ color: 0x22d3ee, opacity: 0.9 }, ADD));
            const core = new T.Mesh(shrinkCoreGeo, coreM);
            const band = new T.Mesh(rimGeo, ringM);
            band.scale.setScalar(0.95);
            const halo = sprite({ map: glowTex, color: 0xe879f9, opacity: 0.85 });
            halo.scale.setScalar(3.4);
            return { group: grp(core, band, halo), spin: core, band: band, halo: halo };
        };
    };
})();
