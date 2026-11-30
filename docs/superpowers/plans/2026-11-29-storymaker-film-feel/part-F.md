# Part F: Review fixes

> Generated from the drafted and tested commits 97a4f2836..7a059d767. Apply the tasks in order. "replace ... with" blocks are exact: the old text occurs once in the file before the task.

### Task F1: footsteps carry no hit and sit at the plain sfx reference

**Files:**
- Modify: `assets/storymaker/README.md`
- Modify: `assets/storymaker/lib/catalog.mjs`
- Modify: `assets/storymaker/test/catalog.test.mjs`
- Modify: `ui/img/storymaker/catalog.json` (generated)

- [ ] **Step 1: Write the failing test**

In `assets/storymaker/test/catalog.test.mjs`, replace:

```js
  for (const s of ['wood', 'concrete', 'carpet', 'grass']) { // Kenney recordings, hit without a dip
    const e = sfx.find((x) => x.id === 'sfx.step-' + s);
    assert.deepEqual(e.source, { kind: 'recording', basis: `Kenney Impact Sounds footstep_${s}_00N`, url: 'https://kenney.nl/assets/impact-sounds' });
    assert.equal(e.hit.dip_db, 0);
    assert.equal(e.align, 'peak');
  }
  const byId = Object.fromEntries(sfx.map((e) => [e.id, e]));
```

with:

```js
  for (const s of ['wood', 'concrete', 'carpet', 'grass']) { // Kenney recordings, hit without a dip
    const e = sfx.find((x) => x.id === 'sfx.step-' + s);
    assert.deepEqual(e.source, { kind: 'recording', basis: `Kenney Impact Sounds footstep_${s}_00N`, url: 'https://kenney.nl/assets/impact-sounds' });
    assert.equal(e.hit, undefined); // plain sfx reference, narration -12 LU, like typing
    assert.equal(e.align, 'peak');
  }
  const byId = Object.fromEntries(sfx.map((e) => [e.id, e]));
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test assets/storymaker/test/catalog.test.mjs`
Expected: footstep entry hit was { over_db: 4.5, dip_db: 0 }, expected undefined

- [ ] **Step 3: Implement**

In `assets/storymaker/README.md`, replace:

```markdown
of the peak, peak and impact are the largest sample (align peak).

`step-carpet_2.wav` and `step-carpet_3.wav` are byte-identical, because the upstream files `footstep-carpet-001.ogg` and `-002.ogg` are.
The `hit` of the step sounds is `{over_db: 4.5, dip_db: 0}`: `over_db` is borrowed from pop and must be confirmed by ear with earshot.

`test/sfx.test.mjs` compares the files with this table.
```

with:

```markdown
of the peak, peak and impact are the largest sample (align peak).

`step-carpet_2.wav` and `step-carpet_3.wav` are byte-identical, because the upstream files `footstep-carpet-001.ogg` and `-002.ogg` are.
The step sounds have no `hit`: like the repeated `typing` sounds they sit at the plain sfx reference, narration -12 LU.

`test/sfx.test.mjs` compares the files with this table.
```

In `assets/storymaker/lib/catalog.mjs`, replace:

```js
    takes: [[336.5, 8.8, 13.5, 13.5, -18, -3.2], [311.5, 8.5, 12.5, 12.5, -18.33, -1.1], [308, 8, 12.5, 12.5, -18, -4.2], [298.5, 7.8, 12.5, 12.5, -18, -2.6], [276.5, 8, 11.5, 11.5, -19.03, -1], [307.6, 8, 12.5, 12.5, -19.21, -1.2]],
  },
  'step-wood': {
    tags: ['footstep', 'step', 'wood'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_wood_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[264.1, 0.3, 2.6, 2.6, -18, -2.7], [248.7, 0.2, 3, 3, -18, -3.7], [248.5, 0.3, 3.4, 3.4, -18, -4], [248.6, 0.3, 2.2, 2.2, -18, -2]],
  },
  'step-concrete': {
    tags: ['footstep', 'step', 'concrete'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_concrete_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[103, 0.2, 1.1, 1.1, -20.01, -1.5], [104.8, 0.1, 0.9, 0.9, -21.45, -1.5], [109.9, 0.1, 1.1, 1.1, -21.48, -1.5], [107.6, 0.2, 1, 1, -20.53, -1.5]],
  },
  'step-carpet': {
    tags: ['footstep', 'step', 'carpet'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_carpet_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[157.7, 0.5, 4.9, 4.9, -20.14, -1.5], [141.9, 0.4, 2.9, 2.9, -18, -2.9], [141.9, 0.4, 2.9, 2.9, -18, -2.9], [141.9, 0.5, 5.1, 5.1, -20, -1.5]],
  },
  'step-grass': {
    tags: ['footstep', 'step', 'grass'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_grass_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[774.7, 0.1, 0.9, 0.9, -20.14, -1.5], [670.7, 0.2, 1, 1, -19.3, -1.4], [689.6, 0.1, 1.1, 1.1, -19.85, -1.5], [666.4, 0.1, 0.9, 0.9, -20.55, -1.5]],
  },
```

with:

```js
    takes: [[336.5, 8.8, 13.5, 13.5, -18, -3.2], [311.5, 8.5, 12.5, 12.5, -18.33, -1.1], [308, 8, 12.5, 12.5, -18, -4.2], [298.5, 7.8, 12.5, 12.5, -18, -2.6], [276.5, 8, 11.5, 11.5, -19.03, -1], [307.6, 8, 12.5, 12.5, -19.21, -1.2]],
  },
  'step-wood': {
    tags: ['footstep', 'step', 'wood'], align: 'peak',
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_wood_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[264.1, 0.3, 2.6, 2.6, -18, -2.7], [248.7, 0.2, 3, 3, -18, -3.7], [248.5, 0.3, 3.4, 3.4, -18, -4], [248.6, 0.3, 2.2, 2.2, -18, -2]],
  },
  'step-concrete': {
    tags: ['footstep', 'step', 'concrete'], align: 'peak',
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_concrete_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[103, 0.2, 1.1, 1.1, -20.01, -1.5], [104.8, 0.1, 0.9, 0.9, -21.45, -1.5], [109.9, 0.1, 1.1, 1.1, -21.48, -1.5], [107.6, 0.2, 1, 1, -20.53, -1.5]],
  },
  'step-carpet': {
    tags: ['footstep', 'step', 'carpet'], align: 'peak',
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_carpet_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[157.7, 0.5, 4.9, 4.9, -20.14, -1.5], [141.9, 0.4, 2.9, 2.9, -18, -2.9], [141.9, 0.4, 2.9, 2.9, -18, -2.9], [141.9, 0.5, 5.1, 5.1, -20, -1.5]],
  },
  'step-grass': {
    tags: ['footstep', 'step', 'grass'], align: 'peak',
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_grass_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[774.7, 0.1, 0.9, 0.9, -20.14, -1.5], [670.7, 0.2, 1, 1, -19.3, -1.4], [689.6, 0.1, 1.1, 1.1, -19.85, -1.5], [666.4, 0.1, 0.9, 0.9, -20.55, -1.5]],
  },
```

- [ ] **Step 4: Rebuild the generated files**

Run: node scripts/build-storymaker-catalog.mjs, then node scripts/build-storymaker-catalog.mjs --check (git checkout LF-only phantom diffs of unchanged thumbs)

- [ ] **Step 5: Run the test and see it pass**

Run: `node --test assets/storymaker/test/catalog.test.mjs`
Expected: catalog and sfx tests pass (19), catalog --check up to date

- [ ] **Step 6: Commit**

```bash
git add assets/storymaker/README.md assets/storymaker/lib/catalog.mjs assets/storymaker/test/catalog.test.mjs ui/img/storymaker/catalog.json
git commit -m "storymaker: footsteps carry no hit and sit at the plain sfx reference"
```

### Task F2: chained walks carry weight and phase over the join

**Files:**
- Modify: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Modify: `ui/js/storymaker/walk.js`

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
            assert.ok(e.walks.list.length >= 1 && e.walks.list.every(w => w.data.stride > 0), 'every walking interval carries a stride');
            for (const w of e.walks.list) for (let k = 0; k <= 8; k++) {
                const at = w.t0 + (w.t1 - w.t0) * k / 8 - (k === 8 ? 1e-9 : 0), s = SM.scene.evalEntity(e, at);
                near(s.walkCycles * w.data.stride, dist(e, w.t0, at), 1e-6, id + ' distance at ' + at);
                assert.ok(s.walkWeight >= 0 && s.walkWeight <= 1);
            }
        }
```

with:

```js
            assert.ok(e.walks.list.length >= 1 && e.walks.list.every(w => w.data.stride > 0), 'every walking interval carries a stride');
            for (const w of e.walks.list) for (let k = 0; k <= 8; k++) {
                const at = w.t0 + (w.t1 - w.t0) * k / 8 - (k === 8 ? 1e-9 : 0), s = SM.scene.evalEntity(e, at);
                near((s.walkCycles - SM.scene.evalEntity(e, w.t0).walkCycles) * w.data.stride, dist(e, w.t0, at), 1e-6, id + ' distance since the start of the walk at ' + at);
                assert.ok(s.walkWeight >= 0 && s.walkWeight <= 1);
            }
        }
```

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    assert.ok(w2.t0 > w1.t1 && w2.t0 < w1.t1 + 0.35, 'the second walk starts inside the settle: ' + (w2.t0 - w1.t1));
    const e1 = SM.scene.evalEntity(chain, (w1.t1 + w2.t0) / 2), e2 = SM.scene.evalEntity(chain, w2.t0 + 0.05);
    near(e1.walkCycles, SM.scene.evalEntity(chain, w1.t1).walkCycles, 1e-12, 'still the first walk');
    near(e2.walkCycles * w2.data.stride, Math.hypot(chain.x.at(w2.t0 + 0.05) - chain.x.at(w2.t0), chain.y.at(w2.t0 + 0.05) - chain.y.at(w2.t0)), 1e-6, 'the new walk counts from its own start');
    assert.ok(e2.walkWeight < 0.5);
    // the settle adds no scene time
    const plain = compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }]));
    assert.equal(SM.scene.entityEnd(actor(plain, 'bo')), actor(plain, 'bo').walks.list[0].t1);
```

with:

```js
    assert.ok(w2.t0 > w1.t1 && w2.t0 < w1.t1 + 0.35, 'the second walk starts inside the settle: ' + (w2.t0 - w1.t1));
    const e1 = SM.scene.evalEntity(chain, (w1.t1 + w2.t0) / 2), e2 = SM.scene.evalEntity(chain, w2.t0 + 0.05);
    near(e1.walkCycles, SM.scene.evalEntity(chain, w1.t1).walkCycles, 1e-12, 'still the first walk');
    near(e2.walkCycles, SM.scene.evalEntity(chain, w1.t1).walkCycles + Math.hypot(chain.x.at(w2.t0 + 0.05) - chain.x.at(w2.t0), chain.y.at(w2.t0 + 0.05) - chain.y.at(w2.t0)) / w2.data.stride, 1e-6, 'the new walk continues the phase of the first');
    assert.ok(e2.walkWeight > 0.5, 'and keeps the carried weight');
    // the settle adds no scene time
    const plain = compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }]));
    assert.equal(SM.scene.entityEnd(actor(plain, 'bo')), actor(plain, 'bo').walks.list[0].t1);
```

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    story.scenes[0].environment = 'env.abstract-tech';
    assert.equal(stepsOf(SM.compile(story, {}, real)).length, 0, 'abstract-tech is silent');
});
```

with:

```js
    story.scenes[0].environment = 'env.abstract-tech';
    assert.equal(stepsOf(SM.compile(story, {}, real)).length, 0, 'abstract-tech is silent');
});

check('chained walks keep the legs: the weight starts at the carried settle weight, the phase is continuous over the join, a gap of SETTLE or more starts clean', () => {
    const join = delay => {
        const e = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }, { do: 'walk', who: 'bo', to: 'right', ease: 'linear', delay }])), 'bo');
        return { e, w1: e.walks.list[0], w2: e.walks.list[1], ev: s => SM.scene.evalEntity(e, s) };
    };
    for (const delay of [0, 0.15, 0.3]) {
        const { w1, w2, ev } = join(delay), before = ev(w2.t0 - 1e-7), at = ev(w2.t0);
        assert.ok(w2.t0 >= w1.t1 - 1e-9 && w2.t0 < w1.t1 + 0.35, 'inside the settle: ' + (w2.t0 - w1.t1));
        assert.ok(before.walkWeight > 0.05, 'the first walk is still settling: ' + before.walkWeight);
        assert.ok(at.walkWeight >= before.walkWeight - 1e-6, 'weight at the join ' + at.walkWeight + ' keeps ' + before.walkWeight + ' (delay ' + delay + ')');
        near(at.walkCycles, before.walkCycles, 1e-6, 'the phase does not jump at the join (delay ' + delay + ')');
        let last = at.walkWeight;
        for (let s = w2.t0; s <= w2.t0 + 0.4; s += 1 / 30) { const e = ev(s); assert.ok(e.walkWeight >= last - 1e-9 || e.walkWeight >= 0.999, 'no dip after the join'); last = e.walkWeight; }
        const adv = ev(w2.t0 + 1 / 30).walkCycles - at.walkCycles;
        assert.ok(adv >= 0 && adv < 0.2, 'the next frame advances by a frame: ' + adv);
    }
    const { w1, w2, ev } = join(0.5);
    assert.ok(w2.t0 >= w1.t1 + 0.35, 'a gap of SETTLE or more');
    near(ev(w2.t0).walkWeight, 0, 1e-12, 'starts at weight 0');
    near(ev(w2.t0 + 0.05).walkCycles * w2.data.stride, Math.hypot(ev(w2.t0 + 0.05).x - ev(w2.t0).x, ev(w2.t0 + 0.05).y - ev(w2.t0).y), 1e-6, 'counts from its own start');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk)`
Expected: weight at the join 0 keeps 1 (delay 0)

- [ ] **Step 3: Implement**

In `ui/js/storymaker/walk.js`, replace:

```js
        return Math.sqrt(dx * dx + dy * dy);
    }

    // cycles(entity, t): the cycles walked since the start of the walk, |P(t) - P(t0)| / stride, or null when no walk shapes
    // the legs at t. While the actor settles after the walk, the cycle holds its phase at t1.
    function cycles(entity, t) {
        var w = walkAt(entity, t);
        return w ? distance(entity, w.iv, w.settling ? w.iv.t1 : t) / w.iv.data.stride : null;
    }

    // weight(entity, t): how much of the walk the legs show, 0 to 1. It rises over the first START seconds of a walk, stays 1,
    // and falls to 0 over SETTLE seconds after the walk. The end of a walk has no blend of its own in the walk.
    function weight(entity, t) {
        var w = walkAt(entity, t);
        if (!w) return 0;
        var iv = w.iv, rise = function (at) { return smooth((at - iv.t0) / START); };
        return w.settling ? rise(iv.t1) * (1 - smooth((t - iv.t1) / SETTLE)) : rise(t);
    }
```

with:

```js
        return Math.sqrt(dx * dx + dy * dy);
    }

    // carryOf(entity, iv): what a walk takes over from the walk before it, {cycles, weight}. The walk before is the one that
    // ended last at or before t0 and less than SETTLE ago. The legs of a chain of walks then neither dip to idle nor jump:
    // the cycle count goes on from the held phase, the weight starts at the weight the settle had reached.
    function carryOf(entity, iv) {
        var list = entity.walks.list, prev = null;
        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            if (it !== iv && hasStride(it) && it.t0 < iv.t0 && it.t1 <= iv.t0 + 1e-9 && iv.t0 < it.t1 + SETTLE && (!prev || it.t1 >= prev.t1)) prev = it;
        }
        if (!prev) return { cycles: 0, weight: 0 };
        var c = carryOf(entity, prev), held = Math.max(smooth((prev.t1 - prev.t0) / START), c.weight);
        return { cycles: c.cycles + distance(entity, prev, prev.t1) / prev.data.stride, weight: held * (1 - smooth((iv.t0 - prev.t1) / SETTLE)) };
    }

    // cycles(entity, t): the cycles walked since the start of the walk, |P(t) - P(t0)| / stride, plus what a walk just before
    // carries over, or null when no walk shapes the legs at t. While the actor settles after the walk, the cycle holds its phase at t1.
    function cycles(entity, t) {
        var w = walkAt(entity, t);
        return w ? carryOf(entity, w.iv).cycles + distance(entity, w.iv, w.settling ? w.iv.t1 : t) / w.iv.data.stride : null;
    }

    // weight(entity, t): how much of the walk the legs show, 0 to 1. It rises over the first START seconds of a walk (never
    // below the weight carried over from the walk before), stays 1, and falls to 0 over SETTLE seconds after the walk.
    // The end of a walk has no blend of its own in the walk.
    function weight(entity, t) {
        var w = walkAt(entity, t);
        if (!w) return 0;
        var iv = w.iv, c = carryOf(entity, iv).weight, rise = function (at) { return Math.max(smooth((at - iv.t0) / START), c); };
        return w.settling ? rise(iv.t1) * (1 - smooth((t - iv.t1) / SETTLE)) : rise(t);
    }
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk)`
Expected: 363 passed, 0 failed; check:ui ok

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/37-walk.mjs ui/js/storymaker/player.bundle.js ui/js/storymaker/walk.js
git commit -m "storymaker: chained walks carry weight and phase over the join"
```

### Task F3: each walking beat keeps its own footfalls

**Files:**
- Modify: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Modify: `ui/js/storymaker/walk.js`

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    near(ev(w2.t0).walkWeight, 0, 1e-12, 'starts at weight 0');
    near(ev(w2.t0 + 0.05).walkCycles * w2.data.stride, Math.hypot(ev(w2.t0 + 0.05).x - ev(w2.t0).x, ev(w2.t0 + 0.05).y - ev(w2.t0).y), 1e-6, 'counts from its own start');
});
```

with:

```js
    near(ev(w2.t0).walkWeight, 0, 1e-12, 'starts at weight 0');
    near(ev(w2.t0 + 0.05).walkCycles * w2.data.stride, Math.hypot(ev(w2.t0 + 0.05).x - ev(w2.t0).x, ev(w2.t0 + 0.05).y - ev(w2.t0).y), 1e-6, 'counts from its own start');
});

check('footsteps: two walking beats of one actor that start together each keep their own footfalls', () => {
    for (const beats of [
        [{ do: 'enter', who: 'anna', to: 'left' }, { do: 'walk', who: 'anna', to: 'right', with: 'prev' }],
        [{ do: 'walk', who: 'bo', to: 'left' }, { do: 'exit', who: 'bo', with: 'prev' }]
    ]) {
        const out = SM.compile(film('v3', beats.concat([{ do: 'wait', seconds: 4 }]), { auto_sfx: true }), {}, stepCatalog('wood')); // a wait keeps every step inside the film
        const e = actor(out, beats[0].who), [a, b] = e.walks.list;
        assert.equal(e.walks.list.length, 2);
        assert.ok(Math.abs(a.t0 - b.t0) < 1e-9, 'the walks start together');
        const want = [a, b].map(iv => SM.walk.footfalls(sceneOf(out), e, iv, SM.scene.indexCatalog(stepCatalog('wood'))).length);
        assert.ok(want[0] > 0 && want[1] > 0 && want[0] !== want[1], 'the two walks differ: ' + want);
        assert.equal(stepsOf(out).length, want[0] + want[1], 'each walk gives its own steps: ' + want);
    }
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk)`
Expected: each walk gives its own steps: 10,16 (expected 26, got 32)

- [ ] **Step 3: Implement**

In `ui/js/storymaker/beats.js`, replace:

```js
                issues.push(P.issue('warning', sid, beatPath(j, 'cue'), 'cue_late', 'The previous beat on this target still runs at marker {' + b.cue + '}; this beat lands at ' + (start + lead).toFixed(2) + ' s.', { at_seconds: start + lead }));
            }
            if (b.do === 'say') { start = sayStart(b, j, start); end = start + dur; }
            spec.run(b, j, start, dur, tgt);
            if (tgt) lastEnd.set(tgt, Math.max(lastEnd.get(tgt) || 0, end));
            var me = { j: j, kind: b.do, tgt: tgt, start: start, dur: dur, end: end, landing: SM.motion.isArrival(b) ? start + lead : null, cued: cueT !== undefined };
            log.push(me);
            cursor = byPrev ? Math.max(cursor, end) : end;
            if (!byPrev || end >= anchor.end) anchor = me;
```

with:

```js
                issues.push(P.issue('warning', sid, beatPath(j, 'cue'), 'cue_late', 'The previous beat on this target still runs at marker {' + b.cue + '}; this beat lands at ' + (start + lead).toFixed(2) + ' s.', { at_seconds: start + lead }));
            }
            if (b.do === 'say') { start = sayStart(b, j, start); end = start + dur; }
            var walks0 = tgt && tgt.walks ? tgt.walks.list.length : 0;
            spec.run(b, j, start, dur, tgt);
            if (tgt) lastEnd.set(tgt, Math.max(lastEnd.get(tgt) || 0, end));
            var me = { j: j, kind: b.do, tgt: tgt, start: start, dur: dur, end: end, landing: SM.motion.isArrival(b) ? start + lead : null, cued: cueT !== undefined, walk: tgt && tgt.walks && tgt.walks.list.length > walks0 ? tgt.walks.list[tgt.walks.list.length - 1] : null };
            log.push(me);
            cursor = byPrev ? Math.max(cursor, end) : end;
            if (!byPrev || end >= anchor.end) anchor = me;
```

In `ui/js/storymaker/walk.js`, replace:

```js

    // stepEvents(o): the step sounds of a storyboard scene, [{ref, t, take}] in scene time. o = {sceneId, scene, log, entry,
    // cat, lastTake}: entry is the catalog entry of sfx.step-<surface>, log the scene's beat log. Each enter, exit and walk
    // beat of a v3 actor has the walking interval that starts with it; its footfalls give one event each, at the footfall minus
    // 0.03 s minus the impact of the take (never before 0).
    function stepEvents(o) {
        var out = [];
```

with:

```js

    // stepEvents(o): the step sounds of a storyboard scene, [{ref, t, take}] in scene time. o = {sceneId, scene, log, entry,
    // cat, lastTake}: entry is the catalog entry of sfx.step-<surface>, log the scene's beat log. Each enter, exit and walk
    // beat of a v3 actor has the walking interval that it added (row.walk); its footfalls give one event each, at the footfall minus
    // 0.03 s minus the impact of the take (never before 0).
    function stepEvents(o) {
        var out = [];
```

In `ui/js/storymaker/walk.js`, replace:

```js
            var e = row.tgt;
            if (row.kind !== 'enter' && row.kind !== 'exit' && row.kind !== 'walk') return;
            if (!e || e.type !== 'actor' || !e.v3 || !e.walks) return;
            var iv = null;
            for (var i = 0; i < e.walks.list.length; i++) if (Math.abs(e.walks.list[i].t0 - row.start) < 1e-9) iv = e.walks.list[i];
            if (!iv) return;
            footfalls(o.scene, e, iv, o.cat).forEach(function (f) {
                var pick = SM.motion.pickTake(o.sceneId, row.j, o.entry, f.k, o.lastTake);
```

with:

```js
            var e = row.tgt;
            if (row.kind !== 'enter' && row.kind !== 'exit' && row.kind !== 'walk') return;
            if (!e || e.type !== 'actor' || !e.v3 || !e.walks) return;
            var iv = row.walk;   // the interval that the beat's run added (beats.js), not looked up by its start
            if (!iv) return;
            footfalls(o.scene, e, iv, o.cat).forEach(function (f) {
                var pick = SM.motion.pickTake(o.sceneId, row.j, o.entry, f.k, o.lastTake);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk)`
Expected: 364 passed, 0 failed; check:ui ok

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/37-walk.mjs ui/js/storymaker/beats.js ui/js/storymaker/player.bundle.js ui/js/storymaker/walk.js
git commit -m "storymaker: each walking beat keeps its own footfalls"
```

### Task F4: the catalog version also hashes the manifest metadata

**Files:**
- Modify: `assets/storymaker/lib/catalog.mjs`
- Modify: `assets/storymaker/lib/raster-catalog.mjs`
- Modify: `assets/storymaker/test/catalog.test.mjs`
- Modify: `ui/img/storymaker/catalog.json` (generated)
- Modify: `ui/storymaker_raster_catalog_test.go`

- [ ] **Step 1: Write the failing test**

In `assets/storymaker/test/catalog.test.mjs`, replace:

```js
  assert.equal(built.manifest.entries.filter((e) => e.kind === 'environment').length, ENVIRONMENT_IDS.length + 1);
  assert.deepEqual(validateRasterOutputs(built), []);
});
```

with:

```js
  assert.equal(built.manifest.entries.filter((e) => e.kind === 'environment').length, ENVIRONMENT_IDS.length + 1);
  assert.deepEqual(validateRasterOutputs(built), []);
});

test('versionOf includes catalog.json with its version field blanked: a metadata-only change changes the version', () => {
  const manifest = (version, surface) => `{"schema":"storymaker-catalog/2","version":"${version}","entries":[{"id":"env.office","surface":"${surface}"}]}\n`;
  const withManifest = (text) => new Map([['rig/human.json', '{}\n'], ['catalog.json', text]]);
  const a = versionOf(withManifest(manifest('', 'carpet'))), b = versionOf(withManifest(manifest('', 'wood')));
  assert.notEqual(a, b, 'a surface change moves the version');
  assert.equal(versionOf(withManifest(manifest('aaaaaaaaaaaa', 'carpet'))), a, 'the stored version itself is not hashed');
  const built = buildOutputs();
  assert.equal(built.manifest.version, versionOf(built.files));
  assert.ok(built.files.get('catalog.json').includes(`"version":"${built.manifest.version}"`));
});
```

In `ui/storymaker_raster_catalog_test.go`, replace:

```go
	version := sha256.New()
	for _, file := range paths {
		if file == "catalog.json" {
			continue
		}
		meta, ok := files[file]
```

with:

```go
	version := sha256.New()
	for _, file := range paths {
		if file == "catalog.json" {
			// the manifest counts with its version field blanked (assets/storymaker/lib/catalog.mjs versionOf)
			manifest, err := os.ReadFile(filepath.Join(storymakerCatalogDir, "catalog.json"))
			if err != nil {
				t.Fatal(err)
			}
			version.Write(smLF(bytes.Replace(manifest, []byte(`"version":"`+c.Version+`"`), []byte(`"version":""`), 1)))
			continue
		}
		meta, ok := files[file]
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test assets/storymaker/test/catalog.test.mjs`
Expected: a surface change moves the version (both hashes ca3d163bab05)

- [ ] **Step 3: Implement**

In `assets/storymaker/lib/catalog.mjs`, replace:

```js
  return Buffer.isBuffer(expected) ? onDisk.equals(expected) : lf(onDisk.toString('utf8')) === expected;
}

/** sha256 over every output except catalog.json in sorted path order, text LF-normalised and Buffers raw, first 12 hex. */
export function versionOf(files) {
  const h = crypto.createHash('sha256');
  for (const p of [...files.keys()].filter((k) => k !== 'catalog.json').sort()) {
    const content = files.get(p);
    h.update(Buffer.isBuffer(content) ? content : Buffer.from(lf(content), 'utf8'));
  }
  return h.digest('hex').slice(0, 12);
```

with:

```js
  return Buffer.isBuffer(expected) ? onDisk.equals(expected) : lf(onDisk.toString('utf8')) === expected;
}

/** sha256 over every output in sorted path order, text LF-normalised and Buffers raw, first 12 hex. catalog.json counts with its
 *  "version" field blanked (so the hash is not self-referential): a change of metadata alone moves the version. */
export function versionOf(files) {
  const h = crypto.createHash('sha256');
  for (const p of [...files.keys()].sort()) {
    let content = files.get(p);
    if (p === 'catalog.json') content = (Buffer.isBuffer(content) ? content.toString('utf8') : content).replace(/"version":"[^"]*"/, '"version":""');
    h.update(Buffer.isBuffer(content) ? content : Buffer.from(lf(content), 'utf8'));
  }
  return h.digest('hex').slice(0, 12);
```

In `assets/storymaker/lib/catalog.mjs`, replace:

```js
  files.set('glyphs.json', glyphsText(buildGlyphs()));
  const manifest = {
    schema: 'storymaker-catalog/1',
    version: versionOf(files),
    stage: STAGE,
    rig: { id: 'rig.human/1', file: 'rig/human.json' },
    glyphs: { file: 'glyphs.json' },
```

with:

```js
  files.set('glyphs.json', glyphsText(buildGlyphs()));
  const manifest = {
    schema: 'storymaker-catalog/1',
    version: '',
    stage: STAGE,
    rig: { id: 'rig.human/1', file: 'rig/human.json' },
    glyphs: { file: 'glyphs.json' },
```

In `assets/storymaker/lib/catalog.mjs`, replace:

```js
    entries,
  };
  files.set('catalog.json', manifestText(manifest));
  return { files, manifest, rig, entries };
}
```

with:

```js
    entries,
  };
  files.set('catalog.json', manifestText(manifest));
  manifest.version = versionOf(files);
  files.set('catalog.json', manifestText(manifest));
  return { files, manifest, rig, entries };
}
```

In `assets/storymaker/lib/raster-catalog.mjs`, replace:

```js
    const total=manifest.files.reduce((n,f)=>n+f.bytes,0);
    if(total>256*1048576)throw new Error(`Delivered catalog exceeds 256 MiB: ${total}`);
    for(const file of manifest.files)if(file.bytes>8*1048576)throw new Error(`Delivery file exceeds 8 MiB: ${file.path}`);
    manifest.version=versionOf(files);put('catalog.json',manifest);
    return {files,manifest,entries,rig};
}
```

with:

```js
    const total=manifest.files.reduce((n,f)=>n+f.bytes,0);
    if(total>256*1048576)throw new Error(`Delivered catalog exceeds 256 MiB: ${total}`);
    for(const file of manifest.files)if(file.bytes>8*1048576)throw new Error(`Delivery file exceeds 8 MiB: ${file.path}`);
    manifest.version='';put('catalog.json',manifest);manifest.version=versionOf(files);put('catalog.json',manifest);
    return {files,manifest,entries,rig};
}
```

- [ ] **Step 4: Rebuild the generated files**

Run: node scripts/build-storymaker-catalog.mjs, then node scripts/build-storymaker-catalog.mjs --check (git checkout LF-only phantom diffs of unchanged thumbs)

- [ ] **Step 5: Run the test and see it pass**

Run: `node --test assets/storymaker/test/catalog.test.mjs`
Expected: catalog tests pass (18), catalog --check up to date

- [ ] **Step 6: Commit**

```bash
git add assets/storymaker/lib/catalog.mjs assets/storymaker/lib/raster-catalog.mjs assets/storymaker/test/catalog.test.mjs ui/img/storymaker/catalog.json ui/storymaker_raster_catalog_test.go
git commit -m "storymaker: the catalog version also hashes the manifest metadata"
```

### Task F5: an outline with a non-text logline or intent is not refused

**Files:**
- Modify: `internal/storymaker/studio_planning_test.go`
- Modify: `internal/storymaker/studio_story.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/studio_planning_test.go`, replace:

```go
		t.Error("s2 must keep its role-based framing")
	}
}
```

with:

```go
		t.Error("s2 must keep its role-based framing")
	}
}

func TestOutlineWithNonTextPlanningFieldsIsNotRefused(t *testing.T) {
	s, _, _ := fixtureStudio(t, nil)
	s.SetPhase(PhaseOutline, "")
	data := map[string]any{"template": "concept_explainer", "logline": []any{"a", "b"}, "scenes": []any{
		map[string]any{"id": "s1", "narration": "Eins zwei drei", "intent": 5},
		map[string]any{"id": "s2", "narration": "Vier fuenf sechs", "intent": "ruhig"},
	}}
	res := s.Call(context.Background(), StudioCall{Tool: ToolStory, Operation: "outline", Args: map[string]any{"data": data}})
	if res.Status != "ok" {
		t.Fatalf("a planning field that is not text must never refuse the outline: %s", res.JSON)
	}
	clipped, _ := answerOf(t, res)["clipped"].([]any)
	if len(clipped) != 2 {
		t.Fatalf("both dropped fields are reported: %s", res.JSON)
	}
	for i, field := range []string{"logline", "s1.intent"} {
		row := clipped[i].(map[string]any)
		if row["field"] != field || !strings.Contains(row["note"].(string), "not text") {
			t.Errorf("entry %d: %v", i, row)
		}
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run TestOutlineWithNonText`
Expected: refused invalid_data, cannot unmarshal array into Go struct field outlineInput.logline of type string

- [ ] **Step 3: Implement**

In `internal/storymaker/studio_story.go`, replace:

```go
// a weak model should not spend a round on it. target_seconds is not read, because the length of
// the job binds and the model cannot stretch the film.
type outlineInput struct {
	Template string         `json:"template"`
	Logline  string         `json:"logline"`
	Scenes   []outlineScene `json:"scenes"`
}

type outlineScene struct {
	ID        string `json:"id"`
	Narration string `json:"narration"`
	Intent    string `json:"intent"`
}

// Limits of the planning text of an outline, in characters. Longer text is clipped, never refused.
```

with:

```go
// a weak model should not spend a round on it. target_seconds is not read, because the length of
// the job binds and the model cannot stretch the film.
type outlineInput struct {
	Template string          `json:"template"`
	Logline  json.RawMessage `json:"logline"`
	Scenes   []outlineScene  `json:"scenes"`
}

type outlineScene struct {
	ID        string          `json:"id"`
	Narration string          `json:"narration"`
	Intent    json.RawMessage `json:"intent"`
}

// Limits of the planning text of an outline, in characters. Longer text is clipped, never refused.
```

In `internal/storymaker/studio_story.go`, replace:

```go
// outlineClip is one planning text that was cut: the field, its limit and the length it had.
type outlineClip struct {
	Field string `json:"field"`
	Limit int    `json:"limit"`
	Was   int    `json:"was"`
}

// clipAtWord trims the blanks of text and cuts it to at most n characters, at the last blank when it cuts inside a word.
```

with:

```go
// outlineClip is one planning text that was cut: the field, its limit and the length it had.
type outlineClip struct {
	Field string `json:"field"`
	Limit int    `json:"limit,omitempty"`
	Was   int    `json:"was,omitempty"`
	Note  string `json:"note,omitempty"`
}

// outlineTextField reads an optional planning text. Anything that is not a string (a number, a list, an object) is dropped
// with a note instead of refusing the outline; an absent field or null is simply empty.
func outlineTextField(raw json.RawMessage, field string, clips *[]outlineClip) string {
	if len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		*clips = append(*clips, outlineClip{Field: field, Note: "The field was not text and was dropped."})
		return ""
	}
	return text
}

// clipAtWord trims the blanks of text and cuts it to at most n characters, at the last blank when it cuts inside a word.
```

In `internal/storymaker/studio_story.go`, replace:

```go
			"Send data in this form: "+outlineExample)
	}
	var clips []outlineClip
	logline := outlinePlanText(in.Logline, "logline", outlineLoglineRunes, &clips)
	intents := map[string]string{}
	scenes := make([]Scene, 0, len(in.Scenes))
	seen := map[string]bool{}
```

with:

```go
			"Send data in this form: "+outlineExample)
	}
	var clips []outlineClip
	logline := outlinePlanText(outlineTextField(in.Logline, "logline", &clips), "logline", outlineLoglineRunes, &clips)
	intents := map[string]string{}
	scenes := make([]Scene, 0, len(in.Scenes))
	seen := map[string]bool{}
```

In `internal/storymaker/studio_story.go`, replace:

```go
			return studioRefused("invalid_data", fmt.Sprintf("The scene %q has no narration in letters or digits.", id), "Write the narration of every scene in real words, not dots or placeholders.")
		}
		seen[id] = true
		if intent := outlinePlanText(row.Intent, id+".intent", outlineIntentRunes, &clips); intent != "" {
			intents[id] = intent
		}
		sc := Scene{ID: id, Narration: s.repairText(strings.TrimSpace(row.Narration))}
```

with:

```go
			return studioRefused("invalid_data", fmt.Sprintf("The scene %q has no narration in letters or digits.", id), "Write the narration of every scene in real words, not dots or placeholders.")
		}
		seen[id] = true
		if intent := outlinePlanText(outlineTextField(row.Intent, id+".intent", &clips), id+".intent", outlineIntentRunes, &clips); intent != "" {
			intents[id] = intent
		}
		sc := Scene{ID: id, Narration: s.repairText(strings.TrimSpace(row.Narration))}
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker -run TestOutlineWithNonText`
Expected: outline tests ok

- [ ] **Step 5: Commit**

```bash
git add internal/storymaker/studio_planning_test.go internal/storymaker/studio_story.go
git commit -m "storymaker: an outline with a non-text logline or intent is not refused"
```

### Task F6: JSON-safe shot_monotony example beat; checked scene assertion in packetPlan

**Files:**
- Modify: `internal/storymaker/studio_packet.go`
- Create: `internal/storymaker/studio_packet_plan_test.go`
- Modify: `scripts/storymaker-tests/38-film-checks.mjs`
- Modify: `ui/js/storymaker/lint.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

Create `internal/storymaker/studio_packet_plan_test.go`:

```go
package storymaker

import "testing"

func TestPacketPlanWithoutASceneEntryDoesNotPanic(t *testing.T) {
	project := Project{Logline: "Ein Film", Intents: map[string]string{"s1": "ruhig"}}
	bare := map[string]any{}
	packetPlan(bare, project, "s1")
	if bare["logline"] != "Ein Film" || bare["scene"] != nil {
		t.Errorf("logline only: %v", bare)
	}
	full := map[string]any{"scene": map[string]any{"id": "s1"}}
	packetPlan(full, project, "s1")
	if full["scene"].(map[string]any)["intent"] != "ruhig" {
		t.Errorf("intent on the scene: %v", full)
	}
}
```

In `scripts/storymaker-tests/38-film-checks.mjs`, replace:

```js
    assert.equal(list[0].fix, 'Show the new place whole before the first cut: patch_scene with {"camera":{"framing":"wide"}}. Keep the cut beats.');
    assert.equal(codes(compile(story(scenes, 'v2')), 'establishing_missing').length, 0);
});
```

with:

```js
    assert.equal(list[0].fix, 'Show the new place whole before the first cut: patch_scene with {"camera":{"framing":"wide"}}. Keep the cut beats.');
    assert.equal(codes(compile(story(scenes, 'v2')), 'establishing_missing').length, 0);
});

check('shot_monotony: the example beat of the fix stays parseable JSON when the cast id carries a quote', () => {
    const id = 'an"na';
    const st = story([flat('s1'), flat('s2'), flat('s3'), flat('s4'), flat('s5')].map(s => ({ ...s, speaker: id, actors: [{ cast: id, at: 'left', pose: 'stand' }] })));
    st.cast[0].id = id;
    const list = codes(compile(st), 'shot_monotony');
    assert.equal(list.length, 1, JSON.stringify(list));
    const example = /add (\{.*\}) with patch_scene/.exec(list[0].fix);
    assert.ok(example, list[0].fix);
    const beat = JSON.parse(example[1]);
    assert.equal(beat.target, id);
    assert.equal(beat.do, 'camera');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (38-film-checks); go test ./internal/storymaker -run TestPacketPlanWithout`
Expected: JSON.parse of the fix example failed at position 42; packetPlan panicked on a nil scene

- [ ] **Step 3: Implement**

In `internal/storymaker/studio_packet.go`, replace:

```go
		packet["logline"] = project.Logline
	}
	if intent := project.Intents[sceneID]; intent != "" {
		packet["scene"].(map[string]any)["intent"] = intent
	}
}
```

with:

```go
		packet["logline"] = project.Logline
	}
	if intent := project.Intents[sceneID]; intent != "" {
		if scene, ok := packet["scene"].(map[string]any); ok {
			scene["intent"] = intent
		}
	}
}
```

In `ui/js/storymaker/lint.js`, replace:

```js
                });
                if (pick) {
                    out.push(SM.plan.issue('minor', null, '/scenes', 'shot_monotony', 'All ' + list.length + ' shots of the film are about ' + seconds(median) + ' s long.',
                        { fix: 'In scene ' + pick.id + ' cut closer in the middle of the narration: add {"do":"camera","op":"medium","target":"' + pick.actor + '","cue_phrase":"' + pick.phrase + '"} with patch_scene and the whole beats list. Mix short shots (1 to 2 s) with long ones (4 to 6 s).' }));
                }
            }
        }
```

with:

```js
                });
                if (pick) {
                    out.push(SM.plan.issue('minor', null, '/scenes', 'shot_monotony', 'All ' + list.length + ' shots of the film are about ' + seconds(median) + ' s long.',
                        { fix: 'In scene ' + pick.id + ' cut closer in the middle of the narration: add ' + JSON.stringify({ do: 'camera', op: 'medium', target: pick.actor, cue_phrase: pick.phrase }) + ' with patch_scene and the whole beats list. Mix short shots (1 to 2 s) with long ones (4 to 6 s).' }));
                }
            }
        }
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (38-film-checks); go test ./internal/storymaker -run TestPacketPlanWithout`
Expected: 365 passed, 0 failed; check:ui ok; packetPlan test ok

- [ ] **Step 6: Commit**

```bash
git add internal/storymaker/studio_packet.go internal/storymaker/studio_packet_plan_test.go scripts/storymaker-tests/38-film-checks.mjs ui/js/storymaker/lint.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: JSON-safe shot_monotony example beat; checked scene assertion in packetPlan"
```

### Task F7: gofmt the planning test

**Files:**
- Modify: `internal/storymaker/studio_planning_test.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/studio_planning_test.go`, replace:

```go
package storymaker

import (
	"encoding/json"
	"context"
	"strings"
	"testing"
)
```

with:

```go
package storymaker

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)
```

- [ ] **Step 2: Run it and see it fail**

Run: `gofmt -l internal/storymaker/ (prints nothing); go test ./internal/storymaker/ -run 'Planning|Outline|Packet'`
Expected: gofmt -l listed internal/storymaker/studio_planning_test.go (import order)

- [ ] **Step 3: Run the test and see it pass**

Run: `gofmt -l internal/storymaker/ (prints nothing); go test ./internal/storymaker/ -run 'Planning|Outline|Packet'`
Expected: no gofmt output; ok aurago/internal/storymaker

- [ ] **Step 4: Commit**

```bash
git add internal/storymaker/studio_planning_test.go
git commit -m "storymaker: gofmt the planning test"
```

