#!/usr/bin/env node
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const recipePath = join(here, "sources.json");
const recipe = JSON.parse(readFileSync(recipePath, "utf8"));
const sourceRoot = here;
const outputRoot = join(repo, "disposable/_vt_legacy_audio/foley");
const tempRoot = join(repo, "disposable/_vtfoley/prep");
const expectedIds = ["shot1", "shot2", "shot3", "hit", "stone1", "stone2", "sand1", "sand2", "wood1", "wood2", "snow1", "snow2", "metal", "crack", "click", "splash", "wind", "sea", "rain"];

function run(exe, args, options = {}) {
  const result = spawnSync(exe, args, {
    cwd: repo,
    encoding: options.encoding ?? "utf8",
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").toString().trim();
    throw new Error(`${exe} exited with ${result.status}${detail ? `: ${detail}` : ""}`);
  }
  return result.stdout;
}

function assertInside(base, target, label) {
  const rel = relative(base, target);
  if (!rel || rel === "." || rel.startsWith(`..${sep}`) || rel === ".." || isAbsolute(rel)) {
    throw new Error(`${label} escapes its allowed directory: ${target}`);
  }
}

function sha256(file) {
  const hash = createHash("sha256");
  return new Promise((resolveHash, reject) => {
    const stream = createReadStream(file);
    stream.on("error", reject);
    stream.on("data", chunk => hash.update(chunk));
    stream.on("end", () => resolveHash(hash.digest("hex")));
  });
}

function ffprobe(file) {
  const output = run("ffprobe", [
    "-v", "error", "-show_entries", "stream=codec_name,channels,sample_rate:format=duration,size",
    "-of", "json", file,
  ]);
  const parsed = JSON.parse(output);
  const stream = parsed.streams?.[0];
  if (!stream) throw new Error(`No audio stream in ${file}`);
  return {
    codec: stream.codec_name,
    channels: Number(stream.channels),
    sampleRate: Number(stream.sample_rate),
    duration: Number(parsed.format.duration),
    bytes: Number(parsed.format.size),
  };
}

function expectedDuration(item) {
  const selectedLength = item.start !== undefined && item.end !== undefined ? item.end - item.start : null;
  return item.loop ? selectedLength - item.crossfade : selectedLength;
}

function filterGraph(item) {
  if (item.loop) {
    const trim = item.start !== undefined ? `atrim=start=${item.start}:end=${item.end},` : "";
    return `[0:a]${trim}asetpts=PTS-STARTPTS,asplit=2[a][b];[a]atrim=start=${item.crossfade},asetpts=PTS-STARTPTS[tail];[b]atrim=end=${item.crossfade},asetpts=PTS-STARTPTS[head];[tail][head]acrossfade=d=${item.crossfade}:c1=qsin:c2=qsin[out]`;
  }
  if (item.start !== undefined && item.end !== undefined) {
    return `[0:a]atrim=start=${item.start}:end=${item.end},asetpts=PTS-STARTPTS[out]`;
  }
  return "[0:a]anull[out]";
}

async function validateSources() {
  const sourceIds = new Set(recipe.sources.map(source => source.id));
  if (recipe.license !== "CC0-1.0" || recipe.sounds.length !== expectedIds.length) {
    throw new Error("Recipe must contain the complete CC0 sound set");
  }
  for (let i = 0; i < expectedIds.length; i++) {
    if (recipe.sounds[i].id !== expectedIds[i]) throw new Error(`Unexpected sound at recipe index ${i}`);
  }
  for (const item of recipe.sounds) {
    if (!sourceIds.has(item.source)) throw new Error(`${item.id} references an unknown source`);
    const input = resolve(sourceRoot, item.input);
    assertInside(sourceRoot, input, `${item.id} input`);
    if (!existsSync(input)) throw new Error(`Missing source input ${item.input}`);
    const actual = await sha256(input);
    if (actual !== item.inputSha256) throw new Error(`Source SHA-256 mismatch for ${item.input}: ${actual}`);
  }
}

function decodeFloatPcm(item, source, tempFile) {
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", source,
    "-filter_complex", filterGraph(item), "-map", "[out]", "-vn", "-ac", "1", "-ar", String(recipe.encoding.sampleRate),
    "-c:a", "pcm_f32le", "-f", "f32le", tempFile];
  run("ffmpeg", args);
}

function pcmPeak(file) {
  const buffer = readFileSync(file);
  if (buffer.length === 0 || buffer.length % 4 !== 0) throw new Error(`Invalid float PCM in ${file}`);
  let peak = 0;
  for (let offset = 0; offset < buffer.length; offset += 4) {
    const value = Math.abs(buffer.readFloatLE(offset));
    if (Number.isFinite(value) && value > peak) peak = value;
  }
  if (peak <= 0) throw new Error(`Silent source after trim: ${file}`);
  return peak;
}

function encodeOgg(item, pcmFile, outputFile, peak) {
  const target = 10 ** (item.targetPeakDbfs / 20);
  const gainDb = 20 * Math.log10(target / peak);
  run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-f", "f32le", "-ar", String(recipe.encoding.sampleRate), "-ac", "1", "-i", pcmFile,
    "-map", "0:a:0", "-af", `volume=${gainDb.toFixed(8)}dB`,
    "-ar", String(recipe.encoding.sampleRate), "-ac", "1",
    "-c:a", "libvorbis", "-q:a", String(recipe.encoding.quality),
    "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
    "-f", "ogg", outputFile,
  ]);
}

function sourceRecord(id) {
  return recipe.sources.find(source => source.id === id);
}

async function writePack() {
  const allowedTargets = new Set([...expectedIds.map(id => `${id}.ogg`), "manifest.json"]);
  if (existsSync(outputRoot)) {
    const unknown = readdirSync(outputRoot).filter(name => !allowedTargets.has(name));
    if (unknown.length) throw new Error(`Refusing to replace unrelated output files: ${unknown.join(", ")}`);
  }
  const version = run("ffmpeg", ["-version"]).split(/\r?\n/, 1)[0];
  if (!version.includes(recipe.encoding.ffmpeg)) throw new Error(`Expected FFmpeg ${recipe.encoding.ffmpeg}; found ${version}`);
  const buildDir = join(tempRoot, "render");
  const stageDir = join(tempRoot, "output");
  rmSync(buildDir, { recursive: true, force: true });
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(buildDir, { recursive: true });
  mkdirSync(stageDir, { recursive: true });
  mkdirSync(outputRoot, { recursive: true });
  const files = [];
  try {
    for (const item of recipe.sounds) {
      const input = resolve(sourceRoot, item.input);
      const pcmFile = join(buildDir, `${item.id}.f32`);
      const outputFile = join(stageDir, `${item.id}.ogg`);
      decodeFloatPcm(item, input, pcmFile);
      const peak = pcmPeak(pcmFile);
      encodeOgg(item, pcmFile, outputFile, peak);
      const media = ffprobe(outputFile);
      if (media.codec !== "vorbis" || media.channels !== 1 || media.sampleRate !== recipe.encoding.sampleRate) {
        throw new Error(`Unexpected output format for ${item.id}: ${JSON.stringify(media)}`);
      }
      const duration = expectedDuration(item) ?? media.duration;
      if (Math.abs(media.duration - duration) > 0.035) {
        throw new Error(`Unexpected duration for ${item.id}: expected ${duration.toFixed(3)}s, got ${media.duration.toFixed(3)}s`);
      }
      const source = sourceRecord(item.source);
      files.push({
        id: item.id,
        file: `${item.id}.ogg`,
        bytes: media.bytes,
        sha256: await sha256(outputFile),
        durationSeconds: Number(media.duration.toFixed(6)),
        sampleRate: media.sampleRate,
        channels: media.channels,
        codec: media.codec,
        loop: Boolean(item.loop),
        license: source.license,
        source: {
          id: source.id,
          title: source.title,
          page: source.page,
          authors: source.authors,
          sourceInput: item.input,
          sourceInputSha256: item.inputSha256,
          sourceDownloadSha256: source.sha256,
        },
        processing: {
          targetPeakDbfs: item.targetPeakDbfs,
          startSeconds: item.start ?? null,
          endSeconds: item.end ?? null,
          crossfadeSeconds: item.crossfade ?? 0,
          vorbisQuality: recipe.encoding.quality,
          ffmpeg: recipe.encoding.ffmpeg,
        },
      });
      rmSync(pcmFile, { force: true });
      console.log(`${item.id}.ogg ${media.duration.toFixed(3)}s ${media.bytes} bytes`);
    }
  } finally {
    rmSync(buildDir, { recursive: true, force: true });
  }
  const manifest = {
    version: 1,
    license: recipe.license,
    licenseUrl: recipe.licenseUrl,
    format: recipe.encoding,
    files,
    totalBytes: files.reduce((total, file) => total + file.bytes, 0),
  };
  writeFileSync(join(stageDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  for (const id of expectedIds) copyFileSync(join(stageDir, `${id}.ogg`), join(outputRoot, `${id}.ogg`));
  copyFileSync(join(stageDir, "manifest.json"), join(outputRoot, "manifest.json"));
  rmSync(stageDir, { recursive: true, force: true });
}

async function checkPack() {
  const manifestPath = join(outputRoot, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error("Missing generated manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const oggs = readdirSync(outputRoot).filter(name => name.toLowerCase().endsWith(".ogg")).sort();
  const expectedFiles = [...expectedIds].map(id => `${id}.ogg`).sort();
  if (JSON.stringify(oggs) !== JSON.stringify(expectedFiles)) throw new Error("UI directory must contain exactly the 19 expected Ogg files");
  if (manifest.files.length !== expectedIds.length) throw new Error("Manifest file count does not match the requested sound set");
  for (const item of recipe.sounds) {
    const file = join(outputRoot, `${item.id}.ogg`);
    const record = manifest.files.find(entry => entry.id === item.id);
    if (!record || record.file !== `${item.id}.ogg`) throw new Error(`Missing manifest row for ${item.id}`);
    const actualHash = await sha256(file);
    if (actualHash !== record.sha256) throw new Error(`Output SHA-256 mismatch for ${item.id}`);
    const media = ffprobe(file);
    const duration = expectedDuration(item) ?? media.duration;
    if (media.codec !== "vorbis" || media.channels !== 1 || media.sampleRate !== recipe.encoding.sampleRate) {
      throw new Error(`Bad output format for ${item.id}: ${JSON.stringify(media)}`);
    }
    if (Math.abs(media.duration - duration) > 0.035) throw new Error(`Bad duration for ${item.id}: ${media.duration.toFixed(3)}s`);
    console.log(`OK ${item.id}.ogg ${media.duration.toFixed(3)}s ${media.bytes} bytes sha256=${actualHash}`);
  }
}

async function main() {
  const mode = process.argv[2];
  if (mode !== "--write" && mode !== "--check") throw new Error("Usage: node prepare.mjs --write|--check");
  await validateSources();
  if (mode === "--write") await writePack();
  else await checkPack();
}

main().catch(error => {
  console.error(error.message || error);
  process.exitCode = 1;
});
