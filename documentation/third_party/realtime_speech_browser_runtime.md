# Realtime Speech browser runtime attributions

AuraGo vendors the following pinned browser-side artifacts for local voice activity detection. They are shipped in the verified external Web UI resource set and do not load code or models from a CDN at runtime.

## Silero VAD

- Project: [Silero VAD](https://github.com/snakers4/silero-vad)
- Version: `v6.2.1`
- Artifact: `ui/js/realtime-speech/vendor/silero_vad_v6.2.1.onnx`
- SHA-256: `1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3`
- License: MIT, Copyright (c) 2020-present Silero Team
- Bundled license: `ui/js/realtime-speech/vendor/LICENSE-SILERO.txt`

## ONNX Runtime Web

- Project: [Microsoft ONNX Runtime](https://github.com/microsoft/onnxruntime)
- npm package: `onnxruntime-web`
- Version: `1.31.1`
- License: MIT, Copyright (c) Microsoft Corporation
- Bundled license: `ui/js/realtime-speech/vendor/LICENSE-ONNXRUNTIME.txt`

| Artifact | SHA-256 |
|---|---|
| `ort.wasm.min.js` | `b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443` |
| `ort-wasm-simd-threaded.mjs` | `30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3` |
| `ort-wasm-simd-threaded.wasm` | `4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d` |

Run `npm run build:realtime-speech-vendor -- --check` to verify every vendored checksum without modifying the files.
