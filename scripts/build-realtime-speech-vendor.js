import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const outputDir = path.join(root, 'ui', 'js', 'realtime-speech', 'vendor');
const checkOnly = process.argv.includes('--check');

const artifacts = [
    {
        source: path.join(root, 'node_modules', 'onnxruntime-web', 'dist', 'ort.wasm.min.js'),
        target: 'ort.wasm.min.js',
        sha256: 'b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443'
    },
    {
        source: path.join(root, 'node_modules', 'onnxruntime-web', 'dist', 'ort-wasm-simd-threaded.mjs'),
        target: 'ort-wasm-simd-threaded.mjs',
        sha256: '30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3'
    },
    {
        source: path.join(root, 'node_modules', 'onnxruntime-web', 'dist', 'ort-wasm-simd-threaded.wasm'),
        target: 'ort-wasm-simd-threaded.wasm',
        sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d'
    }
];

const silero = {
    url: 'https://raw.githubusercontent.com/snakers4/silero-vad/v6.2.1/src/silero_vad/data/silero_vad.onnx',
    target: 'silero_vad_v6.2.1.onnx',
    sha256: '1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3'
};

function digest(buffer) {
    return createHash('sha256').update(buffer).digest('hex');
}

async function verifiedRead(file, expected) {
    const data = await readFile(file);
    const actual = digest(data);
    if (actual !== expected) {
        throw new Error(`Checksum mismatch for ${file}: ${actual} != ${expected}`);
    }
    return data;
}

await mkdir(outputDir, { recursive: true });

for (const artifact of artifacts) {
    await verifiedRead(artifact.source, artifact.sha256);
    const target = path.join(outputDir, artifact.target);
    if (checkOnly) {
        await verifiedRead(target, artifact.sha256);
    } else {
        await copyFile(artifact.source, target);
    }
}

const sileroTarget = path.join(outputDir, silero.target);
if (checkOnly) {
    await verifiedRead(sileroTarget, silero.sha256);
} else {
    let data;
    try {
        data = await verifiedRead(
            path.join(root, 'disposable', 'realtime-speech-vendor', silero.target),
            silero.sha256
        );
    } catch {
        const response = await fetch(silero.url);
        if (!response.ok) {
            throw new Error(`Unable to download Silero VAD: HTTP ${response.status}`);
        }
        data = Buffer.from(await response.arrayBuffer());
        if (digest(data) !== silero.sha256) {
            throw new Error('Downloaded Silero VAD checksum does not match the pinned release');
        }
    }
    await writeFile(sileroTarget, data);
}

console.log(`${checkOnly ? 'Verified' : 'Built'} realtime speech vendor assets in ${outputDir}`);
