// Stage-1 gate of the WasBas speech engine (tools/wasbas-speech/README.md). It runs tts-worker.js as one worker and as
// the two-worker pipeline, for the plain and the relaxed module, on case "de" of reference.json, and leaves the
// numbers in window.gateResult. Speed is audio seconds per wall second (median of RUNS after one warm-up).
(async function () {
  const RUNS = 3;
  let failure = '';
  const get = async (p) => {
    const r = await fetch(p);
    if (!r.ok) throw new Error(p + ': HTTP ' + r.status);
    return r.arrayBuffer();
  };
  const hex = async (f32) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', f32.buffer))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const concat = (parts) => {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  };
  const next = (w, test) => new Promise((resolve) => {
    const f = (m) => {
      if (test(m)) {
        w.listeners.delete(f);
        resolve(m);
      }
    };
    w.listeners.add(f);
  });
  const must = (m, want) => {
    if (m.type !== want) throw new Error(want + ' failed: ' + (m.reason || m.text || m.type));
    return m;
  };
  let ref, tok, cfg, voice;

  async function boot(wasm, part) {
    const w = new Worker('/tts-worker.js');
    w.listeners = new Set();
    w.onmessage = (ev) => {
      for (const f of [...w.listeners]) f(ev.data);
    };
    w.onerror = (e) => {
      failure = failure || 'worker error: ' + e.message;
    };
    const ready = next(w, (m) => m.type === 'ready' || m.type === 'failed');
    w.postMessage({ type: 'init', wasm: wasm.slice(0), part });
    must(await ready, 'ready');
    if (part === 0) w.postMessage({ type: 'voice', index: 0, bytes: voice.slice(0) });
    const loaded = next(w, (m) => m.type === 'loaded' || m.type === 'failed');
    const weights = await get('/model/model.q8.gguf');
    w.postMessage({ type: 'model', weights, tokenizer: tok.slice(0), config: cfg.slice(0) }, [weights]);
    must(await loaded, 'loaded');
    return w;
  }

  function line(sender, receiver, id) {
    return new Promise((resolve, reject) => {
      const parts = [];
      const t0 = performance.now();
      const cleanup = () => {
        receiver.listeners.delete(onB);
        sender.listeners.delete(onA);
      };
      const onB = (m) => {
        if (m.id !== id) return;
        if (m.type === 'pcm') parts.push(m.pcm);
        else if (m.type === 'done') {
          cleanup();
          resolve({ wall: (performance.now() - t0) / 1000, pcm: concat(parts) });
        } else if (m.type === 'error') {
          cleanup();
          reject(new Error('line ' + id + ': ' + m.text));
        }
      };
      const onA = (m) => {
        if (m.id === id && m.type === 'error') {
          cleanup();
          reject(new Error('line ' + id + ': ' + m.text));
        }
      };
      receiver.listeners.add(onB);
      if (sender !== receiver) sender.listeners.add(onA);
      sender.postMessage({ type: 'speak', id, voice: 0, lang: ref.lang, text: ref.text, kind: 'stream' });
    });
  }

  async function mem(w) {
    const r = next(w, (m) => m.type === 'stats');
    w.postMessage({ type: 'stats' });
    return (await r).mem;
  }

  async function measure(wasm, pipeline) {
    const a = await boot(wasm, 0);
    let b = a;
    if (pipeline) {
      b = await boot(wasm, 1);
      const ch = new MessageChannel();
      a.postMessage({ type: 'port', port: ch.port1 }, [ch.port1]);
      b.postMessage({ type: 'port', port: ch.port2 }, [ch.port2]);
    }
    const runs = [];
    for (let id = 1; id <= RUNS + 1; id++) runs.push(await line(a, b, id)); // id 1 is the warm-up
    const shas = new Set(await Promise.all(runs.map((r) => hex(r.pcm))));
    if (shas.size !== 1) throw new Error('runs of one configuration differ');
    const speeds = runs.slice(1).map((r) => r.pcm.length / 24000 / r.wall).sort((x, y) => x - y);
    const out = { speed: speeds[Math.floor(RUNS / 2)], seconds: runs[0].pcm.length / 24000, sha: [...shas][0], memA: await mem(a), memB: pipeline ? await mem(b) : 0 };
    a.terminate();
    if (pipeline) b.terminate();
    return out;
  }

  try {
    const reference = JSON.parse(new TextDecoder().decode(await get('/reference.json')));
    ref = reference.cases.find((c) => c.name === 'de');
    tok = await get('/model/tokenizer.json');
    cfg = await get('/model/config.json');
    voice = await get('/' + ref.voice);
    const result = { date: new Date().toISOString(), userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency, text: ref.text, referenceSha: ref.pcm_sha256 };
    for (const variant of ['plain', 'relaxed']) {
      const wasm = await get(variant === 'plain' ? '/wasbas-speech.wasm' : '/wasbas-speech-relaxed.wasm');
      result[variant] = { one: await measure(wasm, false), pipe: await measure(wasm, true) };
    }
    if (failure) throw new Error(failure);
    window.gateResult = result;
  } catch (err) {
    window.gateResult = { error: String((err && err.stack) || err) };
  }
  window.gateDone = true;
})();
