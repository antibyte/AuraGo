// Runs the island build jobs in one worker; falls back to the main thread when the worker cannot be used.
import { prepareIsland, scatterFromFields } from './sysworld-nature-build.js';

const INLINE = { island: prepareIsland, scatter: scatterFromFields };

export function createJobs(url) {
  const pending = new Map();
  let worker = null, next = 0, inline = 0, disposed = false;
  const fail = () => {
    worker?.terminate();
    worker = null;
    for (const [id, job] of pending) { pending.delete(id); job.run(); }
  };
  if (url && typeof Worker === 'function') {
    try {
      worker = new Worker(url);
      worker.onmessage = ({ data }) => {
        const job = pending.get(data.id);
        if (!job) return;
        pending.delete(data.id);
        if (data.error) job.run(); else job.resolve(data.result);
      };
      worker.onerror = event => { event.preventDefault?.(); fail(); };
    } catch (_) { worker = null; }
  }
  return {
    run(job, input) {
      return new Promise((resolve, reject) => {
        const here = () => { inline++; try { resolve(INLINE[job](input)); } catch (error) { reject(error); } };
        if (!worker) { here(); return; }
        const id = ++next;
        pending.set(id, { resolve, reject, run: here });
        worker.postMessage({ id, job, input });
      });
    },
    stats: () => ({ worker: !!worker, inline }),
    dispose() {
      if (disposed) return;
      disposed = true;
      worker?.terminate();
      worker = null;
      for (const job of pending.values()) job.reject(Error('Disposed'));
      pending.clear();
    },
  };
}
