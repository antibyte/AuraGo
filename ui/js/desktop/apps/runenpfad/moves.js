/* Runenpfad hero moves: wall slide and jump, ledge grab, charged attack, the rune-weaver blink and the move anim states. DOM-free.
   Everything except blink is gated on input.moves === true (see enabled), so bots and old suites keep the old physics. */
(function (root) {
    'use strict';

    const T = {
        wallSlideMax: 150, wallJumpMul: 0.92, wallJumpSpeed: 1.05, wallLock: 0.14, wallJumpAnim: 0.18, wallCoyote: 0.1, slideCue: 0.3,
        ledgeUp: 0.25, ledgeRegrab: 0.25, chargeShow: 0.18, chargeFull: 0.45, chargeSpeed: 0.55, releaseAnim: 0.14,
        blink: 112, blinkInvuln: 0.3, blinkCooldown: 0.9, blinkAnim: 0.16, blinkStep: 4, blinkMin: 8
    };

    function Ph() { return root.RunenpfadPhysics; }
    function push(sim, type, detail) { Ph().pushEvent(sim, type, detail); }
    function burst(sim, kind, x, y, n, o) { Ph().fxBurst(sim, kind, x, y, n, o); }

    // The new moves run only when the input carries moves:true, in a platforming stage (no hub, interior or encounter) while playing.
    function enabled(sim, input) {
        return !!(input && input.moves === true && sim && sim.state === 'playing' && !sim.stage.hub && !sim.interior && !sim.encounter);
    }

    // Stage edges count as solid for the physics, but never as a wall to slide on.
    function solidAt(stage, tx, ty) {
        if (tx < 0 || tx >= stage.widthTiles) return false;
        return Ph().isSolidTile(stage, tx, ty);
    }

    function wallTouch(sim, side) {
        const p = sim.player;
        const TILE = sim.stage.tileSize;
        const col = Math.floor((p.x + side * (p.w / 2 + 1)) / TILE);
        return solidAt(sim.stage, col, Math.floor((p.y - p.h * 0.55) / TILE)) && solidAt(sim.stage, col, Math.floor((p.y - 8) / TILE));
    }

    function tick(sim, dt) {
        const p = sim.player;
        p.wall = 0; // slide() sets it again this tick while the hero keeps sliding
        ['wallCoyote', 'wallLock', 'wallJumpTimer', 'wallSlideCue', 'releaseTimer', 'blinkCooldown', 'blinkTimer', 'stunTimer', 'ledgeCool'].forEach(function (k) {
            if (p[k] > 0) p[k] = Math.max(0, p[k] - dt);
        });
    }

    // Horizontal target speed: ignore steering back into the wall during the wall-jump lock, crawl while charging.
    function steer(sim, targetVx, locked) {
        const p = sim.player;
        if (locked) return p.vx;
        return p.charge >= T.chargeShow ? targetVx * T.chargeSpeed : targetVx;
    }

    // Called after gravity: caps the fall speed on a wall the hero holds toward and records the slide state.
    function slide(sim, input, dt) {
        const p = sim.player;
        const side = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        const can = side !== 0 && !p.onGround && !p.onLadder && !p.swing && !p.ledge && p.dashTimer <= 0 && !p.slamActive && p.hurtTimer <= 0 && p.vy > 0;
        if (!can || !wallTouch(sim, side)) {
            p.wall = 0;
            return;
        }
        p.wall = side;
        p.wallCoyote = T.wallCoyote;
        p.wallCoyoteSide = side;
        p.facing = -side;
        p.vy = Math.min(p.vy, T.wallSlideMax);
        p.jumpRising = false;
        if (!(p.wallSlideCue > 0)) {
            p.wallSlideCue = T.slideCue;
            push(sim, 'wall_slide', { x: p.x, y: p.y, side: side });
        }
    }

    // Jump chain slot between ground/coyote and the air jump. Uses the pending jump buffer; returns true when it jumped.
    function wallJump(sim, input, stats) {
        const p = sim.player;
        const side = p.wall || (p.wallCoyote > 0 ? p.wallCoyoteSide : 0);
        if (!side || p.onGround || p.onLadder || !(p.jumpBuffer > 0)) return false;
        p.vy = -stats.jumpVel * T.wallJumpMul;
        p.vx = -side * stats.speed * T.wallJumpSpeed;
        p.facing = -side;
        p.wallLock = T.wallLock;
        p.wallLockDir = side;
        p.wallJumpTimer = T.wallJumpAnim;
        p.wall = 0;
        p.wallCoyote = 0;
        p.jumpRising = true;
        p.jumpVyMark = p.vy;
        p.jumpBuffer = 0;
        p.slamActive = false;
        push(sim, 'wall_jump', { x: p.x, y: p.y, dir: -side });
        burst(sim, 'dust', p.x + side * (p.w / 2), p.y - 20, 6, { color: '#d9c9a8', speed: 110, arc: Math.PI * 0.8, angle: side > 0 ? Math.PI : 0, life: 0.3 });
        return true;
    }

    function dropLedge(p) {
        p.ledge = null;
        p.ledgeCool = T.ledgeRegrab;
    }

    // Called after the tile resolve: a falling hero whose hands meet the top edge of a solid tile in front grabs it.
    function grabLedge(sim, input) {
        const p = sim.player;
        const stage = sim.stage;
        const TILE = stage.tileSize;
        const side = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        if (!side || p.onGround || p.onLadder || p.swing || p.ledge || p.ledgeCool > 0 || p.dashTimer > 0 || p.slamActive || p.hurtTimer > 0 || p.vy <= -60) return false;
        const hands = p.y - p.h;
        const col = Math.floor((p.x + side * (p.w / 2 + 2)) / TILE);
        const ty = Math.floor((hands + 6) / TILE);
        const top = ty * TILE;
        if (hands - top > 10) return false;
        if (!solidAt(stage, col, ty) || solidAt(stage, col, ty - 1)) return false;
        // The spot the hero stands on after the climb must be free up to full height.
        for (let r = Math.floor((top - p.h + 1) / TILE); r < ty; r++) if (solidAt(stage, col, r)) return false;
        const x = side > 0 ? col * TILE - p.w / 2 - 0.01 : (col + 1) * TILE + p.w / 2 + 0.01;
        const y = top + p.h;
        // The snapped body (never in the ledge column) must not sit inside rock.
        for (let r = Math.floor((top + 1) / TILE); r <= Math.floor((y - 1) / TILE); r++) {
            if (solidAt(stage, Math.floor((x - p.w / 2) / TILE), r) || solidAt(stage, Math.floor((x + p.w / 2) / TILE), r)) return false;
        }
        p.x = x;
        p.y = y;
        p.vx = 0;
        p.vy = 0;
        p.facing = side;
        p.wall = 0;
        p.jumpRising = false;
        p.ledge = { side: side, tx: col, ty: ty, phase: 'hang', t: 0 };
        push(sim, 'ledge_grab', { x: p.x, y: p.y, side: side });
        return true;
    }

    // Hang / climb state machine. Returns true while the ledge owns the hero for this tick.
    function ledge(sim, input, dt) {
        const p = sim.player;
        const l = p.ledge;
        if (!l) return false;
        const TILE = sim.stage.tileSize;
        if (!enabled(sim, input) || p.hurtTimer > 0 || p.swing) {
            dropLedge(p);
            return false;
        }
        p.slamActive = false;
        p.vx = 0;
        p.vy = 0;
        p.facing = l.side;
        if (l.phase === 'hang') {
            if (input.down) {
                dropLedge(p);
                return false;
            }
            if (input.up || input.jumpPressed) {
                l.phase = 'up';
                l.t = 0;
                l.x0 = p.x;
                l.y0 = p.y;
                p.jumpBuffer = 0;
                push(sim, 'ledge_climb', { x: p.x, y: p.y });
            }
            return true;
        }
        l.t += dt;
        const k = Math.min(1, l.t / T.ledgeUp);
        const tx = l.tx * TILE + TILE / 2;
        const ty = l.ty * TILE;
        p.x = l.x0 + (tx - l.x0) * k;
        p.y = l.y0 + (ty - l.y0) * (k * k * (3 - 2 * k));
        if (k >= 1) {
            p.x = tx;
            p.y = ty;
            p.onGround = true;
            p.coyoteTimer = 0.11;
            p.ledge = null;
            p.ledgeCool = T.ledgeRegrab;
        }
        return true;
    }

    function chargeReady(sim, p) {
        return !(p.slamActive || p.onLadder || p.swing || p.ledge || p.wall !== 0 || p.hurtTimer > 0 || p.stunTimer > 0 || sim.state !== 'playing');
    }

    // Hold attack to charge. The press itself already fired the normal attack; a full charge fires on release.
    function charge(sim, input, dt, stats) {
        const p = sim.player;
        const held = !!input.attackHeld;
        if (!held || !chargeReady(sim, p)) {
            const fire = held === false && p.chargeFull && chargeReady(sim, p);
            p.charge = 0;
            p.chargeFull = false;
            if (fire && root.RunenpfadCombat && root.RunenpfadCombat.performChargedAttack) {
                p.releaseTimer = T.releaseAnim;
                root.RunenpfadCombat.performChargedAttack(sim);
            }
            return;
        }
        if (!(p.charge > 0) && !input.attackPressed) return;
        const before = p.charge;
        p.charge += dt;
        if (before < T.chargeShow && p.charge >= T.chargeShow) push(sim, 'charge_start', { x: p.x, y: p.y });
        if (!p.chargeFull && p.charge >= T.chargeFull) {
            p.chargeFull = true;
            push(sim, 'charge_full', { x: p.x, y: p.y });
        }
    }

    function blockedAt(sim, x) {
        const p = sim.player;
        const stage = sim.stage;
        const TILE = stage.tileSize;
        const r0 = Math.floor((p.y - p.h + 2) / TILE);
        const r1 = Math.floor((p.y - 2) / TILE);
        for (let tx = Math.floor((x - p.w / 2) / TILE); tx <= Math.floor((x + p.w / 2) / TILE); tx++) {
            for (let ty = r0; ty <= r1; ty++) if (Ph().isSolidTile(stage, tx, ty)) return true;
        }
        return false;
    }

    // Rune-weaver special: teleport up to dist px along facing, stopped by rock and the stage bounds. Not gated.
    function blink(sim, dist) {
        const p = sim.player;
        const dir = p.facing >= 0 ? 1 : -1;
        const x0 = p.x;
        let moved = 0;
        while (moved + 0.001 < dist) {
            const step = Math.min(T.blinkStep, dist - moved);
            if (blockedAt(sim, p.x + dir * step)) break;
            p.x += dir * step;
            moved += step;
        }
        if (moved < T.blinkMin) {
            p.x = x0;
            return false;
        }
        p.invulnTimer = Math.max(p.invulnTimer, T.blinkInvuln);
        p.blinkCooldown = T.blinkCooldown;
        p.blinkTimer = T.blinkAnim;
        p.vy = 0;
        push(sim, 'blink', { x0: x0, y0: p.y, x: p.x, y: p.y, dir: dir });
        burst(sim, 'rune', x0, p.y - 22, 8, { color: '#a78bfa', speed: 120, arc: Math.PI * 2, life: 0.4 });
        burst(sim, 'rune', p.x, p.y - 22, 8, { color: '#c4b5fd', speed: 120, arc: Math.PI * 2, life: 0.4 });
        return true;
    }

    // Anim states of the moves. low=false: blink/ledge states that outrank swing and climb; low=true: the ones below climb.
    function animState(sim, low) {
        const p = sim.player;
        if (!low) {
            if (p.blinkTimer > 0) return 'blink';
            if (p.ledge) return p.ledge.phase === 'up' ? 'ledge_up' : 'ledge';
            return null;
        }
        if (p.wallJumpTimer > 0) return 'walljump';
        if (p.wall !== 0 && !p.onGround) return 'wall';
        if (p.releaseTimer > 0) return 'release';
        if (p.charge >= T.chargeShow) return 'charge';
        return null;
    }

    // The stun strips movement and attack input (jump, steer, attack, dash) for its duration.
    function stripInput(input) {
        return Object.assign({}, input, { left: false, right: false, jump: false, jumpPressed: false, attackPressed: false, attackHeld: false, dashPressed: false });
    }

    root.RunenpfadMoves = {
        T: T,
        enabled: enabled,
        tick: tick,
        steer: steer,
        wallJump: wallJump,
        slide: slide,
        ledge: ledge,
        grabLedge: grabLedge,
        charge: charge,
        blink: blink,
        animState: animState,
        stripInput: stripInput
    };
})(typeof window !== 'undefined' ? window : globalThis);
