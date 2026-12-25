// Writes selectors in a form that browsers can sort. A browser files each rule under one id, class, attribute or tag of the
// last part of its selector and looks at an element only for the rules that are filed under its own names. A list there,
// ".menu :is(.item, .head)", fits nowhere, so every element of the page is checked against the rule. With all themes in one
// style sheet that were 700 rules for each element, and scrolling code spent most of its time on them.
//
// The meaning stays the same: ".menu :is(.item, .head)" becomes ".menu .item, .menu .head". :is() counts as much as the
// strongest entry of its list, so a weaker entry goes into :where(), which counts nothing, and gets the strength of the
// list from a :not() that is always true.
//
// In front of the last part a list is opened too when the last part has no name or only a tag, as in
// ":is(.menu, .dialog) *": then the browser can at least refuse the rule by the names of the elements around it.

const SPACE = /\s/;
const COMBINATORS = new Set(['>', '+', '~']);
const LIST = /^:(is|where)\(/i;
// More selectors than this from one selector are not worth their bytes; it stays as it is.
const MOST = 64;

// The index after the string, comment, escape or bracket pair that starts at i; i + 1 for any other character.
function skip(text, i) {
  const c = text[i];
  if (c === '\\') return Math.min(i + 2, text.length);
  if (c === '"' || c === "'") {
    for (let k = i + 1; k < text.length; k++) {
      if (text[k] === '\\') k++;
      else if (text[k] === c) return k + 1;
    }
    return text.length;
  }
  if (c === '/' && text[i + 1] === '*') {
    const end = text.indexOf('*/', i + 2);
    return end < 0 ? text.length : end + 2;
  }
  if (c === '(' || c === '[') {
    const close = c === '(' ? ')' : ']';
    let k = i + 1;
    while (k < text.length && text[k] !== close) k = skip(text, k);
    return Math.min(k + 1, text.length);
  }
  return i + 1;
}

export function splitList(text) {
  const parts = [];
  let from = 0;
  for (let i = 0; i < text.length;) {
    if (text[i] === ',') {
      parts.push(text.slice(from, i).trim());
      from = i + 1;
      i++;
    } else i = skip(text, i);
  }
  parts.push(text.slice(from).trim());
  return parts;
}

// "a > .b .c" as [{ text: 'a', join: '' }, { text: '.b', join: ' > ' }, { text: '.c', join: ' ' }]
function compounds(selector) {
  const list = [];
  let text = '';
  let join = '';
  let between = false;
  for (let i = 0; i < selector.length;) {
    const c = selector[i];
    if (SPACE.test(c) || COMBINATORS.has(c)) {
      if (!between) {
        if (text) list.push({ text, join });
        text = '';
        join = ' ';
        between = true;
      }
      if (COMBINATORS.has(c)) join = ` ${c} `;
      i++;
      continue;
    }
    const next = skip(selector, i);
    text += selector.slice(i, next);
    between = false;
    i = next;
  }
  if (text) list.push({ text, join });
  return list;
}

// ".a:hover::before" as ['.a', ':hover', '::before']
function simples(compound) {
  const list = [];
  for (let i = 0; i < compound.length;) {
    let end = i;
    if (compound[i] === '[') end = skip(compound, i);
    else {
      while (compound[end] === ':' || compound[end] === '.' || compound[end] === '#') end++;
      while (end < compound.length && !'.#:[('.includes(compound[end])) end = skip(compound, end);
      if (compound[end] === '(') end = skip(compound, end);
      if (end === i) end = i + 1;
    }
    list.push(compound.slice(i, end));
    i = end;
  }
  return list;
}

const add = (a, b) => a.map((value, i) => value + b[i]);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const strongest = list => list.reduce((best, value) => (compare(value, best) > 0 ? value : best), [0, 0, 0]);
const inside = simple => simple.slice(simple.indexOf('(') + 1, -1);

function simpleWeight(simple) {
  if (simple[0] === '#') return [1, 0, 0];
  if (simple[0] === '.' || simple[0] === '[') return [0, 1, 0];
  if (isPseudoElement(simple)) return [0, 0, 1];
  if (simple[0] !== ':') return simple === '*' ? [0, 0, 0] : [0, 0, 1];
  if (/^:where\(/i.test(simple)) return [0, 0, 0];
  if (/^:(is|not|has)\(/i.test(simple)) return strongest(splitList(inside(simple)).map(weight));
  // The list of ":nth-child(2 of .a)" counts as well. Nobody uses it here, so there is no rule for it.
  if (/^:nth-[\w-]+\(.*\sof\s/i.test(simple)) throw new Error(`The weight of ${simple} is not known`);
  return [0, 1, 0];
}

// The specificity of a selector: ids, classes, tags.
export function weight(selector) {
  return compounds(selector).flatMap(part => simples(part.text)).map(simpleWeight).reduce(add, [0, 0, 0]);
}

const hasOwnName = parts => parts.some(simple => /^[.#[]/.test(simple));
const hasName = parts => parts.some(simple => (/^[.#[]/.test(simple)) || (!simple.startsWith(':') && simple !== '*'));

// An entry that can stand without :is(): names only, so it is valid for sure.
// Browsers forgive a wrong entry inside of :is() only, so nothing doubtful may leave it.
const isPlain = entry => /^([a-z][\w-]*)?([.#]-?[a-z_][\w-]*|\[[a-z_][\w-]*([~|^$*]?=("[^"\\]*"|'[^'\\]*'|[a-z_][\w-]*))?\])*$/i.test(entry) && entry !== '';

// The old names of these four have one colon only.
const isPseudoElement = simple => simple.startsWith('::') || /^:(before|after|first-line|first-letter)$/i.test(simple);

const filler = strength => ':not(#_)'.repeat(strength[0]) + ':not(._)'.repeat(strength[1]) + ':not(_)'.repeat(strength[2]);

// The forms of one compound with its first list opened; null if there is nothing to open.
function openList(compound) {
  const parts = simples(compound);
  if (hasName(parts)) return null;
  const at = parts.findIndex(simple => LIST.test(simple));
  if (at < 0) return null;
  const where = /^:where/i.test(parts[at]);
  const list = splitList(inside(parts[at]));
  if (list.some(entry => entry === '')) return null;
  const entries = list.flatMap(entry => openAll(entry, last)); // ":is(.a :is(.b, .c))" has a list inside
  const strength = where ? null : strongest(entries.map(weight));
  const forms = entries.map(entry => {
    const full = !where && compare(weight(entry), strength) === 0;
    const extra = where || full ? '' : filler(strength);
    const before = parts.slice(0, at).join('');
    const after = parts.slice(at + 1);
    // Pseudo elements have to stay at the end.
    const pseudo = after.findIndex(isPseudoElement);
    const tail = pseudo < 0 ? after.join('') + extra : after.slice(0, pseudo).join('') + extra + after.slice(pseudo).join('');
    const nested = LIST.test(entry) && compounds(entry).length === 1 && simples(entry).length === 1;
    const bare = full && at === 0 && (isPlain(entry) || nested);
    return before + (bare ? entry : `:${full ? 'is' : 'where'}(${entry})`) + tail;
  });
  // One entry alone is what we want already, unless it lost its brackets.
  return forms.length === 1 && forms[0] === compound ? null : forms;
}

function openAt(selector, index) {
  const parts = compounds(selector);
  if (index < 0 || index >= parts.length) return null;
  const forms = openList(parts[index].text);
  if (!forms) return null;
  return forms.map(form => parts.map((part, i) => part.join + (i === index ? form : part.text)).join(''));
}

function openAll(selector, place) {
  const open = one => {
    const forms = openAt(one, place(one));
    return forms && forms.length <= MOST ? forms.flatMap(open) : [one];
  };
  const forms = open(selector);
  return forms.length <= MOST ? forms : [selector];
}

const last = selector => compounds(selector).length - 1;

// The selectors that mean the same as this one and are quick to refuse.
export function openSelector(selector) {
  if (!/:(is|where)\(/i.test(selector) || selector.includes('/*')) return [selector];
  const subjects = openAll(selector, last);
  return subjects.flatMap(one => {
    const parts = compounds(one);
    const subject = simples(parts[parts.length - 1].text);
    if (hasOwnName(subject) || subject.some(simple => LIST.test(simple))) return [one];
    return openAll(one, text => last(text) - 1);
  });
}

const GROUPS = /^@(media|supports|layer|container)\b/i;

// The style sheet with all selectors opened. Everything else stays byte for byte.
export function openSelectors(css) {
  let out = '';
  let from = 0; // Start of the current prelude
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === ';' || c === '}') {
      out += css.slice(from, i + 1);
      from = ++i;
      continue;
    }
    if (c !== '{') {
      i = skip(css, i);
      continue;
    }
    const raw = css.slice(from, i);
    const lead = /^(\s|\/\*[^]*?\*\/)*/.exec(raw)[0];
    const prelude = raw.slice(lead.length);
    if (GROUPS.test(prelude)) { // The rules in it are read like those outside.
      out += css.slice(from, i + 1);
      from = ++i;
      continue;
    }
    const end = blockEnd(css, i);
    if (prelude.startsWith('@')) out += css.slice(from, end);
    else out += lead + rewrite(prelude) + css.slice(i, end);
    from = i = end;
  }
  return out + css.slice(from);
}

function blockEnd(css, at) {
  let depth = 0;
  for (let i = at; i < css.length;) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return i + 1;
    i = skip(css, i);
  }
  throw new Error(`A block is not closed: ${css.slice(at, at + 80)}`);
}

function rewrite(prelude) {
  const list = splitList(prelude);
  const opened = list.map(openSelector);
  if (opened.every((forms, i) => forms.length === 1 && forms[0] === list[i])) return prelude;
  return [...new Set(opened.flat())].join(',\n') + /\s*$/.exec(prelude)[0];
}
