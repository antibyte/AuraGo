// Dedicated worker. No URL, headers, credentials or model bytes are supplied by BASIC.
// It keeps nothing: the page stores the verified model. The page either asks for a download or hands over its
// saved copy (a Blob) to be checked again.
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

const url = 'https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF/resolve/cd0c74c575b5c416f3011b5b4c298077f26ca8c2/LFM3-1.7B-Q4_K_M.gguf';
const size = 1099627808;
const digest = '3793e1e6e2266919d6e015287221b41100175a98eddaba92e111aed3b05c93c4';

// Hash a stream with bounded memory. Downloaded chunks go into the browser's Blob store (never a second 1 GB
// ArrayBuffer); a saved copy is only read, so it is not duplicated.
async function verified(source, saved) {
    let bytes = 0, percent = 0;
    const hash = sha256.create();
    const stream = source.pipeThrough(new TransformStream({
        transform(chunk, controller) {
            bytes += chunk.byteLength;
            if (bytes > size) throw new Error('checksum');
            hash.update(chunk);
            if (!saved) controller.enqueue(chunk);
            const next = Math.floor(bytes * 100 / size);
            if (next > percent) self.postMessage({ percent: percent = next });
        }
    }));
    const blob = await new Response(stream).blob();
    if (bytes !== size || bytesToHex(hash.digest()) !== digest) throw new Error('checksum');
    return saved || blob;
}

async function download() {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (response.status !== 200 || !response.body) throw new Error('network');
    return verified(response.body);
}

self.onmessage = ({ data }) => {
    self.onmessage = null;
    (data instanceof Blob ? verified(data.stream(), data) : download()).then(blob => self.postMessage({ blob }), e =>
        self.postMessage({ error: e.message === 'checksum' ? 'checksum' : 'network' }));
};
