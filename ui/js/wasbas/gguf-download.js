// Dedicated worker. No URL, headers, credentials or model bytes are supplied by BASIC.
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

const url = 'https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF/resolve/cd0c74c575b5c416f3011b5b4c298077f26ca8c2/LFM3-1.7B-Q4_K_M.gguf';
const size = 1099627808;
const digest = '3793e1e6e2266919d6e015287221b41100175a98eddaba92e111aed3b05c93c4';

// Stream both network and cache reads into the browser's Blob store. Never allocate a second 1 GB ArrayBuffer.
async function verified(response) {
    if (response.status !== 200 || !response.body) throw new Error('network');
    let bytes = 0, percent = 0;
    const hash = sha256.create();
    const stream = response.body.pipeThrough(new TransformStream({
        transform(chunk, controller) {
            bytes += chunk.byteLength;
            if (bytes > size) throw new Error('checksum');
            hash.update(chunk);
            controller.enqueue(chunk);
            const next = Math.floor(bytes * 100 / size);
            if (next > percent) self.postMessage({ percent: percent = next });
        }
    }));
    const blob = await new Response(stream).blob();
    if (bytes !== size || bytesToHex(hash.digest()) !== digest) throw new Error('checksum');
    return blob;
}

async function download() {
    let cache;
    try {
        cache = await caches.open('wasbas-gguf-v1');
        const hit = await cache.match(url);
        if (hit) {
            try { return await verified(hit); }
            catch { await cache.delete(url); }
        }
    } catch { cache = null; }
    const blob = await verified(await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }));
    try { await cache?.put(url, new Response(blob)); } catch { /* Quota is optional. */ }
    return blob;
}

self.onmessage = () => {
    self.onmessage = null;
    download().then(blob => self.postMessage({ blob }), e =>
        self.postMessage({ error: e.message === 'checksum' ? 'checksum' : 'network' }));
};
