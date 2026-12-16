// The ten original WAVs stay with their creator. Pass their directory explicitly.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const input = process.argv[2], check = process.argv.includes('--check');
if (!input || input.startsWith('--')) throw Error('Expected the folder containing pain_1.wav through pain_10.wav');
const out = new URL('../../../disposable/_vt_legacy_audio/pain/', import.meta.url);
if (!check) mkdirSync(out, { recursive: true });
const digest = data => createHash('sha256').update(data).digest('hex');
// Static trims preserve the dynamics within a take and leave breathing quieter than cries.
const trims = [-6, -6, 5.5, 4, -9.5, -5.5, 9.5, -11, -6, -3.5];
const files = trims.map((gain, i) => {
    const source = 'pain_' + (i + 1) + '.wav', path = join(input, source);
    const duration = Number(execFileSync('ffprobe', [
        '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', path,
    ]));
    if (!Number.isFinite(duration) || duration <= 0.05) throw Error('Invalid duration for ' + source);
    const bytes = execFileSync('ffmpeg', [
        '-v', 'error', '-nostdin', '-i', path, '-map', '0:a:0', '-map_metadata', '-1',
        '-af', 'highpass=f=65,volume=' + gain + 'dB,afade=t=in:d=0.005,afade=t=out:d=0.04:st=' + (duration - 0.04),
        '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', '-vbr', 'on', '-compression_level', '10',
        '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'ogg', 'pipe:1',
    ]);
    const file = (i + 1) + '.ogg';
    return { file, source, source_sha256: digest(readFileSync(path)), gain_db: gain, duration, sha256: digest(bytes), bytes };
});

function emit(path, bytes) {
    if (!check) writeFileSync(path, bytes);
    else if (!readFileSync(path).equals(bytes)) throw Error('Stale ' + path.pathname);
}
const clips = files.map(({ bytes, ...record }) => {
    emit(new URL(record.file, out), bytes);
    return record;
});
emit(new URL('manifest.json', out), Buffer.from(JSON.stringify(clips, null, 2) + '\n'));
console.log(check ? 'Verified' : 'Encoded', files.length, 'takes,', files.reduce((n, f) => n + f.bytes.length, 0), 'bytes');
