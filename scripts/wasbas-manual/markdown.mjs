// Markdown renderer of the WasBas Handbook (Part 0 sections 4 and 7.3).
//
// parseChapter runs markdown-it with the handbook extensions and collects the
// chapter's anchors, sections, examples, {{names}} aliases, figures and search
// text. renderChapter turns the tokens into the HTML body of the chapter
// fragment once the caller knows every anchor of the manual (cross references
// and error notes link only to anchors that exist). Problems are collected as
// {file, line, message} with file relative to documentation/wasbas-manual.
import { createHash } from 'node:crypto';

import MarkdownIt from 'markdown-it';

import { escapeHtml } from './highlight.mjs';

const MIDDOT = String.fromCodePoint(0xb7);
const EMDASH = String.fromCodePoint(0x2014);
const ELLIPSIS = String.fromCodePoint(0x2026);
const BACKSLASH = String.fromCodePoint(0x5c);

const SEARCH_TEXT_MAX = 300;
const ANCHOR_MAX = 128;
const NAME_RE = /^[A-Za-z][A-Za-z0-9$_.]*$/;
const SPLIT_RE = /[^\p{L}\p{N}$_]+/u;
const ANCHOR_RE = /^[a-z0-9][a-z0-9-]*$/;
const RESERVED_FORMS = [
  ['ref', /^ref-[a-z][a-z0-9]*$/],
  ['wb', /^wb-[0-9]+$/],
  ['rt', /^rt-[0-9]+$/],
  ['cls', /^cls-[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)?$/],
];
const RESERVED_PREFIX_RE = /^(?:ref|wb|rt|cls)-/;
const CALLOUTS = { TIP: 'Tip', NOTE: 'Note', WARNING: 'Warning', QBASIC: 'QBasic and VB' };
const BASIC_ATTRS = new Set(['title', 'stdin', 'keys', 'hold', 'graphics', 'frames', 'error', 'runtime-error', 'no-run', 'fragment', 'project', 'file']);
const HOLD_RE = /^([A-Za-z0-9]+)@([0-9]{1,6})(?:\+([0-9]{1,6}))?$/;
const FLAG_ATTRS = new Set(['graphics', 'no-run', 'fragment']);
const MODE_ATTRS = ['graphics', 'error', 'runtime-error', 'no-run', 'fragment'];
const RUNNING_MODES = new Set(['run', 'graphics', 'runtime-error']);
const FILE_RE = /^[a-z][a-z0-9_]*\.bas$/;
const PROJECT_RE = /^[a-z0-9][a-z0-9-]*$/;
const XREF_RE = /^\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]/;
const DIRECTIVE_RE = /^\{\{(signatures|diagnostic|runtime|names)[ \t]+([^{}\n]+?)[ \t]*\}\}$/;
const HEADING_ANCHOR_RE = /[ \t]*\{#([^{}]*)\}[ \t]*$/;
const CALLOUT_RE = /^\[!([A-Za-z]+)\][ \t]*(?:\n|$)/;
const FIGURE_RE = /^assets\/([a-z0-9][a-z0-9-]*\.svg)$/;
const PLACEHOLDER_RE = /^\*([A-Za-z_][A-Za-z0-9_ .$-]*)\*/;
const KIND_NAMES = { function: 'Function', sub: 'Sub', const: 'Constant', statement: 'Statement' };
const BUTTONS = '<button type="button" class="wbm-btn" data-wbm-action="copy" data-i18n="wasbas.manual.copy">Copy</button>'
  + '<button type="button" class="wbm-btn" data-wbm-action="open" data-i18n="wasbas.manual.open_in_editor">Open in editor</button>';

const MISTAKE_BADGE = '<span class="wbm-mistake" data-i18n-title="wasbas.manual.example_mistake_title" title="This example shows a mistake on purpose. The line below it names the message you get.">'
  + '<svg class="wbm-mistake-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 7.2v3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="4.9" r=".95" fill="currentColor"/></svg>'
  + '<span data-i18n="wasbas.manual.example_mistake">Wrong on purpose</span></span>';

function problem(ctx, line, message) {
  ctx.errors.push({ file: ctx.file, line, message });
}

function trimNewlines(text) {
  return String(text).replace(/\n+$/, '');
}

function capitalize(text) {
  const s = String(text || '');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

function countNewlines(text) {
  let n = 0;
  for (const c of text) if (c === '\n') n += 1;
  return n;
}

function plainText(children) {
  let s = '';
  for (const c of children || []) {
    if (c.type === 'text' || c.type === 'code_inline') s += c.content;
    else if (c.type === 'wbm_xref') s += c.meta.text;
    else if (c.type === 'softbreak' || c.type === 'hardbreak') s += ' ';
    else if (c.type === 'image') s += plainText(c.children);
  }
  return s;
}

function builtinForms(b) {
  return [b.name, ...(b.aliases || [])].map((n) => n.toLowerCase());
}

/** createLookups indexes the reference and diagnostics documents. */
export function createLookups(reference, diagnostics) {
  const builtinList = Array.isArray(reference.builtins) ? reference.builtins : [];
  const builtins = new Map();
  for (const b of builtinList) {
    for (const form of builtinForms(b)) if (!builtins.has(form)) builtins.set(form, b);
  }
  return {
    builtins,
    builtinList,
    diagnostics: new Map((diagnostics.diagnostics || []).map((d) => [d.code, d])),
    runtime: new Map((diagnostics.runtime || []).map((r) => [r.number, r])),
  };
}

/** anchorKind returns 'ref', 'wb', 'rt' or 'cls' for a reserved anchor, else ''. */
export function anchorKind(anchor) {
  for (const [kind, re] of RESERVED_FORMS) if (re.test(anchor)) return kind;
  return '';
}

/**
 * pendingForm tells whether an unresolved cross reference may stay pending while coverage is "partial" (M4b B2):
 * its target must have the form of a name (the {{names}} rule) or of an anchor id (with a letter, at most 128
 * characters, and ref-, wb-, rt- and cls- only in their reserved forms).
 */
function pendingForm(target) {
  if (NAME_RE.test(target)) return true;
  if (!ANCHOR_RE.test(target) || !/[a-z]/.test(target) || target.length > ANCHOR_MAX) return false;
  return !RESERVED_PREFIX_RE.test(target) || anchorKind(target) !== '';
}

/**
 * namesForAnchor lists the lower-case index.json names a reserved anchor
 * registers: ref-x gives x plus the name and aliases of a builtin whose name or
 * alias without '$' is x; cls-a gives a, cls-a-b gives a.b; wb-N gives wbN;
 * rt-N gives rtN.
 */
export function namesForAnchor(anchor, lookups) {
  const kind = anchorKind(anchor);
  if (!kind) return [];
  const rest = anchor.slice(kind.length + 1);
  if (kind === 'ref') {
    const names = new Set([rest]);
    for (const b of lookups.builtinList) {
      const forms = builtinForms(b);
      if (forms.some((f) => f.replace(/[$]$/, '') === rest)) for (const f of forms) names.add(f);
    }
    return [...names];
  }
  if (kind === 'cls') {
    const dash = rest.indexOf('-');
    return [dash < 0 ? rest : `${rest.slice(0, dash)}.${rest.slice(dash + 1)}`];
  }
  return [`${kind}${rest}`];
}

/** namesForName lists the names a {{names}} entry registers (a builtin brings its aliases). */
export function namesForName(name, lookups) {
  const lower = name.toLowerCase();
  const names = new Set([lower]);
  const b = lookups.builtins.get(lower);
  if (b) for (const f of builtinForms(b)) names.add(f);
  return [...names];
}

export function slugify(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** clipText collapses white space and cuts to at most 300 characters. */
export function clipText(text) {
  const s = String(text).replace(/\s+/g, ' ').trim();
  return s.length <= SEARCH_TEXT_MAX ? s : `${s.slice(0, SEARCH_TEXT_MAX - 1).trimEnd()}${ELLIPSIS}`;
}

/**
 * restWords lists the unique lower-case words of the whole section text that are not in the known text
 * (title and clipped text), space separated, in first-seen order. The tokenizer is the one of
 * ui/js/desktop/apps/wasbas-manual/wasbas-manual-search.js.
 */
export function restWords(whole, known) {
  const seen = new Set(String(known).toLowerCase().split(SPLIT_RE).filter(Boolean));
  const out = [];
  for (const w of String(whole).toLowerCase().split(SPLIT_RE)) {
    if (!w || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
  }
  return out.join(' ');
}

/**
 * parseFrontMatter reads the five front matter lines (---, id, title,
 * summary, ---). body keeps the line numbers of the file: the front matter
 * lines become empty lines.
 */
export function parseFrontMatter(text, file) {
  const lines = String(text).split('\n');
  const errors = [];
  const fail = (line, message) => errors.push({ file, line, message });
  const fields = {};
  if (lines[0] !== '---' || lines[4] !== '---') {
    fail(1, 'a chapter starts with the front matter: ---, id, title, summary, ---');
  } else {
    ['id', 'title', 'summary'].forEach((key, k) => {
      const m = /^([a-z]+):[ \t]*(.*)$/.exec(lines[k + 1]);
      if (!m || m[1] !== key) fail(k + 2, `front matter line ${k + 2} must be '${key}: <value>'`);
      else if (!m[2].trim()) fail(k + 2, `front matter '${key}' is empty`);
      else fields[key] = m[2].trim();
    });
    if (fields.id && (!/^[a-z0-9-]+$/.test(fields.id) || !/[a-z]/.test(fields.id))) {
      fail(2, `chapter id '${fields.id}' must match [a-z0-9-]+ and contain a letter`);
    }
  }
  const body = `${'\n'.repeat(5)}${lines.slice(5).join('\n')}`;
  return { id: fields.id || '', title: fields.title || '', summary: fields.summary || '', body, errors };
}

/**
 * parseFenceInfo splits a fence info string into the language word and its
 * attributes: name=value, name="value" (escapes \", \\ and \n) or a bare
 * flag (value true).
 */
export function parseFenceInfo(info) {
  const s = String(info || '').trim();
  const attrs = new Map();
  const bad = (error, lang = '') => ({ lang, attrs, error });
  if (!s) return { lang: '', attrs, error: '' };
  const word = /^[A-Za-z][A-Za-z0-9-]*/;
  let m = word.exec(s);
  if (!m) return bad(`bad code block info '${s}'`);
  const lang = m[0];
  let i = lang.length;
  while (i < s.length) {
    if (s[i] !== ' ' && s[i] !== '\t') return bad(`bad attribute syntax in '${s}'`, lang);
    while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i += 1;
    if (i >= s.length) break;
    m = word.exec(s.slice(i));
    if (!m) return bad(`bad attribute syntax in '${s}'`, lang);
    const name = m[0];
    i += name.length;
    let value = true;
    if (s[i] === '=') {
      i += 1;
      if (s[i] === '"') {
        i += 1;
        value = '';
        let closed = false;
        while (i < s.length) {
          const c = s[i];
          if (c === '"') {
            closed = true;
            i += 1;
            break;
          }
          if (c === BACKSLASH) {
            const e = s[i + 1];
            if (e === '"' || e === BACKSLASH) value += e;
            else if (e === 'n') value += '\n';
            else return bad(`unknown escape in attribute '${name}'`, lang);
            i += 2;
            continue;
          }
          value += c;
          i += 1;
        }
        if (!closed) return bad(`unterminated quote in attribute '${name}'`, lang);
      } else {
        const start = i;
        while (i < s.length && s[i] !== ' ' && s[i] !== '\t' && s[i] !== '"') i += 1;
        value = s.slice(start, i);
        if (!value) return bad(`attribute '${name}=' needs a value`, lang);
      }
    }
    if (attrs.has(name)) return bad(`attribute '${name}' appears twice`, lang);
    attrs.set(name, value);
  }
  return { lang, attrs, error: '' };
}

/** renderSyntax renders a syntax box body: *name* as var, [ ] as span.wbm-opt. */
export function renderSyntax(text) {
  const src = trimNewlines(text);
  let html = '';
  let depth = 0;
  let error = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '*') {
      const m = PLACEHOLDER_RE.exec(src.slice(i));
      if (m) {
        html += `<var>${escapeHtml(m[1])}</var>`;
        i += m[0].length;
        continue;
      }
    }
    if (c === '[') {
      html += '<span class="wbm-opt">[';
      depth += 1;
    } else if (c === ']') {
      if (depth > 0) {
        html += ']</span>';
        depth -= 1;
      } else {
        html += ']';
        error = error || "unbalanced ']' in a syntax box";
      }
    } else {
      html += escapeHtml(c);
    }
    i += 1;
  }
  if (depth > 0) {
    error = error || "unbalanced '[' in a syntax box";
    html += '</span>'.repeat(depth);
  }
  return { html, error };
}

/**
 * exampleImage is img/ex-<16 hex>.png over everything that decides the picture: the files, the frame
 * count, the stdin and keys text, the digest of the runtime assets the screenshot harness serves and,
 * only when there are any, the hold presses (M4b B5), so an example without them keeps its name.
 */
export function exampleImage(files, frames, stdin = '', keys = '', assetsDigest = '', hold = []) {
  const hash = createHash('sha256');
  for (const f of files) hash.update(`${f.name}\x00${f.text}\x00`, 'utf8');
  hash.update(`frames=${frames}\x00stdin=${stdin}\x00keys=${keys}\x00assets=${assetsDigest}`, 'utf8');
  if (hold.length) hash.update(`\x00hold=${hold.map((p) => `${p.key}@${p.frame}+${p.hold}`).join(' ')}`, 'utf8');
  return `img/ex-${hash.digest('hex').slice(0, 16)}.png`;
}

// ---- block stage (core rule before 'inline') ----

function prepareHeading(ctx, open, inline, line) {
  const level = Number(open.tag.slice(1));
  if (open.level !== 0) problem(ctx, line, 'a heading must not be inside a list or a quote');
  if (level === 1) problem(ctx, line, 'use ## for sections; the chapter title comes from the front matter');
  if (level > 4) problem(ctx, line, 'only ##, ### and #### headings are allowed');
  const m = HEADING_ANCHOR_RE.exec(inline.content);
  if (!m) return;
  inline.content = inline.content.slice(0, m.index).trimEnd();
  const id = m[1];
  if (!ANCHOR_RE.test(id) || !/[a-z]/.test(id)) {
    problem(ctx, line, `invalid anchor {#${id}}; use [a-z0-9][a-z0-9-]* with a letter`);
  } else if (RESERVED_PREFIX_RE.test(id) && !anchorKind(id)) {
    problem(ctx, line, `anchor {#${id}} starts with a reserved prefix but is not ref-<name>, wb-<digits>, rt-<number> or cls-<class>[-<member>]`);
  } else if (id.length > ANCHOR_MAX) {
    problem(ctx, line, `the anchor {#${id.slice(0, 40)}...} of the heading "${inline.content}" has ${id.length} characters; the limit is ${ANCHOR_MAX}`);
  } else {
    open.meta = { explicit: id };
  }
}

function markCallout(ctx, src, i, drop, line) {
  const para = src[i + 1];
  const inline = src[i + 2];
  if (!para || para.type !== 'paragraph_open' || !inline || inline.type !== 'inline') return;
  const m = CALLOUT_RE.exec(inline.content);
  if (!m) {
    if (inline.content.startsWith('[!')) {
      problem(ctx, line, 'a callout marker is a line of its own: [!TIP], [!NOTE], [!WARNING] or [!QBASIC], with the text on the next lines');
    }
    return;
  }
  const kind = m[1];
  if (!CALLOUTS[kind]) {
    problem(ctx, line, `unknown callout [!${kind}]; use [!TIP], [!NOTE], [!WARNING] or [!QBASIC]`);
    return;
  }
  let depth = 0;
  for (let j = i; j < src.length; j += 1) {
    if (src[j].type === 'blockquote_open') depth += 1;
    else if (src[j].type === 'blockquote_close') {
      depth -= 1;
      if (depth === 0) {
        src[j].meta = { callout: kind };
        break;
      }
    }
  }
  src[i].meta = { callout: kind };
  const rest = inline.content.slice(m[0].length);
  if (rest.trim() === '') {
    drop.add(para);
    drop.add(inline);
    drop.add(src[i + 3]);
  } else {
    inline.content = rest;
    if (inline.map) inline.map = [inline.map[0] + 1, inline.map[1]];
  }
}

function parseDirective(ctx, content, line) {
  const m = DIRECTIVE_RE.exec(content.trim());
  if (!m) {
    problem(ctx, line, 'malformed directive; a directive is a paragraph of its own: {{signatures Name}}, {{diagnostic WBnnnn}}, {{runtime N}} or {{names A, B}}');
    return null;
  }
  const kind = m[1];
  const arg = m[2].trim();
  if (kind === 'signatures') {
    const builtin = ctx.lookups.builtins.get(arg.toLowerCase());
    if (!builtin) {
      problem(ctx, line, `unknown builtin '${arg}' in {{signatures}}`);
      return null;
    }
    return { kind, builtin };
  }
  if (kind === 'diagnostic') {
    const entry = /^WB[0-9]+$/i.test(arg) ? ctx.lookups.diagnostics.get(arg.toUpperCase()) : undefined;
    if (!entry) {
      problem(ctx, line, `unknown diagnostic '${arg}' in {{diagnostic}}`);
      return null;
    }
    return { kind, entry };
  }
  if (kind === 'runtime') {
    const entry = /^[0-9]+$/.test(arg) ? ctx.lookups.runtime.get(Number(arg)) : undefined;
    if (!entry) {
      problem(ctx, line, `unknown runtime error '${arg}' in {{runtime}}`);
      return null;
    }
    return { kind, entry };
  }
  const names = arg.split(',').map((s) => s.trim());
  const badName = names.find((n) => !NAME_RE.test(n));
  if (badName !== undefined) {
    problem(ctx, line, `a name in {{names}} must match ${NAME_RE}, got '${badName}'`);
    return null;
  }
  return { kind, names };
}

/**
 * parseHold reads the hold attribute of a run or graphics example (M4b B5): presses separated by spaces, each
 * KEY@frame or KEY@frame+frames. KEY is the name of a KEY_ constant without KEY_ (case-insensitive, as host.KeyCode
 * reads it; kept upper-case). frame is when the key goes down: 0 is before the first Flip, n after Flip n. frames is
 * how long it stays down, 1 or more (default 1). Overlapping presses of one key keep it down until the last one
 * ends, as in the Go key script. A graphics example shows frame `frames`, so its presses must start before it.
 * Returns {presses: [{frame, key, hold}], error}.
 */
function parseHold(text, lookups, frames) {
  const presses = [];
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return { presses, error: `'hold' needs at least one press, such as hold="RIGHT@0+30"` };
  for (const word of words) {
    const m = HOLD_RE.exec(word);
    const hold = m && m[3] !== undefined ? Number(m[3]) : 1;
    if (!m || hold < 1) {
      return { presses, error: `bad press '${word}' in hold; write KEY@frame or KEY@frame+frames, such as RIGHT@0+30, with frame 0 or more and frames 1 or more (at most 6 digits each)` };
    }
    const constant = lookups.builtins.get(`key_${m[1].toLowerCase()}`);
    if (!constant || constant.kind !== 'const') {
      return { presses, error: `unknown key '${m[1]}' in hold; use the name of a KEY_ constant without KEY_, such as RIGHT or SPACE` };
    }
    const frame = Number(m[2]);
    if (frames > 0 && frame >= frames) {
      return { presses, error: `the press '${word}' in hold starts at frame ${frame}, but the screenshot shows frame ${frames}; start it earlier` };
    }
    presses.push({ frame, key: m[1].toUpperCase(), hold });
  }
  return { presses, error: '' };
}

function basicOptions(ctx, attrs, line) {
  let ok = true;
  const fail = (message) => {
    problem(ctx, line, message);
    ok = false;
  };
  for (const [name, value] of attrs) {
    if (!BASIC_ATTRS.has(name)) fail(`unknown attribute '${name}' on a basic block`);
    else if (FLAG_ATTRS.has(name) && value !== true) fail(`'${name}' is a flag and takes no value`);
    else if (!FLAG_ATTRS.has(name) && value === true) fail(`'${name}' needs a value`);
  }
  if (!ok) return null;
  const modes = MODE_ATTRS.filter((m) => attrs.has(m));
  if (modes.length > 1) fail(`only one mode may be set, got ${modes.join(' and ')}`);
  const mode = modes[0] || 'run';
  let frames = 0;
  if (attrs.has('frames')) {
    const value = attrs.get('frames');
    if (mode !== 'graphics') fail("'frames' needs 'graphics'");
    else if (!/^[0-9]+$/.test(value) || Number(value) < 1 || Number(value) > 600) fail(`frames must be 1 to 600, got '${value}'`);
    else frames = Number(value);
  } else if (mode === 'graphics') {
    frames = 1;
  }
  let error = '';
  if (mode === 'error') {
    error = attrs.get('error');
    if (!/^WB[0-9]+$/.test(error) || !ctx.lookups.diagnostics.has(error)) fail(`unknown diagnostic code '${error}'`);
  }
  let runtimeError = 0;
  if (mode === 'runtime-error') {
    const value = attrs.get('runtime-error');
    if (!/^[0-9]+$/.test(value) || !ctx.lookups.runtime.has(Number(value))) fail(`unknown runtime error '${value}'`);
    else runtimeError = Number(value);
  }
  for (const name of ['stdin', 'keys']) {
    if (attrs.has(name) && !RUNNING_MODES.has(mode)) fail(`'${name}' needs a mode that runs the program`);
  }
  let hold = [];
  if (attrs.has('hold')) {
    if (mode !== 'run' && mode !== 'graphics') {
      fail("'hold' needs a run or graphics example");
    } else {
      const parsed = parseHold(attrs.get('hold'), ctx.lookups, frames);
      if (parsed.error) fail(parsed.error);
      else hold = parsed.presses;
    }
  }
  const project = attrs.get('project');
  const file = attrs.get('file');
  if ((project === undefined) !== (file === undefined)) {
    fail("'project' and 'file' go together");
  } else if (project !== undefined) {
    if (!PROJECT_RE.test(project)) fail(`project must match [a-z0-9][a-z0-9-]*, got '${project}'`);
    if (!FILE_RE.test(file)) fail(`file must be a lower-case name ending in .bas, got '${file}'`);
    if (mode === 'fragment') fail('a fragment cannot be a project');
  }
  if (!ok) return null;
  return {
    mode,
    title: attrs.get('title') || '',
    stdin: attrs.get('stdin') || '',
    keys: attrs.get('keys') || '',
    hold,
    frames,
    error,
    runtimeError,
    project: project || '',
    file: file || '',
  };
}

function addProjectFile(ctx, project, attrs, token, files) {
  const line = token.map[0] + 1;
  for (const key of attrs.keys()) {
    if (key !== 'project' && key !== 'file') problem(ctx, line, `only the first block of project "${project}" may set '${key}'`);
  }
  const name = attrs.get('file');
  if (typeof name !== 'string' || !FILE_RE.test(name)) problem(ctx, line, `file must be a lower-case name ending in .bas, got '${name === undefined ? '' : String(name)}'`);
  else if (files.some((f) => f.name === name)) problem(ctx, line, `file ${name} appears twice in project "${project}"`);
  else files.push({ name, text: token.content });
}

// takeFence handles the fence at src[i] (and, for an example, the following
// project blocks and output block). It returns the index of the last token used.
function takeFence(state, ctx, src, i, out) {
  const t = src[i];
  const line = t.map[0] + 1;
  const info = parseFenceInfo(t.info);
  if (info.error) {
    problem(ctx, line, info.error);
    return i;
  }
  if (info.lang === 'syntax' || info.lang === 'text') {
    if (info.attrs.size) problem(ctx, line, `a ${info.lang} block takes no attributes`);
    if (info.lang === 'syntax') {
      const r = renderSyntax(t.content);
      if (r.error) problem(ctx, line, r.error);
    }
    t.meta = { lang: info.lang };
    out.push(t);
    return i;
  }
  if (info.lang === 'output') {
    problem(ctx, line, 'an output block must directly follow a basic example');
    return i;
  }
  if (info.lang !== 'basic') {
    problem(ctx, line, info.lang ? `unknown code block language '${info.lang}'` : 'a code block needs a language: basic, output, syntax or text');
    return i;
  }
  const opts = basicOptions(ctx, info.attrs, line);
  let last = i;
  const files = [];
  if (opts && opts.project) {
    files.push({ name: opts.file, text: t.content });
    while (last + 1 < src.length && src[last + 1].type === 'fence') {
      const next = src[last + 1];
      const ni = parseFenceInfo(next.info);
      if (ni.error || ni.lang !== 'basic' || ni.attrs.get('project') !== opts.project) break;
      last += 1;
      addProjectFile(ctx, opts.project, ni.attrs, next, files);
    }
    if (!files.some((f) => f.name === 'main.bas')) problem(ctx, line, `project "${opts.project}" has no main.bas`);
    if (ctx.projects.has(opts.project)) problem(ctx, line, `project "${opts.project}" is already used in this chapter; its blocks must follow each other`);
    ctx.projects.add(opts.project);
  } else {
    files.push({ name: 'main.bas', text: t.content });
  }
  let output = null;
  const after = src[last + 1];
  if (after && after.type === 'fence') {
    const oi = parseFenceInfo(after.info);
    if (!oi.error && oi.lang === 'output') {
      last += 1;
      const oline = after.map[0] + 1;
      if (oi.attrs.size) problem(ctx, oline, 'an output block takes no attributes');
      if (opts && opts.mode !== 'run' && opts.mode !== 'runtime-error') problem(ctx, oline, `an output block cannot follow a ${opts.mode} example`);
      output = after.content;
    }
  }
  if (!opts) return last;
  ctx.exampleCount += 1;
  const n = ctx.exampleCount;
  const example = {
    id: `${ctx.chapterId}-${n}`,
    chapter: ctx.chapterId,
    source: ctx.file,
    line,
    title: opts.title || `Example ${ctx.captionKey}.${n}`,
    files,
    mode: opts.mode,
    stdin: opts.stdin,
    keys: opts.keys,
    hold: opts.hold,
    frames: opts.frames,
    output,
    error: opts.error,
    runtimeError: opts.runtimeError,
    image: opts.mode === 'graphics' ? exampleImage(files, opts.frames, opts.stdin, opts.keys, ctx.assetsDigest, opts.hold) : '',
    project: opts.project,
  };
  ctx.examples.push(example);
  const tok = new state.Token('wbm_example', 'figure', 0);
  tok.block = true;
  tok.map = [t.map[0], src[last].map[1]];
  tok.level = t.level;
  tok.meta = { example };
  out.push(tok);
  return last;
}

function isDirectiveParagraph(inline) {
  return Boolean(inline) && inline.type === 'inline' && inline.content.trimStart().startsWith('{{');
}

function blockRule(state) {
  const ctx = state.env && state.env.wbm;
  if (!ctx) return;
  const src = state.tokens;
  const drop = new Set();
  const out = [];
  for (let i = 0; i < src.length; i += 1) {
    const t = src[i];
    if (drop.has(t)) continue;
    const line = t.map ? t.map[0] + 1 : 0;
    if (t.type === 'heading_open') {
      prepareHeading(ctx, t, src[i + 1], line);
      out.push(t);
    } else if (t.type === 'blockquote_open') {
      markCallout(ctx, src, i, drop, line);
      out.push(t);
    } else if (t.type === 'paragraph_open' && isDirectiveParagraph(src[i + 1])) {
      const meta = parseDirective(ctx, src[i + 1].content, line);
      if (meta) {
        const d = new state.Token('wbm_directive', 'div', 0);
        d.block = true;
        d.map = t.map;
        d.level = t.level;
        d.meta = meta;
        out.push(d);
      }
      i += 2;
    } else if (t.type === 'fence') {
      i = takeFence(state, ctx, src, i, out);
    } else if (t.type === 'code_block') {
      problem(ctx, line, 'indented code blocks are not supported; use a fenced block');
    } else {
      out.push(t);
    }
  }
  state.tokens = out;
}

// ---- inline cross references ----

function xrefRule(state, silent) {
  if (state.src.charCodeAt(state.pos) !== 0x5b || state.src.charCodeAt(state.pos + 1) !== 0x5b) return false;
  const m = XREF_RE.exec(state.src.slice(state.pos));
  if (!m) return false;
  if (!silent) {
    const tok = state.push('wbm_xref', 'a', 0);
    tok.meta = { target: m[1].trim(), text: (m[2] === undefined ? m[1] : m[2]).trim(), offset: state.pos, line: 0 };
  }
  state.pos += m[0].length;
  return true;
}

// ---- finish stage (core rule after all others) ----

function checkInline(ctx, inline, firstLine) {
  for (const c of inline.children || []) {
    if (c.type === 'wbm_xref') {
      c.meta.line = firstLine + countNewlines(inline.content.slice(0, c.meta.offset));
    } else if (c.type === 'image') {
      const src = c.attrGet('src') || '';
      const m = FIGURE_RE.exec(src);
      if (!m) {
        problem(ctx, firstLine, `a figure must be assets/<name>.svg, got '${src}'`);
      } else {
        c.meta = { figure: m[1] };
        ctx.images.push({ name: m[1], line: firstLine });
      }
    } else if (c.type === 'link_open') {
      problem(ctx, firstLine, 'Markdown links are not supported; use [[target]] or [[target|text]]');
    } else if (c.type === 'text') {
      if (ctx.bracketLine !== firstLine && (c.content.includes('[[') || c.content.includes(']]'))) {
        ctx.bracketLine = firstLine;
        problem(ctx, firstLine, `a cross reference [[target|text]] did not parse; inside a table write ${BACKSLASH}| for the bar of a cross reference`);
      }
      const open = c.content.indexOf('{{');
      if (open >= 0 && c.content.indexOf('}}', open) >= 0) {
        problem(ctx, firstLine, 'a {{...}} directive must be a paragraph of its own, not part of running text');
      }
    }
  }
}

function finishRule(state) {
  const ctx = state.env && state.env.wbm;
  if (!ctx) return;
  const src = state.tokens;
  const explicit = new Set();
  for (const t of src) if (t.type === 'heading_open' && t.meta && t.meta.explicit) explicit.add(t.meta.explicit);
  const automatic = new Set();
  const entries = [];
  const out = [];
  let lastLine = 1;
  let doc = null;
  const closeEntries = (level) => {
    while (entries.length && entries[entries.length - 1].level >= level) {
      entries.pop();
      const close = new state.Token('wbm_entry_close', 'section', -1);
      close.block = true;
      out.push(close);
    }
  };
  for (let i = 0; i < src.length; i += 1) {
    const t = src[i];
    if (t.map) lastLine = t.map[0] + 1;
    if (t.type === 'heading_open') {
      const level = Number(t.tag.slice(1));
      const title = plainText(src[i + 1].children).trim();
      closeEntries(level);
      let anchor = t.meta && t.meta.explicit;
      if (!anchor) {
        const scope = level === 4 && entries.length ? entries[entries.length - 1].anchor : ctx.chapterId;
        const base = `${scope}--${slugify(title) || 'section'}`;
        anchor = base;
        for (let k = 2; explicit.has(anchor) || automatic.has(anchor); k += 1) anchor = `${base}-${k}`;
        automatic.add(anchor);
        if (anchor.length > ANCHOR_MAX) problem(ctx, lastLine, `the automatic anchor of the heading "${title}" has ${anchor.length} characters; the limit is ${ANCHOR_MAX}; give it a shorter {#anchor}`);
      }
      if (level === 4 && !entries.length) problem(ctx, lastLine, '#### headings are only allowed inside an entry (under a heading with a ref-, wb-, rt- or cls- anchor)');
      t.meta = { ...(t.meta || {}), anchor, title };
      const kind = anchorKind(anchor);
      if (kind) {
        const open = new state.Token('wbm_entry_open', 'section', 1);
        open.block = true;
        open.meta = { anchor };
        out.push(open);
        entries.push({ anchor, level });
      }
      ctx.anchors.push({ id: anchor, title, level, line: lastLine });
      if (level <= 3) ctx.sections.push({ id: anchor, title, level });
      if (level <= 3 || kind) {
        doc = { id: anchor, chapter: ctx.chapterId, kind: kind || 'section', title, text: '' };
        ctx.docs.push(doc);
      }
    } else if (t.type === 'inline') {
      checkInline(ctx, t, t.map ? t.map[0] + 1 : lastLine);
      if (doc && !(i > 0 && src[i - 1].type === 'heading_open')) doc.text += ` ${plainText(t.children)}`;
    } else if (t.type === 'wbm_directive' && t.meta.kind === 'names') {
      if (!entries.length) problem(ctx, lastLine, '{{names}} must be inside an entry (under a heading with a ref-, wb-, rt- or cls- anchor)');
      else for (const name of t.meta.names) ctx.names.push({ name, anchor: entries[entries.length - 1].anchor, line: lastLine });
    }
    out.push(t);
  }
  closeEntries(0);
  for (const d of ctx.docs) {
    const whole = d.text;
    d.text = clipText(whole);
    d.words = restWords(whole, `${d.title} ${d.text}`);
  }
  state.tokens = out;
}

// ---- renderers ----

function renderSignatures(b) {
  const kind = `${KIND_NAMES[b.kind] || 'Statement'} ${MIDDOT} ${capitalize(b.category)}`;
  let html = `<div class="wbm-sig">\n<p class="wbm-kind">${escapeHtml(kind)}</p>\n`;
  const sigs = Array.isArray(b.signatures) ? b.signatures : [];
  if (sigs.length) {
    html += '<table class="wbm-sig-table">\n<thead><tr><th>Signature</th><th>Returns</th></tr></thead>\n<tbody>\n';
    for (const s of sigs) {
      const returns = s.returns ? `<code>${escapeHtml(s.returns)}</code>` : EMDASH;
      html += `<tr><td><code>${escapeHtml(s.label)}</code></td><td>${returns}</td></tr>\n`;
    }
    html += '</tbody>\n</table>\n';
  }
  return `${html}</div>\n`;
}

function renderDiagnostic(d) {
  const template = escapeHtml(d.template).replace(/\{([A-Za-z]+)\}/g, '<var>$1</var>');
  return `<div class="wbm-diag">\n<p><code class="wbm-code-badge">${escapeHtml(d.code)}</code> <span class="wbm-severity">${escapeHtml(capitalize(d.severity))}</span></p>\n<p class="wbm-template">${template}</p>\n</div>\n`;
}

function renderRuntime(r) {
  return `<div class="wbm-rt">\n<p><code class="wbm-code-badge">${escapeHtml(String(r.number))}</code> <span class="wbm-severity">Runtime error</span></p>\n<p class="wbm-template">${escapeHtml(r.message)}</p>\n</div>\n`;
}

function renderDirective(meta) {
  if (meta.kind === 'signatures') return renderSignatures(meta.builtin);
  if (meta.kind === 'diagnostic') return renderDiagnostic(meta.entry);
  if (meta.kind === 'runtime') return renderRuntime(meta.entry);
  return '';
}

function noteLink(r, anchor, text, tag) {
  if (r.hasAnchor(anchor)) {
    const a = escapeHtml(anchor);
    return `<a class="wbm-xref" href="#${a}" data-anchor="${a}">${escapeHtml(text)}</a>`;
  }
  return tag ? `<${tag}>${escapeHtml(text)}</${tag}>` : escapeHtml(text);
}

function renderExample(ex, r, lookups, highlight) {
  const badge = ex.mode === 'error' || ex.mode === 'runtime-error' ? MISTAKE_BADGE : '';
  const lines = [
    `<figure class="wbm-example" data-example="${escapeHtml(ex.id)}" data-mode="${ex.mode}">`,
    `<figcaption class="wbm-example-head">${badge}<span class="wbm-example-title">${escapeHtml(ex.title)}</span><span class="wbm-example-actions">${BUTTONS}</span></figcaption>`,
  ];
  if (ex.project) {
    for (const f of ex.files) {
      lines.push(`<p class="wbm-file-name">${escapeHtml(f.name)}</p>`);
      lines.push(`<pre class="wbm-code" data-file="${escapeHtml(f.name)}"><code>${highlight(trimNewlines(f.text))}</code></pre>`);
    }
  } else {
    lines.push(`<pre class="wbm-code"><code>${highlight(trimNewlines(ex.files[0].text))}</code></pre>`);
  }
  if (ex.output !== null) lines.push(`<pre class="wbm-output">${escapeHtml(trimNewlines(ex.output))}</pre>`);
  if (ex.mode === 'graphics') {
    const size = r.shotSize(ex);
    lines.push(`<img class="wbm-shot" src="/wasbas-manual/${ex.image}" alt="${escapeHtml(`Screenshot of ${ex.title}`)}" width="${size.width}" height="${size.height}">`);
  }
  if (ex.mode === 'error') {
    const entry = lookups.diagnostics.get(ex.error);
    const lead = entry && entry.severity === 'warning' ? 'Compiles with a warning, on purpose.' : 'Does not compile, on purpose.';
    lines.push(`<p class="wbm-error-note"><strong>${lead}</strong> The checker reports ${noteLink(r, `wb-${ex.error.slice(2)}`, ex.error, 'code')}.</p>`);
  }
  if (ex.mode === 'runtime-error') {
    const entry = lookups.runtime.get(ex.runtimeError);
    lines.push(`<p class="wbm-error-note"><strong>Stops with a runtime error, on purpose.</strong> ${noteLink(r, `rt-${ex.runtimeError}`, `Error ${ex.runtimeError}`, '')}: ${escapeHtml(entry ? entry.message : '')}.</p>`);
  }
  lines.push('</figure>');
  return `${lines.join('\n')}\n`;
}

function installRenderRules(md, lookups, highlight) {
  const rules = md.renderer.rules;
  rules.heading_open = (tokens, idx) => {
    const t = tokens[idx];
    return t.meta && t.meta.anchor ? `<${t.tag} id="${escapeHtml(t.meta.anchor)}">` : `<${t.tag}>`;
  };
  rules.wbm_entry_open = (tokens, idx) => `<section class="wbm-entry" data-anchor="${escapeHtml(tokens[idx].meta.anchor)}">\n`;
  rules.wbm_entry_close = () => '</section>\n';
  rules.blockquote_open = (tokens, idx, options, env, self) => {
    const kind = tokens[idx].meta && tokens[idx].meta.callout;
    if (!kind) return self.renderToken(tokens, idx, options);
    return `<aside class="wbm-callout wbm-callout-${kind.toLowerCase()}">\n<p class="wbm-callout-title">${CALLOUTS[kind]}</p>\n`;
  };
  rules.blockquote_close = (tokens, idx, options, env, self) => (tokens[idx].meta && tokens[idx].meta.callout ? '</aside>\n' : self.renderToken(tokens, idx, options));
  rules.table_open = () => '<div class="wbm-table-wrap"><table class="wbm-table">\n';
  rules.table_close = () => '</table></div>\n';
  const cell = (tokens, idx, options, env, self) => {
    tokens[idx].attrs = null;
    return self.renderToken(tokens, idx, options);
  };
  rules.th_open = cell;
  rules.td_open = cell;
  rules.fence = (tokens, idx) => {
    const t = tokens[idx];
    const lang = t.meta && t.meta.lang;
    if (lang === 'syntax') return `<pre class="wbm-syntax">${renderSyntax(t.content).html}</pre>\n`;
    if (lang === 'text') return `<pre class="wbm-text">${escapeHtml(trimNewlines(t.content))}</pre>\n`;
    return '';
  };
  rules.code_block = () => '';
  rules.image = (tokens, idx, options, env, self) => {
    const t = tokens[idx];
    if (!t.meta || !t.meta.figure) return '';
    const alt = self.renderInlineAsText(t.children || [], options, env);
    return `<img class="wbm-figure" src="/wasbas-manual/img/${escapeHtml(t.meta.figure)}" alt="${escapeHtml(alt)}">`;
  };
  rules.wbm_xref = (tokens, idx, options, env) => {
    const { target, text, line } = tokens[idx].meta;
    const r = env.render;
    const anchor = r.resolve(target);
    if (!anchor) {
      if (r.pendingLinks && pendingForm(target)) {
        r.pending.push({ file: r.file, line, target });
      } else {
        const hint = r.pendingLinks ? '; a pending link needs an anchor id or a name as its target' : '';
        r.errors.push({ file: r.file, line, message: `unknown cross reference [[${target}]]${hint}` });
      }
      return escapeHtml(text);
    }
    const a = escapeHtml(anchor);
    return `<a class="wbm-xref" href="#${a}" data-anchor="${a}">${escapeHtml(text)}</a>`;
  };
  rules.wbm_directive = (tokens, idx) => renderDirective(tokens[idx].meta);
  rules.wbm_example = (tokens, idx, options, env) => renderExample(tokens[idx].meta.example, env.render, lookups, highlight);
}

/**
 * createMarkdown returns {parseChapter, renderChapter}.
 *   parseChapter({file, chapterId, captionKey, body}) -> {file, chapterId,
 *     tokens, anchors, sections, examples, names, images, docs, errors}
 *   renderChapter(parsed, {resolve, hasAnchor, shotSize, pendingLinks}) -> {html, errors, pending}
 * resolve(target) returns an anchor id or null; hasAnchor(id) is a boolean;
 * shotSize(example) returns {width, height} for a graphics example. With
 * pendingLinks (coverage "partial", M4b B2) an unresolved cross reference whose
 * target has the form of an anchor id or a name renders as its text and is
 * listed in pending as {file, line, target}; otherwise it is an error.
 */
export function createMarkdown({ lookups, highlight, assetsDigest = '' }) {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
  md.inline.ruler.before('link', 'wbm_xref', xrefRule);
  md.core.ruler.before('inline', 'wbm_blocks', blockRule);
  md.core.ruler.push('wbm_finish', finishRule);
  installRenderRules(md, lookups, highlight);
  return {
    parseChapter({ file, chapterId, captionKey, body }) {
      const ctx = {
        file,
        chapterId,
        captionKey,
        lookups,
        errors: [],
        anchors: [],
        sections: [],
        examples: [],
        names: [],
        images: [],
        docs: [],
        projects: new Set(),
        assetsDigest,
        exampleCount: 0,
      };
      const tokens = md.parse(body, { wbm: ctx });
      return {
        file,
        chapterId,
        tokens,
        anchors: ctx.anchors,
        sections: ctx.sections,
        examples: ctx.examples,
        names: ctx.names,
        images: ctx.images,
        docs: ctx.docs,
        errors: ctx.errors,
      };
    },
    renderChapter(parsed, { resolve, hasAnchor, shotSize, pendingLinks = false }) {
      const errors = [];
      const pending = [];
      const env = { render: { file: parsed.file, resolve, hasAnchor, shotSize, pendingLinks, errors, pending } };
      const html = md.renderer.render(parsed.tokens, md.options, env);
      return { html, errors, pending };
    },
  };
}
