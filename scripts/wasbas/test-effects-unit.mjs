import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export async function checkEffects(R, fakeEnv, fakeInstantiate) {
  const values = [1, 320, 180, 0, 96, -1, -1, 1, 1, 0, 1, 1];
  for (const msg of [{ type: 'wb:run', runId: 'fx', wasm: new ArrayBuffer(8) }, { type: 'wb:effect-values', runId: 'fx' }]) {
    const clean = R.checkRunnerMessage({ ...msg, effectValues: values });
    assert.deepEqual(clean.effectValues, values);
    assert.notEqual(clean.effectValues, values);
    for (const bad of [null, [], Array(12), values.concat(0), ...[NaN, Infinity, '0', 3e9].map(n => [n, ...values.slice(1)])]) {
      assert.equal(R.checkRunnerMessage({ ...msg, effectValues: bad }), null);
    }
  }
  // Use the real host and a suspended guest so the run stays alive across edits.
  let read;
  const env = fakeEnv({ instantiate: fakeInstantiate((wb, io, imports) => ({
    main() {
      read = () => io.str(imports.wb_io.load_data(4096, io.put('fx')));
      return wb.sleep(100);
    },
    resume() { return 0; },
  })) });
  const session = R.createRunnerSession(env);
  const run = { type: 'wb:run', runId: 'fx', wasm: new ArrayBuffer(8) };
  await session.handle({ ...run, effectValues: values });
  assert.equal(env.focused, 0);
  assert.equal(read(), values.join(' '));
  const update = { type: 'wb:effect-values', runId: 'fx', effectValues: [7, ...values.slice(1)] };
  session.handle({ ...update, runId: 'previous' });
  assert.equal(read(), values.join(' '));
  session.handle(update);
  assert.equal(read(), update.effectValues.join(' '));
  session.handle({ type: 'wb:stop', runId: 'fx' });
  await session.handle({ ...run, runId: 'app', store: { version: 1, data: { fx: 'saved' }, files: {} } });
  session.handle({ ...update, runId: 'app' });
  assert.equal(read(), 'saved');
  session.handle({ type: 'wb:stop', runId: 'app' });
  assert.ok(!env.posted.some(msg => msg.type === 'wb:store'));

  const IDE = {};
  const file = new URL('../../ui/js/desktop/apps/wasbas/wasbas-effects.js', import.meta.url);
  vm.runInNewContext(readFileSync(file, 'utf8'), { window: { WasBasIDE: IDE } });
  const expected = readFileSync(new URL('../../internal/wasbas/testdata/conformance/media_effects_catalog.out', import.meta.url), 'utf8');
  const { names, defaults, command } = IDE.effectCatalog;
  const rows = expected.trim().split(/\r?\n/).slice(0, 30);
  for (const world of [false, true]) {
    const v = defaults(world);
    assert.deepEqual([...names[+world]], rows.map(row => row.split(' ')[+world]));
    names[+world].forEach((key, i) => {
      v[0] = i + 1;
      const prefix = world ? 'Effect3D "' + key + '", 0, 0, 0, 1' : 'Effect2D "' + key + '", 320, 180, 110';
      assert.equal(command(world, v), prefix + ', -1, -1, 1, 1, 0, 1, 1');
      v[6] = 0x00ff01;
      assert.equal(command(world, v), prefix + ', -1, &H00FF01, 1, 1, 0, 1, 1');
      v[6] = -1;
    });
  }
}
