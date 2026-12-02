#!/usr/bin/env node
// Vendors the unkernel page (https://github.com/pithings/unkernel) into ui/unkernel/.
// Design: plans/2026-12-01-unkernel-design.md §4.1; plan: plans/2026-12-01-unkernel-stage1-hosting.md.
//
//   node scripts/unkernel/vendor.mjs [--work <dir>] [--keep]
//       Build (Node 24, git, network): clone the pinned tag, apply patches/*.patch, build the page with Vite base
//       /unkernel/ against a local stand-in for GitHub's release API, download the pinned release files, replace
//       ui/unkernel/ and record every file's SHA-256 in pin.json.
//   node scripts/unkernel/vendor.mjs --check
//       Verify (Node 22+, git, no network): ui/unkernel/ matches pin.json, assetpack ships every file unchanged, and
//       every patch still applies to the pinned source in the shipped source archive.
//
// The upstream checkout is data. Nothing from it runs except its pinned build (pnpm install --frozen-lockfile and
// pnpm -C web build through corepack) and, only when the build writes no index.html, its built server once.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const PIN_FILE = path.join(HERE, "pin.json");
const PATCH_DIR = path.join(HERE, "patches");
const OUT = path.join(ROOT, "ui", "unkernel");
const ASSET_SPEC = path.join(ROOT, "assets", "web-assets.json");
const API_REPO = "pithings/unkernel";
const MIRROR = "/unkernel/release";
const WISP = "/api/unkernel/wisp";
// Page files AuraGo does not ship: reset.html clears every service worker, cache and storage of the origin (AuraGo's
// too), profile.html and smp-probe.html are upstream's measuring pages, og.png is the social preview image, llms.txt
// is upstream's agent index (it points at upstream's docs, not at AuraGo). ROOT_PATH_PATTERN still matches llms.txt.
const SKIP_ROOT_FILES = new Set(["reset.html", "profile.html", "smp-probe.html", "og.png", "llms.txt"]);
// Nitro's precompressed copies (compressPublicAssets) and source maps.
const SKIP_EXTENSIONS = new Set([".br", ".gz", ".zst", ".map"]);
// What cmd/assetpack rewrites from CR LF to LF.
const TEXT_EXTENSIONS = new Set([".html", ".css", ".js", ".mjs", ".json", ".txt", ".md", ".svg", ".webmanifest"]);
// Root-absolute paths of the upstream page; patches/0001-base-path.patch moves every one under /unkernel/.
const ROOT_PATH_PATTERN = /["'`]\/(vm-sw\.js|vm-ws\.js|vm\/|licenses\.md|manifest\.webmanifest|apple-touch-icon\.png|icon-[a-z0-9-]+\.png|llms\.txt|reset\.html)/g;
// Exact snippets of inert matches (spike finding F4), each with its reason in a comment. Empty: none is allowed.
const ROOT_PATH_ALLOWED = [];
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};
const log = (msg) => console.log(`[unkernel] ${msg}`);
class VendorError extends Error {}
const fail = (msg) => {
	throw new VendorError(msg);
};
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fileSha256 = (file) =>
	new Promise((resolve, reject) => {
		const h = createHash("sha256");
		createReadStream(file).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
	});
const short = (pin) => pin.commit.slice(0, 12);
const sourceArchiveName = (pin) => `unkernel-${short(pin)}-source.tar.gz`;
const local = (dir, rel) => path.join(dir, ...rel.split("/"));

function run(cmd, argv, opts = {}) {
	const r = spawnSync(cmd, argv, {
		cwd: opts.cwd ?? ROOT,
		env: opts.env ?? process.env,
		encoding: "utf8",
		stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit",
		maxBuffer: 64 << 20,
	});
	if (r.error) fail(`${cmd} ${argv.join(" ")}: ${r.error.message}`);
	if (r.status !== 0 && !opts.allowFail) fail(`${cmd} ${argv.join(" ")} exited with ${r.status}${opts.capture ? `\n${r.stderr}` : ""}`);
	return r;
}
const GIT_CONFIG = ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", "-c", "advice.detachedHead=false"];
const git = (argv, opts) => run("git", [...GIT_CONFIG, ...argv], opts);

// Async on purpose: a synchronous child would block the stand-in server this process answers the build from.
function runAsync(cmd, argv, opts) {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, argv, { cwd: opts.cwd, env: opts.env, stdio: "inherit" });
		child.on("error", (e) => reject(new VendorError(`${cmd}: ${e.message}`)));
		child.on("exit", (code, signal) =>
			code === 0 ? resolve() : reject(new VendorError(`${argv.slice(1).join(" ")} exited with ${code ?? signal}`)),
		);
	});
}

// corepack's script next to this Node (corepack.cmd cannot be spawned without a shell on Windows).
function corepackScript() {
	const dir = path.dirname(process.execPath);
	for (const candidate of [
		path.join(dir, "node_modules", "corepack", "dist", "corepack.js"),
		path.join(dir, "..", "lib", "node_modules", "corepack", "dist", "corepack.js"),
	]) {
		if (existsSync(candidate)) return candidate;
	}
	fail(`corepack not found next to ${process.execPath}: use Node 24 (it bundles corepack) or the container fallback`);
}

// Runs the pinned pnpm. corepack 0.34 (bundled with Node 24.11) looks for bin/pnpm.cjs in the pnpm it downloaded, but
// pnpm 12 ships bin/pnpm.mjs, so "corepack pnpm@12.x" dies with MODULE_NOT_FOUND after the download. So: let corepack
// download the pinned pnpm (its exit code is ignored), then start the pnpm script from corepack's cache directly with
// this Node; if no script is found there, fall back to going through corepack.
async function runPnpm(pin, pnpmArgs, opts) {
	const corepack = corepackScript();
	run(process.execPath, [corepack, `pnpm@${pin.pnpm}`, "--version"], { cwd: opts.cwd, env: opts.env, capture: true, allowFail: true });
	const home =
		process.env.COREPACK_HOME ??
		path.join(
			process.env.XDG_CACHE_HOME ?? process.env.LOCALAPPDATA ?? path.join(os.homedir(), process.platform === "win32" ? "AppData/Local" : ".cache"),
			"node",
			"corepack",
		);
	const found = [
		path.join(home, "v1", "pnpm", pin.pnpm, "bin", "pnpm.mjs"),
		path.join(home, "v1", "pnpm", pin.pnpm, "bin", "pnpm.cjs"),
		path.join(home, "pnpm", pin.pnpm, "bin", "pnpm.mjs"),
		path.join(home, "pnpm", pin.pnpm, "bin", "pnpm.cjs"),
	].find((candidate) => existsSync(candidate));
	if (found) {
		log(`pnpm ${pin.pnpm}: ${found}`);
		await runAsync(process.execPath, [found, ...pnpmArgs], opts);
	} else {
		log(`pnpm ${pin.pnpm}: not found in ${home}, through corepack`);
		await runAsync(process.execPath, [corepack, `pnpm@${pin.pnpm}`, ...pnpmArgs], opts);
	}
}

const buildPinKeys = ["upstream", "tag", "commit", "abi", "base", "linux", "pnpm", "patches", "release", "sources"];

async function buildInputDigest(pin) {
	const readText = async (file) => (await readFile(file, "utf8")).replace(/\r\n/g, "\n");
	const patches = await Promise.all(pin.patches.map(async (name) => [name, sha256(await readText(path.join(PATCH_DIR, name)))]));
	const inputs = Object.fromEntries(buildPinKeys.map((key) => [key, pin[key]]));
	return sha256(JSON.stringify([inputs, sha256(await readText(fileURLToPath(import.meta.url))), patches]));
}

async function readPin() {
	const pin = JSON.parse(await readFile(PIN_FILE, "utf8"));
	for (const key of buildPinKeys) {
		if (pin[key] === undefined) fail(`pin.json lacks ${key}`);
	}
	pin.files ??= {};
	return pin;
}

async function writePin(pin) {
	pin.files = Object.fromEntries(Object.entries(pin.files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
	await writeFile(PIN_FILE, `${JSON.stringify(pin, null, 2)}\n`);
}

async function listFiles(dir, prefix = "") {
	const out = [];
	for (const entry of await readdir(prefix ? local(dir, prefix) : dir, { withFileTypes: true })) {
		const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) out.push(...(await listFiles(dir, rel)));
		else if (entry.isFile()) out.push(rel);
		else fail(`${local(dir, rel)} is not a regular file`);
	}
	return out.sort();
}

// The rules of cmd/assetpack and webassets.ValidPath: a file assetpack would drop never reaches the browser.
async function packProblems(files) {
	const spec = JSON.parse(await readFile(ASSET_SPEC, "utf8"));
	const root = spec.roots.find((r) => r.source === "ui/unkernel");
	if (!root) return ["assets/web-assets.json has no root with source ui/unkernel: the page would not reach the web asset set"];
	const problems = [];
	for (const rel of files) {
		const name = rel.split("/").pop();
		const ext = path.extname(name).toLowerCase();
		const license = name.toUpperCase().startsWith("LICENSE") || name.startsWith("THIRD_PARTY");
		if (!license && !root.extensions.includes(ext)) {
			problems.push(`${rel}: assetpack drops "${ext}" files; add the extension to the ui/unkernel root in assets/web-assets.json and to contentTypes in internal/unkernel/handler.go, or skip the file in vendor.mjs`);
		}
		if (rel.includes(".test.") || rel.includes(".spec.") || rel.endsWith(".map")) problems.push(`${rel}: assetpack drops test files and source maps`);
		if (/[\\:]/.test(rel) || rel.split("/").some((part) => part.startsWith(".") || part !== part.replace(/[. ]+$/, "") || RESERVED_NAME.test(part.split(".")[0]))) {
			problems.push(`${rel}: not a valid asset path (webassets.ValidPath)`);
		}
	}
	return problems;
}

async function crlfProblems(dir, files) {
	const problems = [];
	for (const rel of files) {
		if (!TEXT_EXTENSIONS.has(path.extname(rel).toLowerCase())) continue;
		if ((await readFile(local(dir, rel))).includes("\r\n")) problems.push(`${rel}: CR LF line ends, which assetpack rewrites to LF; the shipped bytes would not match pin.json`);
	}
	return problems;
}

// A minimal tar reader: regular files of a git archive (ustar names, pax "path" records).
function* tarEntries(buf) {
	let off = 0;
	let longName = null;
	while (off + 512 <= buf.length) {
		const header = buf.subarray(off, off + 512);
		if (header.every((b) => b === 0)) break;
		const field = (start, end) => header.subarray(start, end).toString("utf8").replace(/\0.*$/s, "");
		const size = parseInt(field(124, 136).trim() || "0", 8);
		const type = String.fromCharCode(header[156] || 48);
		const prefix = field(345, 500);
		const name = longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
		const body = buf.subarray(off + 512, off + 512 + size);
		off += 512 + Math.ceil(size / 512) * 512;
		if (type === "x") {
			const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"));
			longName = m ? m[1] : null;
			continue;
		}
		longName = null;
		if (type === "0") yield { name, body };
	}
}

// Every patch, in order, against the files it changes, taken from the shipped source archive of the pinned commit.
async function patchProblems(pin) {
	const archive = path.join(OUT, sourceArchiveName(pin));
	if (!existsSync(archive)) return [`ui/unkernel/${sourceArchiveName(pin)} is missing: the patches cannot be checked`];
	const wanted = new Set();
	for (const name of pin.patches) {
		const text = await readFile(path.join(PATCH_DIR, name), "utf8");
		// A file a patch adds is not in the source archive: only the files a patch changes are wanted.
		for (const block of text.split(/^(?=diff --git )/m)) {
			const m = /^diff --git a\/(\S+) b\//.exec(block);
			if (m && !/^new file mode /m.test(block.split(/^@@ /m, 1)[0])) wanted.add(m[1]);
		}
	}
	const top = `unkernel-${short(pin)}/`;
	const tmp = await mkdtemp(path.join(os.tmpdir(), "uk-check-"));
	try {
		let found = 0;
		for (const { name, body } of tarEntries(gunzipSync(await readFile(archive)))) {
			if (!name.startsWith(top) || !wanted.has(name.slice(top.length))) continue;
			const file = local(tmp, name.slice(top.length));
			await mkdir(path.dirname(file), { recursive: true });
			await writeFile(file, body);
			found++;
		}
		const problems = [];
		if (found !== wanted.size) problems.push(`the source archive lacks ${wanted.size - found} of the files the patches change`);
		git(["init", "-q"], { cwd: tmp, capture: true });
		for (const name of pin.patches) {
			const r = git(["apply", "--whitespace=nowarn", path.join(PATCH_DIR, name)], { cwd: tmp, capture: true, allowFail: true });
			if (r.status !== 0) problems.push(`patches/${name} does not apply to ${short(pin)}:\n${r.stderr.trim()}`);
		}
		return problems;
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}
}

async function check() {
	const pin = await readPin();
	if (pin.build_inputs_sha256 !== await buildInputDigest(pin)) {
		fail("build inputs differ from pin.json: rebuild with node scripts/unkernel/vendor.mjs");
	}
	if (!Object.keys(pin.files).length) fail("pin.json lists no files: run node scripts/unkernel/vendor.mjs (the build) first");
	if (!existsSync(OUT)) fail("ui/unkernel/ is missing: run node scripts/unkernel/vendor.mjs");
	const files = await listFiles(OUT);
	const present = new Set(files);
	const problems = [];
	for (const [rel, want] of Object.entries(pin.files)) {
		if (!present.has(rel)) problems.push(`ui/unkernel/${rel} is missing`);
		else if ((await fileSha256(local(OUT, rel))) !== want) problems.push(`ui/unkernel/${rel} differs from pin.json`);
	}
	for (const rel of files) if (!Object.hasOwn(pin.files, rel)) problems.push(`ui/unkernel/${rel} is not in pin.json`);
	for (const f of pin.release) {
		const rel = `release/${pin.tag}/${f.file}`;
		if (pin.files[rel] !== f.sha256) problems.push(`${rel}: pin.json files and release disagree`);
	}
	problems.push(...(await packProblems(files)), ...(await crlfProblems(OUT, files)), ...(await patchProblems(pin)));
	if (problems.length) fail(`check failed:\n- ${problems.join("\n- ")}`);
	log(`check ok: ${files.length} files match pin.json; the patches apply to ${short(pin)}`);
}

const releaseURL = (pin, file) => `${pin.upstream}/releases/download/${encodeURIComponent(pin.tag)}/${file}`;

async function download(url) {
	let last;
	for (let attempt = 1; attempt <= 3; attempt++) {
		try {
			const res = await fetch(url, { headers: { "user-agent": "aurago-vendor" }, redirect: "follow" });
			if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
			return Buffer.from(await res.arrayBuffer());
		} catch (e) {
			last = e;
			log(`download ${url} failed (attempt ${attempt}): ${e.message}`);
		}
	}
	fail(`cannot download ${url}: ${last.message}`);
}

// The files page.json makes the page load, as "<file> <size> <sha256>": the kernels and the Vulkan translator
// gzipped, the GL renderer and the distro images plain.
function pageJsonFiles(page) {
	const out = [];
	for (const f of [page.kernel?.gz, page.kernelSmp?.gz, page.vk?.gz]) if (f) out.push(f);
	for (const g of page.gl ?? []) out.push(g);
	for (const d of page.distros ?? []) out.push(d);
	return out.map((f) => `${f.file} ${f.size} ${f.sha256}`).sort();
}

function checkPageJson(bytes, pin) {
	let page;
	try {
		page = JSON.parse(bytes.toString("utf8"));
	} catch {
		fail("page.json is not JSON");
	}
	for (const key of ["tag", "abi", "base", "linux"]) {
		if (page[key] !== pin[key]) fail(`page.json ${key} is ${JSON.stringify(page[key])}, pin.json says ${JSON.stringify(pin[key])}`);
	}
	const want = pin.release.map((f) => `${f.file} ${f.size} ${f.sha256}`).sort();
	const got = pageJsonFiles(page);
	if (want.join("\n") !== got.join("\n")) fail(`page.json lists other files than pin.json:\n  page.json: ${got.join(", ")}\n  pin.json:  ${want.join(", ")}`);
}

// The build asks GitHub's API for the release and downloads page.json; it gets the verified bytes from here, so the
// build needs no token, hits no rate limit, and cannot pick another release.
function startGitHubStandIn(pin, pageJson) {
	return new Promise((resolve, reject) => {
		const server = http.createServer((req, res) => {
			const url = new URL(req.url, "http://127.0.0.1");
			const base = `http://127.0.0.1:${server.address().port}`;
			if (url.pathname === `/repos/${API_REPO}/releases/tags/${pin.tag}` || url.pathname === `/repos/${API_REPO}/releases/tags/${encodeURIComponent(pin.tag)}`) {
				res.writeHead(200, { "content-type": "application/json" });
				res.end(JSON.stringify({ tag_name: pin.tag, published_at: "", assets: [{ name: "page.json", browser_download_url: `${base}/download/page.json`, digest: `sha256:${sha256(pageJson)}` }] }));
				return;
			}
			if (url.pathname === "/download/page.json" || url.pathname === `/${API_REPO}/releases/download/${pin.tag}/page.json`) {
				res.writeHead(200, { "content-type": "application/json" });
				res.end(pageJson);
				return;
			}
			log(`stand-in: unexpected ${req.method} ${url.pathname}`);
			res.writeHead(404);
			res.end();
		});
		server.on("error", reject);
		server.listen(0, "127.0.0.1", () => resolve(server));
	});
}

function buildEnv(pin, standIn) {
	const env = {};
	for (const [k, v] of Object.entries(process.env)) {
		if (k.toUpperCase().startsWith("KW_") || ["GITHUB_TOKEN", "GH_TOKEN"].includes(k.toUpperCase())) continue;
		env[k] = v;
	}
	const base = `http://127.0.0.1:${standIn.address().port}`;
	return Object.assign(env, {
		CI: "1",
		COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
		KW_KERNEL_RELEASE: pin.tag,
		KW_LOCAL: "0",
		KW_MIRROR: MIRROR,
		KW_WISP: WISP,
		KW_GITHUB_API: base,
		KW_GITHUB: base,
	});
}

// Spike finding F2: the directory that holds vm-sw.js is the page root.
function findPageRoot(src) {
	for (const candidate of [path.join(src, "web", ".output", "public", "unkernel"), path.join(src, "web", ".output", "public"), path.join(src, "web", "dist")]) {
		if (existsSync(path.join(candidate, "vm-sw.js"))) return candidate;
	}
	fail("the build left no page root with vm-sw.js (looked in web/.output/public/unkernel, web/.output/public, web/dist)");
}

async function copyPage(from, to) {
	await cp(from, to, {
		recursive: true,
		filter: (source) => {
			const rel = path.relative(from, source);
			if (!rel) return true;
			const parts = rel.split(path.sep);
			if (parts.some((p) => p.startsWith("."))) return false;
			if (parts.length === 1 && SKIP_ROOT_FILES.has(parts[0])) return false;
			return !SKIP_EXTENSIONS.has(path.extname(source).toLowerCase());
		},
	});
}

function freePort() {
	return new Promise((resolve, reject) => {
		const s = net.createServer();
		s.on("error", reject);
		s.listen(0, "127.0.0.1", () => {
			const { port } = s.address();
			s.close(() => resolve(port));
		});
	});
}

// Spike finding F2 fallback: when the build serves index.html from its server instead of writing it, start the
// built server once and keep the page it renders.
async function renderedIndex(src, env) {
	const entry = path.join(src, "web", ".output", "server", "index.mjs");
	if (!existsSync(entry)) fail("the build wrote no index.html and has no .output/server/index.mjs to render it");
	const port = await freePort();
	const child = spawn(process.execPath, [entry], { cwd: path.join(src, "web"), env: { ...env, HOST: "127.0.0.1", PORT: String(port), NITRO_HOST: "127.0.0.1", NITRO_PORT: String(port) }, stdio: "ignore" });
	try {
		const deadline = Date.now() + 30_000;
		while (Date.now() < deadline) {
			for (const p of ["/unkernel/", "/"]) {
				try {
					const res = await fetch(`http://127.0.0.1:${port}${p}`);
					const text = await res.text();
					if (res.ok && text.includes("/unkernel/assets/")) return text;
				} catch {
					// not up yet
				}
			}
			await new Promise((r) => setTimeout(r, 500));
		}
		fail("the built server did not render the page within 30 s");
	} finally {
		child.kill();
	}
}

async function basePathProblems(stage, files) {
	const problems = [];
	if (!(await readFile(path.join(stage, "index.html"), "utf8")).includes("/unkernel/assets/")) {
		problems.push("index.html does not load its bundle from /unkernel/assets/: the Vite base did not apply");
	}
	for (const rel of files) {
		if (rel.startsWith("release/") || ![".html", ".js", ".mjs", ".webmanifest"].includes(path.extname(rel).toLowerCase())) continue;
		const text = await readFile(local(stage, rel), "utf8");
		for (const m of text.matchAll(ROOT_PATH_PATTERN)) {
			const snippet = text.slice(Math.max(0, m.index - 40), m.index + 60);
			if (ROOT_PATH_ALLOWED.some((allowed) => snippet.includes(allowed))) continue;
			problems.push(`${rel}: root path ${m[0].slice(1)} (...${snippet.replace(/\s+/g, " ")}...): move it under /unkernel/ in patches/0001-base-path.patch`);
		}
	}
	return problems;
}

async function releaseReferenceProblems(stage, files, pin) {
	const shipped = new Set(pin.release.map((f) => f.file));
	const pattern = /\/unkernel\/release\/([^/"'`\s]+)\/([A-Za-z0-9._-]+)/g;
	const problems = [];
	let mirrorSeen = false;
	for (const rel of files) {
		if (rel.startsWith("release/") || ![".html", ".js", ".mjs"].includes(path.extname(rel).toLowerCase())) continue;
		const text = await readFile(local(stage, rel), "utf8");
		if (text.includes(MIRROR)) mirrorSeen = true;
		for (const m of text.matchAll(pattern)) {
			if (decodeURIComponent(m[1]) !== pin.tag) problems.push(`${rel}: loads release files of ${m[1]}, pin.json says ${pin.tag}`);
			else if (!shipped.has(m[2]) && m[2] !== "page.json") problems.push(`${rel}: loads release file ${m[2]}, which pin.json does not ship`);
		}
	}
	if (!mirrorSeen) problems.push(`no page file mentions ${MIRROR}: KW_MIRROR did not apply`);
	return problems;
}

function sourcesMarkdown(pin) {
	const image = (file) => pin.release.find((f) => f.file === file)?.image ?? "";
	const rows = pin.release.map((f) => `| \`release/${pin.tag}/${f.file}\` | ${f.size} | \`${f.sha256}\` |`);
	// One array element per line, joined with "\n": the output starts at column 0 whatever the indentation of this code.
	const lines = [
		"# Sources of the browser Linux (unkernel)",
		"",
		"AuraGo ships the unkernel page and its release files in this directory. `scripts/unkernel/vendor.mjs` in the AuraGo",
		"repository builds them from the pinned upstream release; this file says where every part comes from.",
		"",
		"## The page and SDK (MIT)",
		"",
		`- Upstream: ${pin.upstream}, tag \`${pin.tag}\`, commit \`${pin.commit}\`.`,
		`- AuraGo's changes, applied before the build: ${pin.patches.map((p) => `\`scripts/unkernel/patches/${p}\``).join(", ")}.`,
		"- The npm packages bundled into the page, with their licence texts: `licenses.md` (written by the page build).",
		"- Licences: `LICENSE-MIT` (page and SDK), `LICENSE` (the project, GPL-2.0-or-later); notices: `THIRD-PARTY.md`.",
		"",
		"## Release files",
		"",
		`From ${pin.upstream}/releases/tag/${pin.tag}, unchanged. \`release/${pin.tag}/page.json\` lists them as the page loads them.`,
		"",
		"| File | Bytes | SHA-256 |",
		"| --- | --- | --- |",
		...rows,
		"",
		"## Complete source",
		"",
		`\`${sourceArchiveName(pin)}\` is \`git archive\` of commit \`${pin.commit}\`: the kernel's \`arch/wasm\` and its Linux`,
		"patches (`kernel/patches/linux`), the build scripts of the kernel, the base system, the GL renderer (`gl/`) and the",
		"Vulkan translator (`vk/`), the recipes of the guest images (`guest/`), the SDK (`js/`) and the page (`web/`).",
		"The upstream sources it builds on:",
		"",
		`- **Linux ${pin.sources.linuxVersion}** (GPL-2.0-only): https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git at commit \`${pin.sources.linuxCommit}\`, plus \`kernel/patches/linux\` from the archive.`,
		`- **BusyBox** (GPL-2.0-only), Alpine package \`${pin.sources.busyboxApk}\` in the base system: https://busybox.net and Alpine's aports, branch ${pin.sources.alpine}-stable, \`main/busybox\` (https://gitlab.alpinelinux.org/alpine/aports).`,
		`- **virglrenderer ${pin.sources.virglrenderer}** (MIT) with \`gl/patches/virglrenderer\` from the archive: https://gitlab.freedesktop.org/virgl/virglrenderer.`,
		`- **Alpine Linux ${pin.sources.alpine}** image \`alpine.erofs\` (${image("alpine.erofs")}): packages under their own licences; sources in Alpine's aports, branch ${pin.sources.alpine}-stable.`,
		`- **Debian ${pin.sources.debian}** image \`debian.erofs\` (${image("debian.erofs")}): packages under their own licences (\`/usr/share/doc/*/copyright\` in the guest); the installed versions are in \`/var/lib/dpkg/status\` in the guest, their sources at https://snapshot.debian.org and https://sources.debian.org.`,
	];
	return lines.join("\n") + "\n";
}

async function checkSources(src, pin) {
	if (!(await readFile(path.join(src, "kernel", "build.sh"), "utf8")).includes(pin.sources.linuxCommit)) {
		fail(`kernel/build.sh does not pin Linux ${pin.sources.linuxCommit}: update pin.json sources`);
	}
	if (!(await readFile(path.join(src, "guest", "base", "pins.sh"), "utf8")).includes(pin.sources.busyboxApk)) {
		fail(`guest/base/pins.sh does not pin ${pin.sources.busyboxApk}: update pin.json sources`);
	}
}

async function build() {
	if (Number(process.versions.node.split(".")[0]) < 24) fail(`the build needs Node 24 or newer, this is ${process.version}`);
	const pin = await readPin();
	const buildInputs = await buildInputDigest(pin);
	const workRoot = option("--work") ?? os.tmpdir();
	await mkdir(workRoot, { recursive: true });
	const work = await mkdtemp(path.join(workRoot, "uk-"));
	let standIn = null;
	try {
		const src = path.join(work, "src");
		const stage = path.join(work, "stage");
		log(`clone ${pin.upstream} ${pin.tag} into ${src}`);
		git(["clone", "--quiet", "--depth", "1", "--branch", pin.tag, `${pin.upstream}.git`, src]);
		const head = git(["-C", src, "rev-parse", "HEAD"], { capture: true }).stdout.trim();
		if (head !== pin.commit) fail(`tag ${pin.tag} is at ${head}, pin.json says ${pin.commit}`);
		await checkSources(src, pin);
		for (const name of pin.patches) {
			const file = path.join(PATCH_DIR, name);
			git(["-C", src, "apply", "--check", "--whitespace=nowarn", file]);
			git(["-C", src, "apply", "--whitespace=nowarn", file]);
			log(`applied ${name}`);
		}
		const pageJson = await download(releaseURL(pin, "page.json"));
		checkPageJson(pageJson, pin);
		const pinnedPage = pin.files[`release/${pin.tag}/page.json`];
		if (pinnedPage && pinnedPage !== sha256(pageJson)) fail("page.json differs from the one pin.json recorded");
		standIn = await startGitHubStandIn(pin, pageJson);
		const env = buildEnv(pin, standIn);
		await runPnpm(pin, ["install", "--frozen-lockfile"], { cwd: src, env });
		await runPnpm(pin, ["-C", "web", "build"], { cwd: src, env });
		standIn.close();
		standIn = null;
		const pageRoot = findPageRoot(src);
		await copyPage(pageRoot, stage);
		if (!existsSync(path.join(stage, "index.html"))) await writeFile(path.join(stage, "index.html"), await renderedIndex(src, env));
		for (const required of ["vm-sw.js", "vm-ws.js", "licenses.md", "manifest.webmanifest"]) {
			if (!existsSync(path.join(stage, required))) fail(`the build wrote no ${required} into the page root ${pageRoot}`);
		}
		const releaseDir = path.join(stage, "release", pin.tag);
		await mkdir(releaseDir, { recursive: true });
		for (const f of pin.release) {
			const bytes = await download(releaseURL(pin, f.file));
			if (bytes.length !== f.size || sha256(bytes) !== f.sha256) fail(`${f.file}: ${bytes.length} bytes, sha256 ${sha256(bytes)}; pin.json says ${f.size}, ${f.sha256}`);
			await writeFile(path.join(releaseDir, f.file), bytes);
			log(`release ${f.file} ok (${f.size} bytes)`);
		}
		await writeFile(path.join(releaseDir, "page.json"), pageJson);
		for (const name of ["LICENSE", "LICENSE-MIT", "THIRD-PARTY.md"]) await cp(path.join(src, name), path.join(stage, name));
		git(["-C", src, "archive", "--format=tar.gz", `--prefix=unkernel-${short(pin)}/`, "-o", path.join(stage, sourceArchiveName(pin)), pin.commit]);
		await writeFile(path.join(stage, "SOURCES.md"), sourcesMarkdown(pin));
		const files = await listFiles(stage);
		const problems = [
			...(await packProblems(files)),
			...(await crlfProblems(stage, files)),
			...(await basePathProblems(stage, files)),
			...(await releaseReferenceProblems(stage, files, pin)),
		];
		if (problems.length) fail(`the built page is not ready to ship:\n- ${problems.join("\n- ")}`);
		if (buildInputs !== await buildInputDigest(pin)) fail("build inputs changed during vendoring");
		await rm(OUT, { recursive: true, force: true });
		await cp(stage, OUT, { recursive: true });
		pin.files = {};
		pin.build_inputs_sha256 = buildInputs;
		for (const rel of files) pin.files[rel] = await fileSha256(local(OUT, rel));
		await writePin(pin);
		log(`wrote ui/unkernel/ (${files.length} files) and pin.json`);
	} finally {
		if (standIn) standIn.close();
		if (flag("--keep")) log(`kept ${work}`);
		else await rm(work, { recursive: true, force: true });
	}
}

try {
	if (flag("--check")) await check();
	else await build();
} catch (e) {
	if (!(e instanceof VendorError)) throw e;
	console.error(`[unkernel] ${e.message}`);
	process.exitCode = 1;
}
