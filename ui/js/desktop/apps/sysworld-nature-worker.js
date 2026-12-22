// Worker side of sysworld-nature-build.js, bundled to js/vendor/system-world/nature-worker.js.
import { prepareIsland, scatterFromFields } from './sysworld-nature-build.js';

const JOBS = { island: prepareIsland, scatter: scatterFromFields };

function buffers(value, out = new Set()) {
  if (ArrayBuffer.isView(value)) out.add(value.buffer);
  else if (value instanceof ArrayBuffer) out.add(value);
  else if (value && typeof value === 'object') for (const item of Object.values(value)) buffers(item, out);
  return out;
}

self.onmessage = ({ data: { id, job, input } }) => {
  try {
    const result = JOBS[job](input);
    self.postMessage({ id, result }, [...buffers(result)]);
  } catch (error) {
    self.postMessage({ id, error: String(error?.stack || error) });
  }
};
