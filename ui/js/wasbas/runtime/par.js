// Module wb_par: the host rows of WasBas threads, channels and Parallel For (rows 307-314).
// The messages are opaque String blobs, so they never enter the command log (core.js excludes wb_par from it).
// The hub (R.parHub) routes them between the main instance (id 0) and the worker instances. A worker instance is
// either an in-thread instance (a second WebAssembly.Instance of the same module on this JS thread: Node, browsers
// without Workers and the fallback) or a Web Worker. Without a module nobody can be spawned and the base host remains.
// The file also runs inside a Worker (R.parWorkerBoot), so it never touches the DOM.
(function (R) {
  'use strict';
  const FILE_BASE = ['core.js', 'par.js'];

  function cores() {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) return 4;
    const n = typeof navigator !== 'undefined' && navigator ? navigator.hardwareConcurrency : 0;
    return n > 0 ? n | 0 : 4;
  }

  // i32 units: low unit first (C2).
  function i32units(v) {
    v |= 0;
    return String.fromCharCode(v & 0xffff, (v >>> 16) & 0xffff);
  }

  // failBlob is the message the host makes when a worker instance ends: F for a WasBasRuntimeError (the message
  // only for number 1000), F 28 for a stack overflow, X for anything else.
  function failBlob(err) {
    if (err instanceof R.WasBasRuntimeError) {
      const text = err.number === 1000 && typeof err.detail === 'string' ? err.detail : '';
      return 'F' + i32units(err.number) + i32units(err.stmt) + i32units(text.length) + text;
    }
    if (err instanceof RangeError || (err && err.name === 'InternalError' && /recursion/i.test(String(err.message)))) {
      return 'F' + i32units(28) + i32units(-1) + i32units(0);
    }
    return 'X';
  }

  function tickTurn() {
    return new Promise(function (resolve) {
      if (typeof MessageChannel === 'function') {
        const channel = new MessageChannel();
        channel.port1.onmessage = function () {
          channel.port1.close();
          resolve();
        };
        channel.port2.postMessage(0);
      } else {
        setTimeout(resolve, 0);
      }
    });
  }

  // installRows defines the eight wb_par rows on host.imports.wb_par. fns is {cores, spawn, post, recv, from, kill,
  // stat}; wait always suspends with {kind: 'par', block, stmt}.
  function installRows(host, fns) {
    host.imports.wb_par = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_par', name, sig, fn);
    def('cores', '', fns.cores);
    def('spawn', '', fns.spawn);
    def('post', 'is', fns.post);
    def('recv', '', fns.recv);
    def('from', '', fns.from);
    def('wait', 'ii', (block, stmt) => {
      host.pending = { kind: 'par', block: block | 0, stmt: stmt | 0 };
      return 1;
    });
    def('kill', 'i', fns.kill);
    def('stat', 'ii', fns.stat);
  }

  // R.parHub(host, {makeInstance}) installs the rows of the main instance and returns the hub. makeInstance(id, ctx)
  // returns {start(), resume(), deliver(blob, from), kill(), runnable(), async?} or null when no worker is possible.
  // ctx is {post(to, blob), fail(blob), wake()}: post routes a message from the instance, fail posts the host-made F
  // or X message and ends the instance, wake tells a waiting main that an asynchronous instance changed.
  // An instance with async === true runs by itself (a Web Worker); the hub steps every other one at main's waits.
  R.parHub = function (host, opts) {
    const makeInstance = opts && typeof opts.makeInstance === 'function' ? opts.makeInstance : null;
    const insts = new Map();
    const mainQueue = [];
    let mainFrom = 0;
    let nextId = 1;
    let waiter = null;
    let disposed = false;
    const sliceMs = opts && opts.sliceMs >= 0 ? opts.sliceMs : 10;
    const now = opts && typeof opts.now === 'function' ? opts.now : () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

    function wake() {
      if (!waiter) return;
      const w = waiter;
      waiter = null;
      w();
    }

    function route(from, to, blob) {
      if (from > 0 && !insts.has(from)) return;
      if (to === 0) {
        mainQueue.push({ from, blob });
        wake();
        return;
      }
      const target = insts.get(to);
      if (!target || target.dead) return;
      target.inst.deliver(blob, from);
      if (target.inst.async) wake();
    }

    function fail(id, blob) {
      const e = insts.get(id);
      if (!e || e.dead) return;
      e.dead = true;
      route(id, 0, blob);
    }

    const runnable = e => !e.dead && !e.inst.async && e.inst.runnable();

    function step(id, e) {
      try {
        if (!e.started) {
          e.started = true;
          e.inst.start();
        } else {
          e.inst.resume();
        }
      } catch (err) {
        fail(id, failBlob(err));
      }
    }

    // nextRunnable is the baton: the first runnable instance after cur in id order, wrapping around.
    function nextRunnable(cur) {
      let first = -1;
      for (const [id, e] of insts) {
        if (!runnable(e)) continue;
        if (id > cur) return id;
        if (first < 0) first = id;
      }
      return first;
    }

    const asyncAlive = () => {
      for (const e of insts.values()) if (!e.dead && e.inst.async) return true;
      return false;
    };

    // turn runs the in-thread instances for main's wait. It returns true when main may resume and false when it must
    // wait for a Web Worker. wait(0) gives the next runnable instance one turn. wait(1) runs them until
    // main's queue is non-empty; with everything blocked and nothing coming it raises error 81.
    // With request.timed (the runner's asynchronous wait) a blocking wait stops after about sliceMs and returns
    // 'slice'; request.cur keeps the baton, so the next call continues exactly there. The slice only decides when the
    // event loop gets control, never the order of the steps. Node's synchronous performer is never timed.
    function turn(block, stmt, request) {
      if (block === 0) {
        const id = nextRunnable(0);
        if (id >= 0) step(id, insts.get(id));
        return true;
      }
      let cur = request && request.cur ? request.cur : 0;
      const t0 = request && request.timed ? now() : 0;
      while (mainQueue.length === 0) {
        const id = nextRunnable(cur);
        if (id < 0) {
          if (asyncAlive()) return false;
          throw new R.WasBasRuntimeError(81, stmt === undefined ? -1 : stmt | 0);
        }
        step(id, insts.get(id));
        cur = id;
        if (request && request.timed && mainQueue.length === 0 && now() - t0 >= sliceMs) {
          request.cur = cur;
          return 'slice';
        }
      }
      if (request) request.cur = 0;
      return true;
    }

    const hub = {
      turn,
      wake,
      dispose() {
        disposed = true;
        waiter = null;
        mainQueue.length = 0;
        for (const e of insts.values()) {
          try {
            e.inst.kill();
          } catch (err) {
            // The instance is gone either way.
          }
        }
        insts.clear();
      },
    };

    installRows(host, {
      cores,
      spawn() {
        if (!makeInstance) return 0;
        let live = 0;
        for (const e of insts.values()) if (!e.dead) live++;
        if (live >= 64) return 0;
        const id = nextId;
        const ctx = { post: (to, blob) => route(id, to | 0, String(blob)), fail: blob => fail(id, blob), wake };
        let inst = null;
        try {
          inst = makeInstance(id, ctx);
        } catch (err) {
          inst = null;
        }
        if (!inst) return 0;
        nextId++;
        const e = { inst, started: false, dead: false };
        insts.set(id, e);
        if (inst.async) step(id, e);
        return id;
      },
      post(to, blob) {
        route(0, to | 0, blob);
      },
      recv() {
        if (mainQueue.length === 0) return host.writeStr('');
        const m = mainQueue.shift();
        mainFrom = m.from;
        return host.writeStr(m.blob);
      },
      from: () => mainFrom,
      kill(w) {
        const e = insts.get(w | 0);
        if (!e || e.dead) return;
        insts.delete(w | 0);
        e.inst.kill();
      },
      stat(running, total) {
        host.parStat = { running: running | 0, total: total | 0 };
        if (typeof host.onParStat === 'function') host.onParStat({ running: running | 0, total: total | 0 });
      },
    });

    // The synchronous scheduler (Node, tests, the in-thread fallback). A request that parAwait already served only
    // reports its error.
    host.performers.par = function (request) {
      if (request.done) {
        if (request.error) throw request.error;
        return;
      }
      turn(request.block | 0, request.stmt);
    };

    // parAwait is the runner's asynchronous wait: it serves main's pending par request and calls cb on a later tick
    // when main may resume. It returns a cancel function. An error (81) is kept for the performer.
    host.parAwait = function (request, tick, cb) {
      let cancelled = false;
      let cancelTick = null;
      const attempt = function () {
        if (cancelled || disposed) return;
        request.timed = true;
        let ready;
        try {
          ready = turn(request.block | 0, request.stmt, request);
        } catch (err) {
          request.error = err;
          ready = true;
        }
        if (ready === 'slice') {
          // Hand the event loop a turn (Stop, messages, drawing) and continue from the same baton.
          cancelTick = tick(function () {
            cancelTick = null;
            attempt();
          });
          return;
        }
        if (!ready) {
          waiter = function () {
            if (!cancelled) attempt();
          };
          return;
        }
        request.done = true;
        cancelTick = tick(function () {
          cancelTick = null;
          if (!cancelled) cb();
        });
      };
      attempt();
      return function () {
        cancelled = true;
        waiter = null;
        if (cancelTick) {
          const c = cancelTick;
          cancelTick = null;
          c();
        }
      };
    };
    host.parDispose = hub.dispose;
    host.parHub = hub;
    return hub;
  };

  // createWorkerHost builds the host of a worker instance: the core and data modules only, its own scratch state and
  // pending slot. Print goes to sink (the main console). Only sleep and end are stubbed explicitly (error 73); timer stays real on purpose (Randomize seeds from it). The other main-only imports are absent because this host loads only the core and data modules, so the missing-import loop below stubs them.
  // io is {recv() → {blob, from} | null, post(to, blob)}.
  function createWorkerHost(module, sink, io, sliceSuspends) {
    const saved = R.modules;
    const keep = {};
    if (saved.core) keep.core = saved.core;
    if (saved.data) keep.data = saved.data;
    let wh;
    R.modules = keep;
    try {
      wh = R.createHost({ sliceSuspends });
    } finally {
      R.modules = saved;
    }
    wh.performers.par = function () {};
    // The main-only imports of core are stubs too (spec 2.4). wb.timer stays real: Randomize without an argument
    // seeds the generator of a thread from it (rt_randomize_timer), and a thread has no other use for it.
    for (const name of ['sleep', 'end']) {
      wh.wb[name] = function () {
        throw new R.WasBasRuntimeError(73, -1);
      };
    }
    wh.wb.print_str = (ptr, len) => sink.print(wh.readStr(ptr, len));
    wh.wb.print_zone = () => sink.zone();
    let lastFrom = 0;
    installRows(wh, {
      cores,
      spawn: () => 0,
      post: (to, blob) => io.post(to | 0, blob),
      recv() {
        const m = io.recv();
        if (!m) return wh.writeStr('');
        lastFrom = m.from;
        return wh.writeStr(m.blob);
      },
      from: () => lastFrom,
      kill() {},
      stat() {},
    });
    for (const imp of WebAssembly.Module.imports(module)) {
      if (imp.kind !== 'function') continue;
      const table = wh.imports[imp.module] || (wh.imports[imp.module] = {});
      if (typeof table[imp.name] !== 'function') {
        table[imp.name] = function () {
          throw new R.WasBasRuntimeError(73, -1);
        };
      }
    }
    return wh;
  }

  // inThreadInstance runs a worker as a second instance of the module on this JS thread, stepped by the hub.
  function inThreadInstance(module, ctx, sink) {
    const queue = [];
    let started = false;
    let dead = false;
    let blocked = false;
    const wh = createWorkerHost(module, sink, { recv: () => queue.shift() || null, post: ctx.post }, () => true);
    const ex = new WebAssembly.Instance(module, wh.imports).exports;
    wh.bind(ex);
    const run = function (call) {
      let status;
      try {
        wh.refillFuel();
        status = call();
      } catch (err) {
        dead = true;
        ctx.fail(failBlob(err));
        return;
      }
      if (status !== 1) {
        dead = true;
        ctx.fail('X');
        return;
      }
      const p = wh.pending;
      blocked = !!p && p.kind === 'par' && p.block === 1;
    };
    return {
      async: false,
      start() {
        started = true;
        run(() => ex.wb_par_worker());
      },
      resume() {
        if (dead) return;
        wh.perform();
        run(() => ex.wb_par_resume());
      },
      deliver(blob, from) {
        if (!dead) queue.push({ blob, from });
      },
      kill() {
        dead = true;
        queue.length = 0;
      },
      runnable: () => !dead && (!started || !blocked || queue.length > 0),
      started: () => started,
    };
  }

  function workerScript(module, opts) {
    const ws = R.workerSources;
    let body;
    if (ws) {
      body = typeof ws === 'string' ? ws : Array.isArray(ws) ? ws.join('\n;\n') : Object.keys(ws).map(k => ws[k]).join('\n;\n');
    } else {
      const names = [FILE_BASE[0]];
      if (WebAssembly.Module.imports(module).some(imp => imp.module === 'wb_data')) names.push('data.js');
      names.push(FILE_BASE[1]);
      body = 'importScripts.apply(null, ' + JSON.stringify(names.map(n => opts.scriptBase + n)) + ');';
    }
    return body + '\n;WasBasRuntime.parWorkerBoot(self);\n';
  }

  // workerInstance runs a worker as a Web Worker. A Worker that fails before it says ready is replaced by an
  // in-thread instance; the messages it was given until then are handed over.
  function workerInstance(module, opts, ctx, sink, host) {
    const url = URL.createObjectURL(new Blob([workerScript(module, opts)], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const early = [];
    let ready = false;
    let dead = false;
    let impl = null;
    const revoke = function () {
      try {
        URL.revokeObjectURL(url);
      } catch (err) {
        // Nothing to free.
      }
    };
    const fallback = function () {
      if (impl || dead) return;
      try {
        worker.terminate();
      } catch (err) {
        // Gone already.
      }
      revoke();
      host.parMode = 'inline';
      try {
        impl = inThreadInstance(module, ctx, sink);
      } catch (err) {
        dead = true;
        ctx.fail('X');
        return;
      }
      for (const m of early) impl.deliver(m.blob, m.from);
      early.length = 0;
      ctx.wake();
    };
    worker.onmessage = function (ev) {
      const m = ev.data || {};
      if (m.type === 'ready') {
        ready = true;
        early.length = 0;
        revoke();
      } else if (m.type === 'initfail') {
        if (!ready) fallback();
      } else if (m.type === 'post') {
        ctx.post(m.to | 0, String(m.blob));
      } else if (m.type === 'fail') {
        dead = true;
        ctx.fail(String(m.blob));
      } else if (m.type === 'print') {
        sink.print(String(m.text));
      } else if (m.type === 'zone') {
        sink.zone();
      }
    };
    worker.onerror = function () {
      if (!ready) {
        fallback();
        return;
      }
      if (!dead) {
        dead = true;
        ctx.fail('X');
      }
    };
    worker.postMessage({ type: 'init', module });
    host.parMode = 'workers';
    return {
      get async() {
        return !impl;
      },
      start() {
        if (!impl) worker.postMessage({ type: 'start' });
      },
      resume() {
        if (impl) {
          if (impl.started()) impl.resume();
          else impl.start();
        }
      },
      deliver(blob, from) {
        if (impl) impl.deliver(blob, from);
        else if (!dead) {
          if (!ready) early.push({ blob, from });
          worker.postMessage({ type: 'msg', blob, from });
        }
      },
      kill() {
        dead = true;
        if (impl) impl.kill();
        else {
          try {
            worker.terminate();
          } catch (err) {
            // Gone already.
          }
          revoke();
        }
      },
      runnable: () => !!impl && impl.runnable(),
    };
  }

  // R.parWorkerBoot(scope) is the Web Worker side: it answers init (module), start and msg (blob, from) messages.
  R.parWorkerBoot = function (scope) {
    const queue = [];
    let wh = null;
    let ex = null;
    let dead = false;
    let wakeUp = null;
    const send = msg => scope.postMessage(msg);
    const sink = { print: text => send({ type: 'print', text }), zone: () => send({ type: 'zone' }) };
    const run = async function () {
      try {
        wh.refillFuel();
        let status = ex.wb_par_worker();
        while (status === 1) {
          const p = wh.pending;
          if (p && p.kind === 'par' && p.block === 1 && queue.length === 0) await new Promise(resolve => { wakeUp = resolve; });
          else await tickTurn();
          if (dead) return;
          wh.perform();
          wh.refillFuel();
          status = ex.wb_par_resume();
        }
        send({ type: 'fail', blob: 'X' });
      } catch (err) {
        send({ type: 'fail', blob: failBlob(err) });
      }
    };
    scope.onmessage = function (ev) {
      const m = ev.data || {};
      if (m.type === 'init') {
        try {
          wh = createWorkerHost(m.module, sink, { recv: () => queue.shift() || null, post: (to, blob) => send({ type: 'post', to, blob }) }, () => false);
          ex = new WebAssembly.Instance(m.module, wh.imports).exports;
          wh.bind(ex);
        } catch (err) {
          send({ type: 'initfail' });
          return;
        }
        send({ type: 'ready' });
      } else if (m.type === 'start') {
        if (wh) run();
      } else if (m.type === 'msg') {
        queue.push({ blob: String(m.blob), from: m.from | 0 });
        if (wakeUp) {
          const w = wakeUp;
          wakeUp = null;
          w();
        }
      }
    };
  };

  R.modules.par = function (host, opts) {
    host.wasmModule = opts.wasmModule || null;
    host.parStat = { running: 0, total: 0 };
    host.parMode = 'inline';
    host.onParStat = null;
    const sink = {
      print: text => { if (host.console) host.console.print(text); },
      zone: () => { if (host.console) host.console.zone(); },
    };
    R.parHub(host, {
      makeInstance(id, ctx) {
        const module = host.wasmModule;
        if (!module || !WebAssembly.Module.exports(module).some(x => x.name === 'wb_par_worker')) return null;
        if (typeof Worker === 'function' && (opts.scriptBase || R.workerSources)) {
          try {
            return workerInstance(module, opts, ctx, sink, host);
          } catch (err) {
            // No Worker here: an in-thread instance does the job.
          }
        }
        return inThreadInstance(module, ctx, sink);
      },
    });
  };
})(globalThis.WasBasRuntime);
