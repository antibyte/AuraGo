import assert from 'node:assert/strict';

export async function checkBuildLifecycle(useFakeDom, BUILD_OK) {
  const dom = useFakeDom();
  const pending = [];
  const runner = dom.IDE.createRunner({
    host: dom.host, t: k => k,
    api: (url, opts) => new Promise(resolve => pending.push({ url, opts, resolve })),
  });
  dom.send(dom.frames[0], { type: 'wb:ready' });
  const start = n => runner.run({ files: [{ path: 'main.bas', text: 'Print ' + n }] });
  const first = start(1);
  const second = start(2);
  const scope = pending[0].opts.headers['X-WasBas-Client'];
  assert.match(scope, /^[0-9a-f]{32}$/);
  assert.equal(pending[1].opts.headers['X-WasBas-Client'], scope);
  assert.equal(pending[0].opts.signal?.aborted, true);
  assert.equal(pending[1].opts.signal.aborted, false);
  pending[0].resolve(BUILD_OK);
  await first;
  await runner.stop();
  assert.equal(pending[1].opts.signal.aborted, true, 'late completion must leave the new controller intact');
  pending[1].resolve(BUILD_OK);
  await second;
  const third = start(3);
  runner.dispose();
  assert.equal(pending[2].opts.signal.aborted, true);
  pending[2].resolve(BUILD_OK);
  await third;
  assert.equal(dom.frames[0].posted.length, 0);

  // An unchanged restart shares a build partition, but each player receives
  // a new transferable buffer and its own execution identity.
  const requests = [];
  const player = dom.IDE.createRunner({
    host: dom.host, t: k => k,
    api: async (url, opts) => { requests.push(opts); return BUILD_OK; },
  });
  const frame = dom.frames.at(-1);
  dom.send(frame, { type: 'wb:ready' });
  await player.run({ files: [{ path: 'main.bas', text: 'Print 1' }] });
  const firstRun = frame.posted.find(item => item.msg.type === 'wb:run').msg;
  dom.send(frame, { type: 'wb:exit', runId: firstRun.runId, status: 'stopped', exitCode: 0, error: null, detail: '' });
  await player.restart();
  const runs = frame.posted.filter(item => item.msg.type === 'wb:run').map(item => item.msg);
  assert.equal(runs.length, 2);
  assert.notEqual(runs[0].runId, runs[1].runId);
  assert.notEqual(runs[0].wasm, runs[1].wasm);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].body, requests[1].body);
  assert.notEqual(requests[0].headers['X-WasBas-Client'], scope);
  assert.equal(requests[0].headers['X-WasBas-Client'], requests[1].headers['X-WasBas-Client']);
  player.dispose();
}
