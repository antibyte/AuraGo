import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export async function checkEffects(R, fakeEnv, fakeInstantiate) {
  const values = [1, 320, 180, 0, 96, -1, -1, 1, 1, 0, 1, 1];
  for (const msg of [{ type: 'wb:run', runId: 'fx', wasm: new ArrayBuffer(8) }, { type: 'wb:effect-values', runId: 'fx' }]) {
    const clean = R.checkRunnerMessage({ ...msg, effectValues: values });
    assert.deepEqual(clean.effectValues, values);
    assert.notEqual(clean.effectValues, values);
    const stack = Array(8).fill(values).flat();
    assert.deepEqual(R.checkRunnerMessage({ ...msg, effectValues: stack }).effectValues, stack);
    for (const bad of [null, [], Array(12), values.concat(0), stack.concat(values), [...values, ...values.slice(1), NaN],
      ...[NaN, Infinity, '0', 3e9].map(n => [n, ...values.slice(1)])]) {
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
  const update = { type: 'wb:effect-values', runId: 'fx', effectValues: [...values, 37, ...values.slice(1)] };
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
  const { names, defaults, command, mixSource, readMixes } = IDE.effectCatalog;
  const lines = expected.trim().split(/\r?\n/);
  const rows = lines.slice(0, 30);
  const lenses = lines.slice(lines.indexOf('done') + 1, -2);
  assert.equal(lenses.length, 20);
  const { solarTide } = IDE.effectCatalog;
  const demo = readFileSync(new URL('../../internal/wasbas/examples/glassworks/main.bas', import.meta.url), 'utf8');
  assert.ok(demo.replaceAll('\r\n', '\n').includes(mixSource(false, solarTide.layers, solarTide.name, '').declaration));
  for (const world of [false, true]) {
    const v = defaults(world);
    assert.deepEqual([...names[+world]], rows.map(row => row.split(' ')[+world]).concat(world ? [] : lenses));
    names[+world].forEach((key, i) => {
      v[0] = i + 1;
      const prefix = world ? 'Effect3D "' + key + '", 0, 0, 0, 1' : 'Effect2D "' + key + '", 320, 180, 110';
      assert.equal(command(world, v), prefix + ', -1, -1, 1, 1, 0, 1, 1');
      v[6] = 0x00ff01;
      assert.equal(command(world, v), prefix + ', -1, ' + (i >= 30 ? '-1' : '&H00FF01') + ', 1, 1, 0, 1, 1');
      v[6] = -1;
    });
    const layers = [defaults(world), [world ? 22 : 37, ...defaults(world).slice(1)]];
    layers[1][1] += world ? 0.3 : 15;
    if (world) layers[1][3] = 0.5;
    const name = 'Solar Tide';
    const mix = mixSource(world, layers, name, '');
    assert.equal(mix.call, world ? 'Fx_Solar_Tide 0, 0, 0' : 'Fx_Solar_Tide 320, 180');
    assert.ok(mix.declaration.includes(world ? '"reactor", x + 0.3, y, z + 0.5' : '"swirl", x + 15, y'));
    assert.equal(mixSource(world, layers, name, mix.declaration).declaration, undefined);
    assert.ok(mixSource(world, layers, name, 'Dim fx_solar_tide As Integer').call.startsWith('Fx_Solar_Tide_2 '));
    const raw = JSON.stringify([{ name, layers }]);
    assert.equal(JSON.stringify(readMixes(world, raw)), raw);
    assert.equal(readMixes(!world, raw), null);
    for (const bad of ['{', '{}', 'null', '[null]', raw.replace(name, 'a\\nEnd Sub'),
      JSON.stringify([{ name, layers: Array(9).fill(layers[0]) }]),
      JSON.stringify([{ name, layers: [[51, ...layers[0].slice(1)]] }])]) {
      assert.equal(readMixes(world, bad), null);
    }
  }
}
