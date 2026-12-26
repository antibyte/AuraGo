// Dedicated worker. No URL, headers, credentials or model bytes are supplied by BASIC.
// It keeps nothing: the page stores the verified model. The page either asks for a download or hands over its
// saved copy (a Blob) to be checked again.
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { size, digest, blockSize, blocks } from './gguf-blocks.json';

const url = 'https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF/resolve/cd0c74c575b5c416f3011b5b4c298077f26ca8c2/LFM3-1.7B-Q4_K_M.gguf';

// Pinned offsets come from the full verified file (scripts/wasbas/gguf-blocks.mjs), never from
// storage. Native digests run in parallel in one worker. On HTTP the parent splits the work.
async function checkSaved(blob, lane = 0, lanes = 1) {
    if (blob.size !== size || blocks.length !== Math.ceil(size / blockSize) ||
        !Number.isInteger(lanes) || lanes < 1 || lanes > 4 ||
        !Number.isInteger(lane) || lane < 0 || lane >= lanes) throw new Error('checksum');
    let next = lane, checked = 0;
    const count = Math.ceil((blocks.length - lane) / lanes);
    async function checkBlocks() {
        while (next < blocks.length) {
            const index = next;
            next += lanes;
            const start = index * blockSize;
            const part = blob.slice(start, start + blockSize);
            const buffer = await part.arrayBuffer();
            const hash = self.crypto?.subtle ? new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
                : sha256(new Uint8Array(buffer));
            if (bytesToHex(hash) !== blocks[index]) throw new Error('checksum');
            self.postMessage({ percent: Math.floor(++checked * 100 / count) });
        }
    }
    const parallel = lanes === 1 && self.crypto?.subtle ?
        Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1;
    await Promise.all(Array.from({ length: parallel }, checkBlocks));
    if (checked !== count) throw new Error('checksum');
    return lanes === 1 ? { blob } : { verified: lane };
}

// Hash the complete download while streaming into the Blob store, without a second 1 GB ArrayBuffer.
async function verified(source) {
    let bytes = 0, percent = 0;
    const hash = sha256.create();
    const stream = source.pipeThrough(new TransformStream({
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
    return { blob };
}

async function download() {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (response.status !== 200 || !response.body) throw new Error('network');
    return verified(response.body);
}

self.onmessage = ({ data }) => {
    self.onmessage = null;
    const task = data === 'download' ? download() : data instanceof Blob ? checkSaved(data) :
        data?.blob instanceof Blob ? checkSaved(data.blob, data.lane, data.lanes) : Promise.reject(new Error('checksum'));
    task.then(result => self.postMessage(result), e =>
        self.postMessage({ error: e.message === 'checksum' ? 'checksum' : 'network' }));
};
