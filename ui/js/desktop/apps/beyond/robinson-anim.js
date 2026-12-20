/* Beyond Robinson animation: the queue that turns the fx list of every action into movement. DOM-free. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const world = BY.robinsonWorld;

    const WALK_MS = 130;      // per tile at 1x
    const SHORT_MS = 380;
    const THROW_MS = 620;
    const STACK_MS = 460;
    const DIG_MS = 1300;
    const REST_MS = 1100;
    const WAIT_MS = 520;
    const DEATH_MS = 900;

    function facingFor(dx, dy) {
        if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : (dx < 0 ? 'left' : 'down');
        return dy > 0 ? 'down' : 'up';
    }

    // Effects follow displayed steps, including when a poll delivers multiple actions at once.
    function create(island, onEffect) {
        const q = {
            items: [], current: null, step: -1, stepStart: 0, tempo: 1, facing: 'down',
            anim: { agent: null, facing: 'down', hidden: new Set(), thrown: null, particles: [], death: null, deathAt: 0 },
            tool: ''
        };

        function idle() {
            q.anim.agent = null;
            q.anim.facing = q.facing;
            q.anim.hidden.clear();
            q.anim.thrown = null;
            q.anim.death = null;
        }

        function applyItem(item) {
            world.applyDelta(island, item.delta);
        }

        function beginStep(now) {
            const item = q.current;
            const steps = item.steps;
            if (q.step < 0 || q.step >= steps.length) {
                finishItem();
                return;
            }
            const step = steps[q.step];
            q.stepStart = now;
            q.tool = item.tool;
            if (typeof step.start === 'function') step.start();
            if (onEffect) onEffect(step.fx);
        }

        function finishItem() {
            const item = q.current;
            if (item) applyItem(item);
            q.current = null;
            q.step = -1;
            q.tool = '';
            idle();
            q.items.shift();
        }

        // The steps of one action, in the order of its fx list.
        function buildSteps(fx) {
            const steps = [];
            const anim = q.anim;
            core.asArray(fx).forEach(function (e) {
                if (!core.isObj(e) || typeof e.kind !== 'string') return;
                const from = core.isObj(e.from) ? { x: Number(e.from.x) || 0, y: Number(e.from.y) || 0 } : null;
                const to = core.isObj(e.to) ? { x: Number(e.to.x) || 0, y: Number(e.to.y) || 0 } : null;
                const id = typeof e.object === 'number' ? e.object : -1;
                const type = typeof e.type === 'string' ? e.type : '';
                const pose = function (name, action) {
                    anim.agent = { x: island.agent.x, y: island.agent.y, facing: q.facing, pose: name, action: action || '' };
                };
                if (e.kind === 'walk') {
                    const path = core.asArray(e.path).filter(core.isObj).map(function (p) {
                        return { x: Number(p.x) || 0, y: Number(p.y) || 0 };
                    });
                    if (path.length < 2 && from && to) path.push(from, to);
                    if (path.length < 2) return;
                    steps.push({
                        dur: Math.max(SHORT_MS, (path.length - 1) * WALK_MS),
                        start: function () {
                            if (id >= 0) anim.hidden.add(id);
                            q.anim.particles = [];
                        },
                        progress: function (p) {
                            const pos = p * (path.length - 1);
                            const i = Math.min(path.length - 2, Math.floor(pos));
                            const f = pos - i;
                            const a = path[i];
                            const b = path[i + 1];
                            q.facing = facingFor(b.x - a.x, b.y - a.y);
                            const step = (Math.floor(p * path.length * 2) % 2) === 0 ? 'stepA' : 'stepB';
                            anim.agent = {
                                x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f,
                                facing: q.facing, pose: id >= 0 ? 'stand' : step, action: id >= 0 ? 'carry' : ''
                            };
                        },
                        end: function () {
                            const last = path[path.length - 1];
                            anim.agent = { x: last.x, y: last.y, facing: q.facing, pose: 'stand', action: '' };
                        }
                    });
                } else if (e.kind === 'pick_up') {
                    steps.push({
                        dur: SHORT_MS,
                        start: function () {
                            if (id >= 0) anim.hidden.add(id);
                            pose('work');
                        },
                        end: function () {
                            pose('stand');
                        }
                    });
                } else if (e.kind === 'drop') {
                    steps.push({
                        dur: SHORT_MS,
                        start: function () {
                            if (id >= 0) anim.hidden.add(id);
                            if (to) anim.thrown = { type: type, x: to.x, y: to.y, lift: 0 };
                            pose('work');
                        },
                        end: function () {
                            anim.thrown = null;
                            pose('stand');
                        }
                    });
                } else if (e.kind === 'throw') {
                    steps.push({
                        dur: THROW_MS,
                        start: function () {
                            if (id >= 0) anim.hidden.add(id);
                            pose('stand', 'throw');
                        },
                        progress: function (p) {
                            if (!from || !to) return;
                            anim.thrown = {
                                type: type, x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p,
                                lift: Math.sin(Math.PI * p) * 1.8
                            };
                        },
                        end: function () {
                            anim.thrown = null;
                            pose('stand');
                        }
                    });
                } else if (e.kind === 'stack') {
                    steps.push({
                        dur: STACK_MS,
                        start: function () {
                            if (id >= 0) anim.hidden.add(id);
                            pose('work');
                        },
                        progress: function (p) {
                            if (!from || !to) return;
                            anim.thrown = {
                                type: type, x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p,
                                lift: Math.sin(Math.PI * p) * 0.9
                            };
                        },
                        end: function () {
                            anim.thrown = null;
                            pose('stand');
                        }
                    });
                } else if (e.kind === 'dig') {
                    steps.push({
                        dur: DIG_MS,
                        start: function () {
                            pose('stand', 'dig');
                        },
                        progress: function (p) {
                            if (!to) return;
                            if (anim.particles.length < 40 && Math.random() < 0.5) {
                                anim.particles.push({
                                    x: to.x + (Math.random() - 0.5) * 0.6, y: to.y + (Math.random() - 0.5) * 0.3,
                                    vx: (Math.random() - 0.5) * 1.6, vy: -1 - Math.random() * 1.2,
                                    life: 0.5 + Math.random() * 0.4, alpha: 1, size: 0.07 + Math.random() * 0.07, color: '#8a6a45'
                                });
                            }
                            void p;
                        },
                        end: function () {
                            pose('stand');
                        }
                    });
                } else if (e.kind === 'forage') {
                    steps.push({
                        dur: SHORT_MS * 1.4,
                        start: function () {
                            pose('work');
                        },
                        progress: function () {
                            if (!to) return;
                            if (anim.particles.length < 24 && Math.random() < 0.35) {
                                anim.particles.push({
                                    x: to.x + (Math.random() - 0.5) * 0.5, y: to.y + (Math.random() - 0.5) * 0.25,
                                    vx: (Math.random() - 0.5) * 1.1, vy: -0.7 - Math.random() * 0.8,
                                    life: 0.4 + Math.random() * 0.3, alpha: 1, size: 0.06 + Math.random() * 0.05, color: '#6ea854'
                                });
                            }
                        },
                        end: function () {
                            pose('stand');
                        }
                    });
                } else if (e.kind === 'fire') {
                    steps.push({ dur: SHORT_MS * 1.6, start: function () { pose('stand', 'fire'); }, end: function () { pose('stand'); } });
                } else if (e.kind === 'extinguish') {
                    // The fire is gone once the step ends and the delta is applied.
                    steps.push({ dur: SHORT_MS * 1.6, start: function () { pose('work'); }, end: function () { pose('stand'); } });
                } else if (e.kind === 'eat' || e.kind === 'drink') {
                    steps.push({ dur: SHORT_MS * 1.3, start: function () { pose('stand', 'eat'); }, end: function () { pose('stand'); } });
                } else if (e.kind === 'use' || e.kind === 'craft') {
                    steps.push({ dur: SHORT_MS * 1.3, start: function () { pose('work'); }, end: function () { pose('stand'); } });
                } else if (e.kind === 'rest') {
                    steps.push({ dur: REST_MS, start: function () { pose('stand', 'sleep'); }, end: function () { pose('stand'); } });
                } else if (e.kind === 'death') {
                    // The fall: the castaway goes down, and the body that lies there is the one of the
                    // cause that killed him. The tile of the fall is the one he died on, which is not
                    // the one he came from: the state of the island follows the fall.
                    steps.push({
                        dur: DEATH_MS,
                        start: function () {
                            anim.death = { cause: type, x: to ? to.x : island.agent.x, y: to ? to.y : island.agent.y, p: 0 };
                            anim.deathAt = q.stepStart;
                        },
                        progress: function (p) {
                            if (!anim.death) return;
                            anim.death.p = p;
                        },
                        end: function () {
                            anim.death = null;
                        }
                    });
                } else {
                    steps.push({ dur: WAIT_MS, start: function () { pose('stand'); } });
                }
                steps[steps.length - 1].fx = e;
            });
            return steps;
        }

        function push(ev) {
            const data = core.isObj(ev) && core.isObj(ev.data) ? ev.data : {};
            const item = { fx: core.asArray(data.fx), delta: data.world, tool: typeof data.tool === 'string' ? data.tool : '', steps: null };
            if (!item.fx.length || core.reducedMotion()) {
                // Reduced motion skips the animation, but still presents live effects.
                if (onEffect) item.fx.filter(core.isObj).forEach(onEffect);
                applyItem(item);
                return;
            }
            item.steps = buildSteps(item.fx);
            if (!item.steps.length) {
                applyItem(item);
                return;
            }
            q.items.push(item);
        }

        function update(now) {
            // Particles live on their own clock and fade out.
            const parts = q.anim.particles;
            for (let i = parts.length - 1; i >= 0; i--) {
                const p = parts[i];
                p.life -= 1 / 60;
                p.x += p.vx / 60;
                p.y += p.vy / 60;
                p.vy += 4 / 60;
                p.alpha = core.clamp(p.life * 2, 0, 1);
                if (p.life <= 0) parts.splice(i, 1);
            }
            if (!q.current) {
                if (!q.items.length) return;
                q.current = q.items[0];
                q.step = 0;
                beginStep(now);
            }
            const item = q.current;
            if (!item) return;
            const step = item.steps[q.step];
            if (!step) {
                finishItem();
                return;
            }
            const backlog = q.items.length > 6 ? 4 : (q.items.length > 3 ? 2 : 1);
            const dur = Math.max(60, step.dur / (q.tempo * backlog));
            const p = core.clamp((now - q.stepStart) / dur, 0, 1);
            if (typeof step.progress === 'function') step.progress(p);
            if (p < 1) return;
            if (typeof step.end === 'function') step.end();
            q.step++;
            if (q.step >= item.steps.length) {
                finishItem();
                if (q.items.length) {
                    q.current = q.items[0];
                    q.step = 0;
                    beginStep(now);
                }
                return;
            }
            beginStep(now);
        }

        return {
            anim: q.anim,
            push: push,
            update: update,
            setTempo: function (n) {
                q.tempo = BY.TEMPOS.indexOf(n) !== -1 ? n : 1;
            },
            tempo: function () {
                return q.tempo;
            },
            tool: function () {
                return q.tool;
            },
            busy: function () {
                return q.items.length > 0 || q.current !== null;
            },
            // clear drops everything that is still queued; the caller rebuilds the island from a snapshot.
            clear: function () {
                q.items = [];
                q.current = null;
                q.step = -1;
                q.tool = '';
                q.anim.particles = [];
                idle();
            }
        };
    }

    BY.robinsonAnim = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
