'use strict';
/* =====================================================================
   PyViz — animated Python visualizer (reel style)
   1. helpers          5. captions (what just happened, in words)
   2. editor           6. scene builder (layout of every data structure)
   3. preprocess       7. stage (sprite renderer + tween engine)
   4. formatting       8. player / HUD / UI
   ===================================================================== */

// ------------------------------------------------------------------ 1. helpers
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const isRef = v => v !== null && typeof v === 'object' && 'r' in v;
const isInt = v => typeof v === 'number' && Number.isInteger(v);
const last = a => a[a.length - 1];
const CHW = 9;                 // approx width of one monospace char at 15px
const hashStr = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const vk = v => JSON.stringify(v);
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const indentOf = s => (s || '').match(/^\s*/)[0].length;

const C = { khaki: '#d6d87a', blue: '#6aa5f0', orange: '#e39a5e', pink: '#e08ab8', green: '#79d18c', purple: '#b39ddb', teal: '#5ec8c0' };
const PALETTE = [C.khaki, C.blue, C.orange, C.pink, C.green, C.purple, C.teal];
const NAME_COLORS = {
  i: C.khaki, l: C.khaki, lo: C.khaki, low: C.khaki, left: C.khaki, slow: C.khaki, start: C.khaki, cur: C.khaki, curr: C.khaki,
  node: C.khaki, c: C.khaki, n: C.khaki, x: C.khaki, num: C.khaki, root: C.khaki, a: C.khaki, ch: C.khaki,
  j: C.blue, r: C.blue, hi: C.blue, high: C.blue, right: C.blue, fast: C.blue, end: C.blue, nei: C.blue, b: C.blue,
  mid: C.orange, nxt: C.orange, next: C.orange, k: C.pink, prev: C.purple, head: C.green, tail: C.pink, dummy: '#9a9a9a',
};
const colorFor = name => NAME_COLORS[name] || PALETTE[hashStr(name) % PALETTE.length];

const FALLBACK_PTRS = new Set(['i', 'j', 'l', 'r', 'lo', 'hi', 'low', 'high', 'mid', 'left', 'right', 'start',
  'end', 'slow', 'fast', 'p', 'q', 'p1', 'p2', 'ptr', 'idx', 'index', 'pos', 'write', 'read', 'w', 'begin', 'first', 'last']);
const STRONG_PTRS = new Set(['l', 'r', 'lo', 'hi', 'low', 'high', 'mid', 'left', 'right', 'slow', 'fast']);
const RANGE_PAIRS = [['l', 'r'], ['left', 'right'], ['lo', 'hi'], ['low', 'high'], ['start', 'end'], ['begin', 'end']];
const LISTLIKE = new Set(['list', 'tuple', 'deque']);

// ------------------------------------------------------------------ 2. editor
const KW = new Set(('False None True and as assert async await break class continue def del elif else except finally for ' +
  'from global if import in is lambda nonlocal not or pass raise return try while with yield match case').split(' '));
const CONSTS = new Set(['True', 'False', 'None']);
const BI = new Set(('print len range enumerate zip map filter sorted reversed sum min max abs int str float list dict set ' +
  'tuple bool any all isinstance ord chr divmod pow round iter next super type hash id object deque defaultdict Counter ' +
  'heapq bisect math OrderedDict inf List Optional Dict Set Tuple ListNode TreeNode').split(' '));

function highlight(code) {
  const re = /(#[^\n]*)|((?:\b[rRbBfFuU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(\b(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?j?)\b)|([A-Za-z_]\w*)|(@[A-Za-z_][\w.]*)/g;
  let out = '', lastI = 0, m, prevWord = '';
  while ((m = re.exec(code))) {
    out += esc(code.slice(lastI, m.index));
    const t = m[0];
    if (m[1]) out += `<span class="tk-com">${esc(t)}</span>`;
    else if (m[2]) out += `<span class="tk-str">${esc(t)}</span>`;
    else if (m[3]) out += `<span class="tk-num">${t}</span>`;
    else if (m[4]) {
      let cls = '';
      if (CONSTS.has(t)) cls = 'tk-const';
      else if (KW.has(t)) cls = 'tk-kw';
      else if (prevWord === 'def' || prevWord === 'class') cls = 'tk-def';
      else if (t === 'self') cls = 'tk-self';
      else if (BI.has(t)) cls = 'tk-bi';
      else if (code[re.lastIndex] === '(') cls = 'tk-call';
      out += cls ? `<span class="${cls}">${t}</span>` : t;
      prevWord = t; lastI = re.lastIndex; continue;
    } else if (m[5]) out += `<span class="tk-dec">${esc(t)}</span>`;
    prevWord = ''; lastI = re.lastIndex;
  }
  return out + esc(code.slice(lastI));
}

// ---- other languages: C++ / Java / JavaScript (shown next to the Python run)
const LANGS = {
  py: { name: 'Python', ext: 'py' },
  java: { name: 'Java', ext: 'java' },
  cpp: { name: 'C++', ext: 'cpp' },
  js: { name: 'JavaScript', ext: 'js' },
};
const words = s => new Set(s.split(/\s+/));
const CKW = {
  java: words('abstract boolean break byte case catch char class continue default do double else enum extends final finally float for if implements import instanceof int interface long new package private protected public return short static super switch this throw throws try void while var'),
  cpp: words('auto bool break case catch char class const continue default delete do double else enum float for if int long namespace new private protected public return short signed sizeof static struct switch template this throw try typedef typename unsigned using virtual void while include'),
  js: words('async await break case catch class const continue default delete do else export extends finally for function if import in instanceof let new of return static super switch this throw try typeof var void while yield'),
};
const CCONST = words('true false null nullptr undefined NaN Infinity None');
const CBI = {
  java: words('String Integer Long Character Boolean List ArrayList LinkedList Map HashMap TreeMap Set HashSet Deque ArrayDeque Queue PriorityQueue Stack Arrays Collections Math System StringBuilder ListNode TreeNode Node Trie TrieNode Solution'),
  cpp: words('std vector string unordered_map unordered_set map set queue deque stack priority_queue pair tuple greater less cout endl max min abs swap sort reverse to_string INT_MAX INT_MIN LLONG_MAX ListNode TreeNode Node Trie TrieNode Solution'),
  js: words('Math Map Set Array Object console JSON Number String BigInt ListNode TreeNode Node Trie TrieNode Solution'),
};
function highlightC(code, lang) {
  const kw = CKW[lang] || CKW.java, bi = CBI[lang] || CBI.java;
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(#\s*include[^\n]*)|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`(?:\\.|[^`\\])*`?)|(\b(?:0[xXbB][\da-fA-F_]+|\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?[LlfF]?)\b)|([A-Za-z_$][\w$]*)|(@[A-Za-z_][\w.]*)/g;
  let out = '', lastI = 0, m, prevWord = '';
  while ((m = re.exec(code))) {
    out += esc(code.slice(lastI, m.index));
    const t = m[0];
    if (m[1]) out += `<span class="tk-com">${esc(t)}</span>`;
    else if (m[2]) out += `<span class="tk-dec">${esc(t)}</span>`;
    else if (m[3]) out += `<span class="tk-str">${esc(t)}</span>`;
    else if (m[4]) out += `<span class="tk-num">${t}</span>`;
    else if (m[5]) {
      let cls = '';
      if (CCONST.has(t)) cls = 'tk-const';
      else if (kw.has(t)) cls = 'tk-kw';
      else if (prevWord === 'class' || prevWord === 'function' || prevWord === 'struct') cls = 'tk-def';
      else if (t === 'this') cls = 'tk-self';
      else if (bi.has(t)) cls = 'tk-bi';
      else if (code[re.lastIndex] === '(') cls = 'tk-call';
      out += cls ? `<span class="${cls}">${t}</span>` : t;
      prevWord = t; lastI = re.lastIndex; continue;
    } else if (m[6]) out += `<span class="tk-dec">${esc(t)}</span>`;
    prevWord = ''; lastI = re.lastIndex;
  }
  return out + esc(code.slice(lastI));
}
const highlightFor = (lang, code) => lang && lang !== 'py' ? highlightC(code, lang) : highlight(code);

/* Match each line of a converted program to the Python line it came from.
   Both versions keep the same names and order, so a monotonic alignment on shared words works well. */
const ALIGN_SKIP = words('def class int long double float bool boolean char string auto const let var function new public private ' +
  'protected static void final std vector list arraylist linkedlist map hashmap treemap set hashset unorderedmap unorderedset pair ' +
  'integer character deque arraydeque queue priorityqueue stack this self of in is not and or java util import from ' +
  'include using namespace struct override nonlocal global typename template greater less');
const ALIGN_SYN = { length: 'len', size: 'len', len: 'len', append: 'push', pushback: 'push', push: 'push', add: 'push', offer: 'push',
  addlast: 'push', true: 'true', false: 'false', none: 'null', null: 'null', nullptr: 'null', undefined: 'null', println: 'print',
  print: 'print', log: 'print', cout: 'print', out: '', system: '', console: '', elif: 'if', popleft: 'pop', pollfirst: 'pop',
  poll: 'pop', shift: 'pop', popfront: 'pop', popback: 'pop', dequeue: 'pop', heappop: 'pop', heappush: 'push', enqueue: 'push',
  front: '', back: '', top: '', peek: '', get: '', put: '', getordefault: '', set: '', has: 'in', containskey: 'in', contains: 'in', count: 'in',
  heapq: '', collections: '', defaultdict: '', math: '', inf: 'inf', infinity: 'inf',
  maxvalue: 'inf', intmax: 'inf', minvalue: 'ninf', intmin: 'ninf', remove: 'pop', removelast: 'pop', insert: 'push' };
function alignTokens(line) {
  const toks = [];
  for (const raw of line.replace(/(\/\/|#(?!\s*include)).*$/, '').match(/[A-Za-z_]\w*|\d+/g) || []) {
    let t = raw.toLowerCase().replace(/_/g, '');   // insert_at_head == insertAtHead
    if (t in ALIGN_SYN) t = ALIGN_SYN[t];
    if (!t || ALIGN_SKIP.has(t)) continue;
    toks.push(t);
  }
  return toks;
}
function alignCat(line, isPy) {
  const s = line.trim().replace(/^}\s*/, '');
  let m = s.match(/^(return|if|elif|else|for|while|break|continue|class|def|print|console\.log|System\.out|cout|try|except|catch)\b/);
  if (m) {
    const k = m[1];
    if (k === 'elif' || /^else\s+if\b/.test(s)) return 'elif';
    if (k === 'console.log' || k === 'System.out' || k === 'cout') return 'print';
    if (k === 'except') return 'catch';
    return k;
  }
  if (!isPy && /\)\s*(const\s*)?\{\s*$/.test(s) && !/^(if|for|while|switch|else)\b/.test(s)) return 'def';
  if (!isPy && /^(function\b|[\w<>,\s]+=\s*(\([^)]*\)|\w+)\s*=>)/.test(s)) return 'def';
  return '';
}
function alignScore(a, b) {
  if (!a.toks.length && !b.toks.length) return a.cat && a.cat === b.cat ? 0.6 : 0;
  const cnt = new Map();
  for (const t of a.toks) cnt.set(t, (cnt.get(t) || 0) + 1);
  let common = 0;
  for (const t of b.toks) { const c = cnt.get(t); if (c) { common++; cnt.set(t, c - 1); } }
  let s = 2 * common / (a.toks.length + b.toks.length || 1);
  if (a.cat || b.cat) s += a.cat === b.cat ? 0.45 : (a.cat && b.cat ? -0.5 : -0.1);
  return s;
}
function alignLines(pyCode, otherCode) {
  const prep = (code, isPy) => code.split('\n').map((text, i) => {
    const t = text.trim();
    const skip = !t || /^[{}()\[\];,]*$/.test(t) || (isPy ? t.startsWith('#') : /^(\/\/|\/\*|\*|#include|import |using |package )/.test(t));
    return { ln: i + 1, toks: alignTokens(text), cat: alignCat(text, isPy), skip };
  }).filter(x => !x.skip);
  const A = prep(pyCode, true), B = prep(otherCode, false);
  const n = A.length, m = B.length;
  const S = [], D = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  for (let i = 0; i < n; i++) { S.push(new Float32Array(m)); for (let j = 0; j < m; j++) S[i][j] = alignScore(A[i], B[j]); }
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    let best = Math.max(D[i + 1][j], D[i][j + 1]);
    if (S[i][j] > 0.2) best = Math.max(best, D[i + 1][j + 1] + S[i][j]);
    D[i][j] = best;
  }
  const toPy = new Map();     // other line -> python line
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (S[i][j] > 0.2 && Math.abs(D[i][j] - (D[i + 1][j + 1] + S[i][j])) < 1e-4) { toPy.set(B[j].ln, A[i].ln); i++; j++; }
    else if (Math.abs(D[i][j] - D[i + 1][j]) < 1e-4) i++;
    else j++;
  }
  // an unmatched line usually belongs to the Python line just before it (a, b = 0, 1 -> two declarations)
  let prevPy = null, prevIdx = -1;
  for (let k = 0; k < m; k++) {
    const ln = B[k].ln;
    if (toPy.has(ln)) { prevPy = toPy.get(ln); prevIdx = A.findIndex(a => a.ln === prevPy); continue; }
    if (prevIdx >= 0 && alignScore(A[prevIdx], B[k]) > 0.25) toPy.set(ln, prevPy);
  }
  const fromPy = new Map();   // python line -> first matching other line
  for (const [o, p] of [...toPy.entries()].sort((x, y) => x[0] - y[0])) if (!fromPy.has(p)) fromPy.set(p, o);
  return { toPy, fromPy };
}

class Editor {
  constructor() {
    this.ta = $('code'); this.hl = $('hl'); this.gutter = $('gutter'); this.wrap = $('codeWrap');
    this.layer = document.createElement('div');
    this.layer.style.cssText = 'position:absolute;left:0;right:0;top:0;z-index:0;pointer-events:none;will-change:transform';
    this.bars = { cur: $('curLine'), err: $('errLine') };
    for (const b of Object.values(this.bars)) this.layer.appendChild(b);
    this.wrap.prepend(this.layer);
    this.nLines = 0; this.lines = {}; this.lang = 'py';
    this.ta.addEventListener('input', () => { this.refresh(); this.onChange && this.onChange(); });
    this.ta.addEventListener('scroll', () => this.sync());
    this.ta.addEventListener('keydown', e => this.key(e));
    this.gutter.addEventListener('click', e => { const ln = +e.target.dataset.ln; if (ln && this.onGutter) this.onGutter(ln); });
  }
  get value() { return this.ta.value; }
  set value(v) { this.ta.value = v; this.refresh(); this.ta.scrollTop = 0; }
  get lh() { return 21; }
  refresh() {
    const v = this.ta.value;
    this.hl.innerHTML = highlightFor(this.lang, v) + '\n';
    const n = v.split('\n').length;
    if (n !== this.nLines) {
      let h = '';
      for (let i = 1; i <= n; i++) h += `<div data-ln="${i}">${i}</div>`;
      this.gutter.innerHTML = h; this.nLines = n;
      this.markGutter();
    }
    this.sync();
  }
  sync() {
    const t = this.ta.scrollTop, l = this.ta.scrollLeft;
    this.hl.style.transform = `translate(${-l}px,${-t}px)`;
    this.gutter.style.transform = `translateY(${-t}px)`;
    this.layer.style.transform = `translateY(${-t}px)`;
  }
  setLine(kind, line) {
    if (kind === 'next') { this.lines.next = line; this.markGutter(); return; }
    const bar = this.bars[kind];
    if (!line) { bar.classList.add('hidden'); this.lines[kind] = null; this.markGutter(); return; }
    const wasHidden = bar.classList.contains('hidden');
    if (wasHidden) bar.style.transition = 'none';
    bar.style.transform = `translateY(${14 + (line - 1) * this.lh}px)`;
    bar.classList.remove('hidden');
    if (wasHidden) { void bar.offsetWidth; bar.style.transition = ''; }
    this.lines[kind] = line; this.markGutter();
  }
  markGutter() {
    const c = this.lines.cur, n = this.lines.next;
    for (const d of this.gutter.children) {
      d.classList.toggle('on', +d.dataset.ln === c);
      d.classList.toggle('next', +d.dataset.ln === n && n !== c);
    }
  }
  reveal(line) {
    const lh = this.lh, top = 14 + (line - 1) * lh, ta = this.ta;
    if (top < ta.scrollTop + 10 || top + lh > ta.scrollTop + ta.clientHeight - 10)
      ta.scrollTo({ top: Math.max(0, top - ta.clientHeight / 3), behavior: 'smooth' });
  }
  insert(text) {
    const ta = this.ta;
    ta.focus();
    if (!document.execCommand('insertText', false, text)) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
      this.refresh(); this.onChange && this.onChange();
    }
  }
  key(e) {
    const ta = this.ta, v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); this.onRun && this.onRun(); return; }
    if (ta.readOnly) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (s === en && !e.shiftKey) { this.insert('    '); return; }
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      let le = v.indexOf('\n', en - (en > s && v[en - 1] === '\n' ? 1 : 0)); if (le < 0) le = v.length;
      const nb = v.slice(ls, le).split('\n').map(l => e.shiftKey ? l.replace(/^ {1,4}/, '') : '    ' + l).join('\n');
      ta.setSelectionRange(ls, le); this.insert(nb); ta.setSelectionRange(ls, ls + nb.length);
      return;
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      const line = v.slice(ls, s);
      let ind = line.match(/^\s*/)[0];
      if (/:\s*(#.*)?$/.test(line)) ind += '    ';
      else if (/^\s*(return|pass|break|continue|raise)\b/.test(line)) ind = ind.slice(0, Math.max(0, ind.length - 4));
      this.insert('\n' + ind); this.reveal(v.slice(0, s).split('\n').length + 1);
      return;
    }
    if (e.key === 'Backspace' && s === en) {
      const ls = v.lastIndexOf('\n', s - 1) + 1, before = v.slice(ls, s);
      if (before.length && /^ +$/.test(before) && before.length % 4 === 0) { e.preventDefault(); ta.setSelectionRange(s - 4, s); this.insert(''); }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '/') {
      e.preventDefault();
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      let le = v.indexOf('\n', en); if (le < 0) le = v.length;
      const block = v.slice(ls, le).split('\n');
      const allC = block.every(l => /^\s*#/.test(l) || !l.trim());
      const nb = block.map(l => !l.trim() ? l : allC ? l.replace(/^(\s*)# ?/, '$1') : l.replace(/^(\s*)/, '$1# ')).join('\n');
      ta.setSelectionRange(ls, le); this.insert(nb); ta.setSelectionRange(ls, ls + nb.length);
    }
  }
}

// ------------------------------------------------------------------ 3. source analysis + preprocessing
function analyzeSource(code) {
  const ptr = new Map(), memb = new Map(), pairs = [];
  const add = (m, p, a) => { if (!m.has(p)) m.set(p, new Set()); m.get(p).add(a); };
  const ID = '[A-Za-z_]\\w*';
  const IDX = `(${ID})\\s*(?:[+\\-*/%]\\s*[\\w.]+\\s*)?`;
  let re = new RegExp(`(${ID})\\s*\\[\\s*${IDX}\\]\\s*\\[\\s*${IDX}\\]`, 'g');
  for (const m of code.matchAll(re)) pairs.push([m[1], m[2], m[3]]);
  re = new RegExp(`(${ID})\\s*\\[\\s*${IDX}[\\]:]`, 'g');
  // d[x] marks x as a key of d, but d[a - b] does not (the key is a - b, not a)
  for (const m of code.matchAll(re)) { add(ptr, m[2], m[1]); if (!/[+\-*/%]/.test(m[0].slice(m[0].indexOf('[')))) add(memb, m[2], m[1]); }
  re = new RegExp(`(${ID})\\s*\\[[^\\]\\n:]*:\\s*${IDX}\\]`, 'g');
  for (const m of code.matchAll(re)) add(ptr, m[2], m[1]);
  re = new RegExp(`for\\s+(${ID})\\s+in\\s+range\\s*\\([^\\n]*?len\\s*\\(\\s*(${ID})\\s*\\)`, 'g');
  for (const m of code.matchAll(re)) add(ptr, m[1], m[2]);
  re = new RegExp(`for\\s+(${ID})\\s*,\\s*${ID}\\s+in\\s+enumerate\\s*\\(\\s*(${ID})`, 'g');
  for (const m of code.matchAll(re)) add(ptr, m[1], m[2]);
  // x in d / x not in d, where x is the whole left side (not the "b" of "a - b in d" or the "val" of "node.val in d")
  re = new RegExp(`(?<!\\bfor\\s+)(?<![+\\-*/%.\\]]\\s*)\\b(${ID})\\s+(?:not\\s+)?in\\s+(?:self\\.)?(${ID})\\b(?!\\s*\\()`, 'g');
  const inTest = new Map();
  for (const m of code.matchAll(re)) { add(memb, m[1], m[2]); add(inTest, m[1], m[2]); }
  re = new RegExp(`(${ID})\\.(?:add|remove|discard|get|pop|setdefault)\\(\\s*(${ID})\\s*[,)]`, 'g');
  for (const m of code.matchAll(re)) { add(memb, m[2], m[1]); if (m[0].includes('.get(')) add(inTest, m[2], m[1]); }
  const arrays = new Set();
  for (const s of ptr.values()) for (const a of s) arrays.add(a);
  for (const p of pairs) arrays.add(p[0]);
  // for x in container:  -> loop pointers
  const lines = code.split('\n'), loops = new Map();
  lines.forEach((ln, i) => {
    const m = ln.match(/^(\s*)for\s+([A-Za-z_]\w*)\s+in\s+(?:self\.)?([A-Za-z_]\w*)\s*:/);
    if (!m) return;
    const ind = m[1].length;
    let end = i + 1;
    for (let k = i + 1; k < lines.length; k++) {
      if (!lines[k].trim()) continue;
      if (indentOf(lines[k]) <= ind) break;
      end = k + 1;
    }
    loops.set(i + 1, { line: i + 1, var: m[2], iter: m[3], end });
    arrays.add(m[3]);
  });
  return { ptr, memb, inTest, pairs, arrays, loops };
}

function nodeValField(o) {
  for (const f of ['val', 'value', 'data', 'key', 'v', 'x', 'char', 'c']) if (o.f && f in o.f && !isRef(o.f[f])) return f;
  return null;
}
const isPtrField = x => x === null || isRef(x);
const TRIE_CHILD = ['children', 'child', 'kids', 'links', 'next', 'nodes'];
const TRIE_END = ['is_end', 'isEnd', 'end', 'is_word', 'isWord', 'word', 'terminal', 'is_leaf', 'isLeaf', 'eow', 'endOfWord', 'end_of_word', 'isEndOfWord', 'is_end_of_word'];
const TRIE_DICT_END = new Set(['end', '#', '$', '*', '_end', 'is_end', 'isEnd', 'END', '$end', 'is_word', 'isWord', '.', 'word', '_']);

/** children of a TrieNode-like object: [[char, childId], ...] or null */
function trieObjChildren(o, H) {
  if (!o || o.t !== 'obj') return null;
  for (const f of TRIE_CHILD) {
    const v = o.f[f];
    if (!isRef(v) || !H[v.r]) continue;
    const c = H[v.r];
    if (c.t === 'dict' && c.k.every(k => typeof k === 'string' && k.length <= 3) &&
        c.v.every(x => isRef(x) && H[x.r] && H[x.r].t === 'obj' && H[x.r].cls === o.cls))
      return { container: String(v.r), list: c.k.map((k, i) => [k, String(c.v[i].r)]) };
    if (c.t === 'list' && c.v.length === 26 && c.v.every(x => x === null || (isRef(x) && H[x.r] && H[x.r].cls === o.cls)))
      return { container: String(v.r), list: c.v.map((x, i) => x ? [String.fromCharCode(97 + i), String(x.r)] : null).filter(Boolean) };
  }
  return null;
}

/** Graph-node objects (Clone Graph style): a `neighbors` list of objects of the same class. */
const NEIGHBOR_FIELDS = ['neighbors', 'neighbours', 'adj', 'adjacent', 'edges'];
function graphNeighbors(o, H) {
  if (!o || o.t !== 'obj') return null;
  for (const f of NEIGHBOR_FIELDS) {
    const v = o.f[f];
    if (!isRef(v) || !H[v.r]) continue;
    const l = H[v.r];
    if (l.t === 'list' && l.v.every(x => isRef(x) && H[x.r] && H[x.r].t === 'obj' && H[x.r].cls === o.cls))
      return { container: String(v.r), ids: l.v.map(x => String(x.r)) };
  }
  return null;
}

function kindOf(o, H) {
  if (!o) return 'none';
  if (o._k) return o._k;
  let k = o.t;
  if (o.t === 'obj') {
    const f = o.f;
    if (graphNeighbors(o, H)) k = 'gnode';
    else if (trieObjChildren(o, H)) k = 'trie';
    else if (('left' in f && isPtrField(f.left)) || ('right' in f && isPtrField(f.right))) k = 'tree';
    else if ('next' in f && isPtrField(f.next)) k = 'll';
  } else if (o.t === 'list' && o.v.length) {
    const ok = o.v.every(x => {
      if (!isRef(x)) return false;
      const c = H[x.r];
      return c && c.t === 'list' && c.v.length <= 60 && c.v.every(y => !isRef(y));
    });
    if (ok) k = 'grid';
  }
  o._k = k;
  return k;
}

/** Give every list element a persistent identity so swaps/inserts animate as movement. */
function matchKeys(prev, vals, newKey) {
  if (!prev) return vals.map(newKey);
  const pv = prev.vals, pk = prev.keys;
  if (pv.length === vals.length && pv.every((x, i) => x === vals[i])) return pk.slice();
  const n = vals.length, keys = new Array(n), used = new Array(pv.length).fill(false);
  for (let i = 0; i < n && i < pv.length; i++) if (pv[i] === vals[i]) { keys[i] = pk[i]; used[i] = true; }
  const pool = new Map();
  pv.forEach((x, j) => { if (!used[j]) { if (!pool.has(x)) pool.set(x, []); pool.get(x).push(j); } });
  for (let i = 0; i < n; i++) {
    if (keys[i]) continue;
    const cands = pool.get(vals[i]);
    if (cands && cands.length) {
      let bi = 0;
      for (let c = 1; c < cands.length; c++) if (Math.abs(cands[c] - i) < Math.abs(cands[bi] - i)) bi = c;
      keys[i] = pk[cands[bi]]; cands.splice(bi, 1);
    } else keys[i] = newKey();
  }
  return keys;
}

/** Linked-list nodes keep their slot once placed, so rewiring animates arrows, not nodes. */
function layoutLLSticky(st, pos) {
  const H = st.heap;
  const nodes = Object.keys(H).filter(id => kindOf(H[id], H) === 'll');
  if (!nodes.length) return null;
  const isLL = id => H[id] && kindOf(H[id], H) === 'll';
  const nextOf = id => { const n = H[id].f.next; return isRef(n) && isLL(String(n.r)) ? String(n.r) : null; };
  const incoming = new Set(nodes.map(nextOf).filter(Boolean));
  const occ = new Map(), out = new Map();
  for (const id of nodes.slice().sort((a, b) => a - b)) {
    const p = pos.get(id);
    if (!p) continue;
    const k = p.r + ',' + p.c;
    if (occ.has(k)) { pos.delete(id); continue; }
    occ.set(k, id); out.set(id, p);
  }
  const rowEmpty = r => { for (const k of occ.keys()) if (+k.split(',')[0] === r) return false; return true; };
  const freeRow = () => { let r = 0; while (!rowEmpty(r)) r++; return r; };
  const place = (id, p) => { occ.set(p.r + ',' + p.c, id); out.set(id, p); pos.set(id, p); };
  const order = nodes.slice().sort((a, b) => (incoming.has(a) - incoming.has(b)) || (a - b));
  const seen = new Set();
  for (const h of order) {
    let prev = null, cur = h;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      if (!out.has(cur)) {
        if (prev) {
          const pp = out.get(prev);
          if (!occ.has(pp.r + ',' + (pp.c + 1))) place(cur, { r: pp.r, c: pp.c + 1 });
          else place(cur, { r: freeRow(), c: pp.c + 1 });
        } else place(cur, { r: freeRow(), c: 0 });
      }
      prev = cur; cur = nextOf(cur);
    }
  }
  // A node created on its own (alone in its row) and then linked next to another node slides into place:
  // after its predecessor (x.next = node) or in front of its successor (node.next = head).
  const rowCount = new Map();
  for (const p of out.values()) rowCount.set(p.r, (rowCount.get(p.r) || 0) + 1);
  const move = (id, np) => {
    const old = out.get(id);
    occ.delete(old.r + ',' + old.c);
    rowCount.set(old.r, rowCount.get(old.r) - 1);
    occ.set(np.r + ',' + np.c, id); out.set(id, np); pos.set(id, np);
    rowCount.set(np.r, (rowCount.get(np.r) || 0) + 1);
  };
  for (const id of nodes) {
    const nx = nextOf(id);
    if (!nx || nx === id) continue;
    const p = out.get(id), q = out.get(nx);
    if (!p || !q || p.r === q.r) continue;
    if (rowCount.get(q.r) === 1 && !occ.has(p.r + ',' + (p.c + 1))) move(nx, { r: p.r, c: p.c + 1 });
    else if (rowCount.get(p.r) === 1 && !occ.has(q.r + ',' + (q.c - 1))) move(id, { r: q.r, c: q.c - 1 });
  }
  return out;
}

function preprocess(res, code) {
  const steps = res.steps;
  const PM = analyzeSource(code);
  const firstSeen = new Map(), elemState = new Map(), llPos = new Map();
  const params = new Map();                 // frame id -> parameter names
  const loopState = new Map(), lastLine = new Map();
  let keyN = 0;
  const newKey = () => 'e' + (keyN++);
  steps.forEach((st, si) => {
    const H = st.heap;
    for (const id in H) if (!firstSeen.has(id)) firstSeen.set(id, si);
    for (const f of st.frames) for (const [n, v] of f.vars)
      if (typeof v === 'string' && PM.arrays.has(n) && !firstSeen.has('s:' + n)) firstSeen.set('s:' + n, si);
    const top = last(st.frames);
    if (st.ev === 'call' && !params.has(top.id)) params.set(top.id, st.args || top.vars.map(v => v[0]));
    st.keys = {};
    for (const id in H) {
      const o = H[id];
      if (!LISTLIKE.has(o.t)) continue;
      const vals = o.v.map(vk);
      const keys = matchKeys(elemState.get(id), vals, newKey);
      elemState.set(id, { vals, keys });
      st.keys[id] = keys;
    }
    st.ll = layoutLLSticky(st, llPos);
    // `for x in seq` → remember which index x came from
    const ls = loopState.get(top.id);
    st.loopPtrs = ls ? [...ls].map(([name, o]) => ({ name, iter: o.iter, idx: o.idx })) : [];
    if (st.ev === 'line') {
      const lp = PM.loops.get(st.line);
      if (lp) {
        const prevL = lastLine.get(top.id);
        const inBody = prevL != null && prevL > lp.line && prevL <= lp.end;
        if (!loopState.has(top.id)) loopState.set(top.id, new Map());
        const m = loopState.get(top.id), cur = m.get(lp.var);
        m.set(lp.var, { iter: lp.iter, idx: inBody && cur && cur.iter === lp.iter ? cur.idx + 1 : 0 });
      }
      lastLine.set(top.id, st.line);
    }
  });
  const hasCalls = steps.some(s => s.frames.length > 1);
  const bitwise = /[\w)\]]\s*(?:<<|>>|\^|&|\|)=?\s*[\w(]/.test(code.replace(/#.*$/gm, '').replace(/(["']).*?\1/g, ''));
  return { steps, PM, firstSeen, params, output: res.output || '', error: res.error, truncated: res.truncated, code, lines: code.split('\n'), hasCalls, bitwise };
}

// ------------------------------------------------------------------ 4. value formatting
function primText(v, quote) {
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return quote ? `'${v}'` : v;
  if ('n' in v) return v.n;
  if ('f' in v) return v.f;
  if ('fn' in v) return v.fn;
  return '?';
}
function primCls(v) {
  if (v === null || typeof v === 'boolean') return 'v-kw';
  if (typeof v === 'number') return 'v-num';
  if (typeof v === 'string') return 'v-str';
  if ('n' in v || 'f' in v) return 'v-num';
  if ('fn' in v) return 'v-fn';
  return 'v-ref';
}
function inlineText(v, H, depth = 0) {
  if (!isRef(v)) return primText(v, true);
  const o = H[v.r];
  if (!o) return '…';
  if (depth > 2) return '…';
  const items = arr => arr.map(x => inlineText(x, H, depth + 1));
  const more = o.len > (o.v ? o.v.length : 0) ? ', …' : '';
  switch (o.t) {
    case 'list': return '[' + items(o.v).join(', ') + more + ']';
    case 'deque': return 'deque([' + items(o.v).join(', ') + more + '])';
    case 'tuple': return '(' + items(o.v).join(', ') + (o.v.length === 1 ? ',' : '') + ')';
    case 'set': return o.v.length ? '{' + items(o.v).join(', ') + more + '}' : 'set()';
    case 'dict': return '{' + o.k.map((k, i) => inlineText(k, H, depth + 1) + ': ' + inlineText(o.v[i], H, depth + 1)).join(', ') + more + '}';
    case 'obj': {
      const vf = nodeValField(o);
      return vf ? `${o.cls}(${primText(o.f[vf], true)})` : o.cls;
    }
    default: return o.repr || o.cls;
  }
}
const frameById = (st, id) => st.frames.find(f => f.id === id);
function varOf(st, fid, name) {
  const f = frameById(st, fid);
  const hit = f && f.vars.find(v => v[0] === name);
  if (hit) return { v: hit[1] };
  const g = st.frames[0].vars.find(v => v[0] === name);
  return g ? { v: g[1] } : null;
}

// ------------------------------------------------------------------ 5. captions
const pretty = s => s.replace(/ - /g, ' − ').replace(/ \* /g, ' × ').replace(/ != /g, ' ≠ ').replace(/ <= /g, ' ≤ ').replace(/ >= /g, ' ≥ ');

function parseLit(t) {
  if (/^-?\d+$/.test(t)) return +t;
  if (/^'([^']*)'$/.test(t) || /^"([^"]*)"$/.test(t)) return t.slice(1, -1);
  if (/^[\d\s+\-*/%()]+$/.test(t)) {
    try {
      const floorDiv = t.includes('//');
      const v = Function('"use strict";return (' + t.replace(/\/\//g, '/') + ')')();
      if (Number.isFinite(v)) return floorDiv ? Math.floor(v) : v;
    } catch (e) { /* ignore */ }
  }
  return undefined;
}

/** Replace variables in an expression with their values (as of `st`), e.g. "target - nums[i]" -> "14 - 9". */
function substExpr(expr, st, fid) {
  const f = frameById(st, fid);
  if (!f) return expr;
  const H = st.heap;
  const vars = new Map(st.frames[0].vars);
  for (const [n, v] of f.vars) vars.set(n, v);
  try {
    const parts = expr.split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/);
    for (let p = 0; p < parts.length; p += 2) {
      let s = parts[p];
      s = s.replace(/\blen\(\s*([A-Za-z_]\w*)\s*\)/g, (m, n) => {
        const v = vars.get(n);
        if (isRef(v) && H[v.r] && 'len' in H[v.r]) return String(H[v.r].len);
        if (typeof v === 'string') return String(v.length);
        return m;
      });
      s = s.replace(/\b([A-Za-z_]\w*)\.([A-Za-z_]\w*)\b(?!\s*\()/g, (m, n, a) => {
        const v = vars.get(n);
        if (isRef(v) && H[v.r] && H[v.r].t === 'obj' && a in H[v.r].f) return inlineText(H[v.r].f[a], H);
        return m;
      });
      s = s.replace(/(^|[^.\w'])([A-Za-z_]\w*)\b(?!\s*[(\[])/g, (m, pre, n) => {
        if (KW.has(n)) return m;
        const v = vars.get(n);
        if (v === undefined || isRef(v) || (v && typeof v === 'object' && 'fn' in v)) return m;
        return pre + primText(v, true);
      });
      parts[p] = s;
    }
    let out = parts.join('');
    for (let it = 0; it < 3; it++) {
      const nx = out.replace(/\b([A-Za-z_]\w*)\[([^\[\]]+)\]/g, (m, n, idx) => {
        const v = vars.get(n);
        const key = parseLit(idx.trim());
        if (key === undefined) return m;
        if (typeof v === 'string' && typeof key === 'number') {
          const k = key < 0 ? v.length + key : key;
          return k >= 0 && k < v.length ? `'${v[k]}'` : m;
        }
        const o = isRef(v) ? H[v.r] : null;
        if (!o) return m;
        if (LISTLIKE.has(o.t) && typeof key === 'number') {
          const k = key < 0 ? o.len + key : key;
          return k >= 0 && k < o.v.length && !isRef(o.v[k]) ? inlineText(o.v[k], H) : m;
        }
        if (o.t === 'dict') {
          const ki = o.k.findIndex(x => vk(x) === vk(key));
          return ki >= 0 && !isRef(o.v[ki]) ? inlineText(o.v[ki], H) : m;
        }
        return m;
      });
      if (nx === out) break;
      out = nx;
    }
    return out;
  } catch (e) { return expr; }
}

/** a[b[i]] -> a[12]: substitute everything inside the outermost brackets of an assignment target */
function substTarget(lhs, st, fid) {
  let out = '', depth = 0, buf = '';
  for (const ch of lhs) {
    if (ch === '[') { if (depth === 0) { out += '['; buf = ''; } else buf += ch; depth++; continue; }
    if (ch === ']') { depth--; if (depth === 0) { out += substExpr(buf, st, fid) + ']'; continue; } buf += ch; continue; }
    if (depth > 0) buf += ch; else out += ch;
  }
  return out;
}

function containerName(st, id) {
  for (let fi = st.frames.length - 1; fi >= 0; fi--)
    for (const [n, v] of st.frames[fi].vars) if (isRef(v) && String(v.r) === id) return n;
  for (const pid in st.heap) {                       // one level up: grid[r], self.stack…
    const p = st.heap[pid];
    let idx = -1, field = null;
    if (LISTLIKE.has(p.t)) idx = p.v.findIndex(x => isRef(x) && String(x.r) === id);
    else if (p.t === 'obj') field = Object.keys(p.f).find(k => isRef(p.f[k]) && String(p.f[k].r) === id) || null;
    else if (p.t === 'dict') { const i = p.v.findIndex(x => isRef(x) && String(x.r) === id); if (i >= 0) field = '[' + inlineText(p.k[i], st.heap) + ']'; }
    if (idx < 0 && !field) continue;
    let pn = null;
    for (let fi = st.frames.length - 1; fi >= 0 && !pn; fi--) for (const [n, v] of st.frames[fi].vars) if (isRef(v) && String(v.r) === pid) { pn = n; break; }
    if (!pn) continue;
    return idx >= 0 ? `${pn}[${idx}]` : field.startsWith('[') ? pn + field : `${pn}.${field}`;
  }
  return null;
}

/** Human readable list of what changed in the heap between two steps. */
function mutations(pv, st) {
  const out = [];
  const H = st.heap, PH = pv.heap;
  for (const id in H) {
    const a = PH[id], b = H[id];
    if (!a || a.t !== b.t) continue;
    const T = v => inlineText(v, H), TP = v => inlineText(v, PH);
    if (LISTLIKE.has(b.t)) {
      const av = a.v.map(vk), bv = b.v.map(vk);
      if (av.length === bv.length && av.every((x, i) => x === bv[i])) continue;
      const nm = containerName(st, id) || b.cls;
      const isHeap = /heap|pq/i.test(nm), isStack = /stack|stk|^st$/i.test(nm);
      if (bv.length === av.length + 1) {
        if (isHeap) {
          const cnt = new Map(); av.forEach(x => cnt.set(x, (cnt.get(x) || 0) + 1));
          const k = bv.findIndex(x => { const c = cnt.get(x) || 0; if (c) { cnt.set(x, c - 1); return false; } return true; });
          out.push(`push ${k >= 0 ? T(b.v[k]) : ''} into the heap`);
        } else if (av.every((x, i) => x === bv[i])) out.push(`${isStack ? 'push' : 'append'} ${T(last(b.v))}${isStack ? ' onto ' : ' to '}${nm}`);
        else if (av.every((x, i) => x === bv[i + 1])) out.push(`add ${T(b.v[0])} to the front of ${nm}`);
        else {
          const cnt = new Map(); av.forEach(x => cnt.set(x, (cnt.get(x) || 0) + 1));
          const k = bv.findIndex(x => { const c = cnt.get(x) || 0; if (c) { cnt.set(x, c - 1); return false; } return true; });
          out.push(`push ${k >= 0 ? T(b.v[k]) : ''} into ${nm}`);
        }
      } else if (bv.length === av.length - 1) {
        if (!isHeap && bv.every((x, i) => x === av[i])) out.push(`pop ${TP(last(a.v))} from ${nm}`);
        else if (bv.every((x, i) => x === av[i + 1])) out.push(`${b.t === 'deque' ? 'popleft' : 'remove'} ${TP(a.v[0])} from ${nm}`);
        else out.push(isHeap ? `pop ${TP(a.v[0])} (the smallest) from ${nm}` : `remove an item from ${nm}`);
      } else if (bv.length === av.length) {
        const d = []; av.forEach((x, i) => { if (x !== bv[i]) d.push(i); });
        if (d.length === 2 && av[d[0]] === bv[d[1]] && av[d[1]] === bv[d[0]]) out.push({ swap: true, text: `swap ${nm}[${d[0]}] ↔ ${nm}[${d[1]}]`, sub: `${T(b.v[d[1]])} ↔ ${T(b.v[d[0]])}` });
        else d.slice(0, 2).forEach(k => out.push(`${nm}[${k}] = ${T(b.v[k])}`));
      } else out.push(`${nm} now has ${b.len} items`);
    } else if (b.t === 'dict') {
      const nm = containerName(st, id) || b.cls;
      const am = new Map(a.k.map((k, i) => [vk(k), a.v[i]]));
      const bm = new Map(b.k.map((k, i) => [vk(k), b.v[i]]));
      b.k.forEach((k, i) => {
        const key = vk(k);
        if (!am.has(key)) {
          const vv = b.v[i];
          if (isRef(vv) && H[vv.r] && H[vv.r].t === 'dict' && !H[vv.r].k.length) out.push(`new node ${T(k)}`);
          else if (isRef(vv) && H[vv.r] && LISTLIKE.has(H[vv.r].t)) out.push(`new key ${T(k)} in ${nm}`);
          else out.push(`store ${T(k)} → ${T(vv)}`);
        } else if (vk(am.get(key)) !== vk(b.v[i]))
          out.push(`${nm}[${T(k)}]: ${TP(am.get(key))} → ${T(b.v[i])}`);
      });
      a.k.forEach(k => { if (!bm.has(vk(k))) out.push(`delete ${TP(k)} from ${nm}`); });
    } else if (b.t === 'set') {
      const nm = containerName(st, id) || b.cls;
      const as = new Set(a.v.map(vk)), bs = new Set(b.v.map(vk));
      b.v.forEach(x => { if (!as.has(vk(x))) out.push(`add ${T(x)} to ${nm}`); });
      a.v.forEach(x => { if (!bs.has(vk(x))) out.push(`remove ${TP(x)} from ${nm}`); });
    } else if (b.t === 'obj') {
      for (const f in b.f) if (vk(b.f[f]) !== vk(a.f[f])) {
        const nm = containerName(st, id) || b.cls;
        out.push(`${nm}.${f} → ${T(b.f[f])}`);
      }
    }
    if (out.length > 4) break;
  }
  return out;
}

/** Caption for step i: what the line that just ran did. {big (html), small, err} */
function describe(T, i) {
  const st = T.steps[i];
  const lastStep = i === T.steps.length - 1;
  const top = last(st.frames);
  const fnName = f => f.name === 'Global' ? 'main code' : f.name + '()';
  const argText = (s, f) => {
    const pn = T.params.get(f.id);
    return f.vars.filter(([n]) => n !== 'self' && (!pn || pn.includes(n))).slice(0, 4).map(([, v]) => trunc(inlineText(v, s.heap), 22)).join(', ');
  };
  const res = s => `<span class="res">${esc(s)}</span>`;
  let out;
  if (i === 0) out = { big: '', small: 'press ▶ to start' };
  else {
    const pv = T.steps[i - 1], ptop = last(pv.frames);
    if (st.ev === 'call') out = { big: esc(`${top.name}(${argText(st, top)})`), small: `call ${top.name}()` };
    else if (st.ev === 'return') out = { big: 'return ' + res(trunc(inlineText(st.ret, st.heap), 60)), small: `${fnName(top)} is done` };
    else if (st.ev === 'exception') out = { big: esc(st.exc || 'exception'), small: 'exception raised', err: true };
    else if (pv.ev === 'return') out = { big: esc(`${ptop.name}() → `) + res(trunc(inlineText(pv.ret, pv.heap), 50)), small: `back in ${fnName(top)}` };
    else if (pv.ev === 'call') out = { big: esc(`${ptop.name}(${argText(pv, ptop)})`), small: 'start running the function' };
    else out = describeLine(T, pv, st, ptop);
  }
  if (lastStep && T.error) out = { big: esc(T.error.msg), small: viewLine(T.error.line) ? `error on line ${viewLine(T.error.line)}` : 'error', err: true };
  else if (lastStep && !out.err) out.small = (out.small ? out.small + ' · ' : '') + 'finished';
  return out;
}

function describeLine(T, pv, st, ptop) {
  const fid = ptop.id;
  const raw = (T.lines[pv.line - 1] || '').replace(/\s+#.*$/, '');
  const src = raw.trim();
  const sameFrame = last(st.frames).id === fid;
  const res = s => `<span class="res">${esc(s)}</span>`;
  const muts = mutations(pv, st);
  const mutText = muts.map(m => typeof m === 'string' ? m : m.text).slice(0, 3).join(' · ');
  const newVal = n => { const r = varOf(st, fid, n); return r ? trunc(inlineText(r.v, st.heap), 40) : '?'; };
  const oldVal = n => { const r = varOf(pv, fid, n); return r ? trunc(inlineText(r.v, pv.heap), 40) : '?'; };
  // the next line is inside this statement's own body: deeper, with no else:/elif/other line at this
  // indent in between (otherwise the condition was false and we jumped into the else branch)
  const ownBody = () => {
    const ind = indentOf(raw);
    if (indentOf(T.lines[st.line - 1]) <= ind) return false;
    for (let k = pv.line; k < st.line - 1; k++) {
      const t = (T.lines[k] || '').trim();
      if (t && !t.startsWith('#') && indentOf(T.lines[k]) <= ind) return false;
    }
    return true;
  };
  const entered = sameFrame && ((st.line > pv.line && ownBody()) || st.line === pv.line);

  let m = src.match(/^(if|elif|while)\s+(.+?):\s*(.*)$/);
  if (m) {
    const s = pretty(substExpr(m[2], pv, fid));
    if (!sameFrame) return { big: esc(s), small: mutText };
    const ok = entered;
    const big = esc(s) + `  → <span class="${ok ? 't' : 'f'}">${ok ? 'True' : 'False'}</span>`;
    let falseTo = 'skip it';
    if (!ok && sameFrame && st.line > pv.line) {
      const ind = indentOf(raw), at = k => (T.lines[k] || '');
      if (/^elif\b/.test(at(st.line - 1).trim()) && indentOf(at(st.line - 1)) === ind) falseTo = 'check the elif';
      else for (let k = pv.line; k < st.line - 1; k++) if (/^else\s*:/.test(at(k).trim()) && indentOf(at(k)) === ind) { falseTo = 'go to else'; break; }
    }
    const small = m[1] === 'while' ? (ok ? 'condition holds: run the loop body' : 'condition is false: leave the loop')
      : (ok ? 'condition holds: go inside' : 'condition is false: ' + falseTo);
    return { big, small: mutText || small };
  }
  m = src.match(/^for\s+(.+?)\s+in\s+(.+?):\s*(.*)$/);
  if (m) {
    const vars = m[1].replace(/[()]/g, '').split(',').map(s => s.trim()).filter(Boolean);
    if (entered) return { big: vars.map(v => `${esc(v)} = ${res(newVal(v))}`).join(',  '), small: mutText || `next item of ${trunc(m[2], 30)}` };
    return { big: esc(`for ${m[1]} in ${m[2]}`), small: 'nothing left: loop done' };
  }
  m = src.match(/^([A-Za-z_][\w.\[\]'" ,+\-*]*?)\s*(\+=|-=|\*\*=|\*=|\/\/=|\/=|%=|\|=|&=|\^=|>>=|<<=|=)(?!=)\s*(.+)$/);
  if (m && !/^(return|print|yield|assert|del|raise|import|from)\b/.test(src) && !/\(/.test(m[1])) {
    const lhs = m[1].trim(), op = m[2], rhs = m[3].trim();
    const swap = muts.find(x => typeof x === 'object' && x.swap);
    if (swap) return { big: esc(swap.text), small: swap.sub };
    const rhsS = pretty(substExpr(rhs, pv, fid));
    const names = lhs.split(',').map(s => s.trim());
    if (op !== '=' && /^\w+$/.test(lhs))
      return { big: `${esc(lhs)} = ${esc(oldVal(lhs))} ${esc(op.slice(0, -1).replace('-', '−').replace('*', '×'))} ${esc(rhsS)} = ${res(newVal(lhs))}`, small: mutText };
    if (names.every(n => /^\w+$/.test(n))) {
      if (names.length === 1) {
        const r = varOf(st, fid, lhs);
        if (r && isRef(r.v)) {
          // containers stay symbolic:  node = node['t']  /  seen = {}
          const literal = /^[\[\]{}()]+$|^(set|deque|dict|list)\(\)$/.test(rhs);
          const big = literal ? `${esc(lhs)} = ${res(trunc(inlineText(r.v, st.heap), 40))}` : `${esc(lhs)} = ${esc(trunc(rhsS, 46))}`;
          return { big, small: mutText || (rhs.includes('[') ? `${lhs} moves to ${trunc(rhsS, 30)}` : '') };
        }
        const nv = newVal(lhs);
        const plain = rhsS.replace(/\s/g, '') === nv.replace(/\s/g, '') || /^[\[\]{}()]+$|^set\(\)$|^deque\(\)$/.test(rhs);
        const big = plain ? `${esc(lhs)} = ${res(nv)}` : `${esc(lhs)} = ${esc(trunc(rhsS, 46))} = ${res(nv)}`;
        return { big, small: mutText };
      }
      return { big: names.map(n => `${esc(n)} = ${res(newVal(n))}`).join(',  '), small: mutText };
    }
    const target = substTarget(lhs, pv, fid);
    return { big: `${esc(target)} = ${res(trunc(rhsS, 40))}`, small: mutText };
  }
  if (/^(break|continue|pass)$/.test(src)) return { big: esc(src), small: src === 'break' ? 'leave the loop' : src === 'continue' ? 'skip to the next iteration' : '' };
  if (/^(def|class)\s/.test(src)) return { big: esc(src.replace(/:$/, '')), small: 'define it (runs when called)' };
  if (/^(import|from)\s/.test(src)) return { big: esc(src), small: 'import' };
  return { big: esc(pretty(trunc(substExpr(src, pv, fid), 70))), small: mutText };
}

// ------------------------------------------------------------------ 6. scene builder
const PAD = 28, TOP = 118, BOTTOM = 150, BLOCK_GAP = 46;

class Scene {
  constructor() { this.nodes = []; this.arrows = []; this.w = 0; this.h = 0; }
  add(n) { this.nodes.push(n); return n; }
  arrow(a) { this.arrows.push(a); }
  measure() {
    let w = 0, h = 0;
    for (const n of this.nodes) { w = Math.max(w, n.x + n.w); h = Math.max(h, n.y + n.h); }
    this.w = w + PAD; this.h = h + BOTTOM;
  }
}

function buildScene(T, si, viewW, TOPY = TOP) {
  const st = T.steps[si], H = st.heap, PM = T.PM, frames = st.frames;
  const prev = si > 0 ? T.steps[si - 1] : null;
  const PH = prev ? prev.heap : {};
  const S = new Scene();
  const top = last(frames);
  const K = id => kindOf(H[id], H);

  // ---- names: which variables point at which heap object
  const names = new Map();
  const addName = (id, label, simple, rank, glob) => {
    id = String(id);
    if (!names.has(id)) names.set(id, []);
    const l = names.get(id);
    const ex = l.find(x => x.label === label);
    if (ex) { ex.rank = Math.min(ex.rank, rank); ex.glob = ex.glob || glob; }
    else l.push({ label, simple, rank, glob });
  };
  frames.forEach((f, fi) => {
    const rank = frames.length - 1 - fi;
    for (const [n, v] of f.vars) if (isRef(v)) addName(v.r, n, n, rank, fi === 0);
  });
  for (const [id, l] of [...names.entries()]) {
    const o = H[id];
    if (o && K(id) === 'obj') {
      l.sort((a, b) => a.rank - b.rank);
      for (const [fn, fv] of Object.entries(o.f)) if (isRef(fv)) addName(fv.r, l[0].label + '.' + fn, fn, l[0].rank, l[0].glob);
    }
  }
  for (const l of names.values()) l.sort((a, b) => a.rank - b.rank);
  const simpleNames = id => (names.get(String(id)) || []).map(n => n.simple);

  const topVals = new Map(top ? top.vars : []);
  const topInts = new Map([...topVals].filter(([n, v]) => isInt(v) && n !== '_'));
  for (const l of names.values()) for (const n of l) n.vis = n.rank === 0 || (n.glob && !topVals.has(n.label.split('.')[0]));

  // ---- classify: absorbed objects are drawn inside something else
  const absorbed = new Set(), graphs = new Map();
  const GRAPH_NAME = /^(graph|adj|adj_?list|adjacency|g|neighbors|nbrs)$/i;
  for (const id in H) {
    const o = H[id], k = K(id);
    if (k === 'grid') for (const x of o.v) absorbed.add(String(x.r));
    if (k === 'trie') { const tc = trieObjChildren(o, H); if (tc) absorbed.add(tc.container); }
    if (k === 'gnode') { const gn = graphNeighbors(o, H); if (gn) absorbed.add(gn.container); }
    const ga = adjOf(id, H);
    if (ga) { graphs.set(id, ga); ga.absorb.forEach(a => absorbed.add(a)); }
  }
  /** adjacency structure: dict/list of neighbour lists, neighbours may be (node, weight) tuples */
  function adjOf(id, HH) {
    const o = HH[id];
    if (!o) return null;
    let pairs;
    if (o.t === 'dict' && o.v.length) pairs = o.k.map((k, i) => [k, o.v[i]]);
    else if (o.t === 'list' && o.v.length && simpleNames(id).some(n => GRAPH_NAME.test(n))) pairs = o.v.map((v, i) => [i, v]);
    else return null;
    if (pairs.some(([k]) => isRef(k))) return null;
    const keyset = new Set(pairs.map(([k]) => vk(k)));
    let total = 0, hits = 0;
    const entries = [], absorb = [];
    for (const [k, v] of pairs) {
      const c = isRef(v) ? HH[v.r] : null;
      if (!c || !(LISTLIKE.has(c.t) || c.t === 'set')) return null;
      const nbs = [];
      for (const x of c.v) {
        let r = null;
        if (!isRef(x)) r = [x, null];
        else {
          const t = HH[x.r];
          if (t && t.t === 'tuple' && t.v.length >= 1 && t.v.length <= 3 && t.v.every(y => !isRef(y))) { r = [t.v[0], t.v.length > 1 ? last(t.v) : null]; absorb.push(String(x.r)); }
        }
        if (!r) return null;
        nbs.push(r); total++;
        if (keyset.has(vk(r[0]))) hits++;
      }
      entries.push([k, nbs]);
      absorb.push(String(v.r));
    }
    const named = simpleNames(id).some(n => GRAPH_NAME.test(n));
    if (!(named || (total > 0 && hits / total >= 0.6))) return null;
    return { entries, absorb };
  }
  // dict-of-dicts tries:  {"t": {"r": {...}}}
  const trieDict = new Map();   // id -> {children:[[ch,id]], end}
  {
    const cand = new Set();
    for (const id in H) {
      const o = H[id];
      if (o.t !== 'dict' || graphs.has(id)) continue;
      if (o.k.every((k, i) => typeof k === 'string' && (TRIE_DICT_END.has(k) || (k.length <= 3 && isRef(o.v[i]) && H[o.v[i].r] && H[o.v[i].r].t === 'dict')))) cand.add(id);
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of [...cand]) {
        const o = H[id];
        const bad = o.k.some((k, i) => !TRIE_DICT_END.has(k) && !cand.has(String(o.v[i].r)));
        if (bad) { cand.delete(id); changed = true; }
      }
    }
    const child = new Set();
    for (const id of cand) { const o = H[id]; o.k.forEach((k, i) => { if (!TRIE_DICT_END.has(k)) child.add(String(o.v[i].r)); }); }
    const roots = [...cand].filter(id => !child.has(id) && H[id].k.some(k => !TRIE_DICT_END.has(k)));
    const walk = id => {
      if (trieDict.has(id)) return;
      const o = H[id];
      const ch = [];
      let end = false;
      o.k.forEach((k, i) => { if (TRIE_DICT_END.has(k)) end = end || !!o.v[i]; else ch.push([k, String(o.v[i].r)]); });
      trieDict.set(id, { children: ch, end });
      ch.forEach(([, c]) => walk(c));
    };
    roots.forEach(walk);
    for (const id of trieDict.keys()) absorbed.add(id);
  }
  const inlineable = (id, depth) => {
    const o = H[id];
    if (!o || names.has(String(id))) return false;
    if (!(LISTLIKE.has(o.t) || o.t === 'set')) return false;
    if (o.v.length > 8) return false;
    return o.v.every(x => !isRef(x) || ['tree', 'll', 'trie', 'gnode'].includes(K(x.r)) || (depth < 1 && inlineable(x.r, depth + 1)));
  };
  for (const id in H) if (!absorbed.has(id) && inlineable(id, 0)) absorbed.add(id);

  const targetKey = id => {
    id = String(id);
    const k = K(id);
    if (k === 'tree') return 'tn:' + id;
    if (k === 'gnode') return 'og:' + id;
    if (k === 'll') return 'ln:' + id;
    if (k === 'trie' || trieDict.has(id)) return 'tr:' + id;
    if (absorbed.has(id)) return null;
    return 'lbl:' + id;
  };
  const cellContent = v => {
    if (!isRef(v)) {
      let t = primText(v, false);
      if (t === '') t = "''";
      t = trunc(t, 18);
      return { html: `<span class="${primCls(v)}">${esc(t)}</span>`, len: t.length, ref: null };
    }
    const id = String(v.r), k = K(id);
    if (absorbed.has(id) && !['tree', 'll', 'trie', 'gnode'].includes(k) && !trieDict.has(id)) {
      const t = trunc(inlineText(v, H), 22);
      return { html: `<span class="v-ref">${esc(t)}</span>`, len: t.length, ref: null };
    }
    if (k === 'tree' || k === 'll' || k === 'gnode') {
      const o = H[id], vf = nodeValField(o);
      const t = vf ? primText(o.f[vf], false) : '•';
      return { html: `<span class="v-ref">${esc(trunc(t, 8))}</span>`, len: Math.min(t.length, 8) + 1, ref: id };
    }
    return { html: '<span class="v-ref">●</span>', len: 1, ref: id };
  };
  const refArrow = (fromKey, id, cls = 'a-ref') => {
    const tk = targetKey(id);
    if (tk) S.arrow({ key: 'ar:' + fromKey, from: fromKey, to: tk, cls, bend: 'auto' });
  };

  // ================================================================ call stack (only for nested calls)
  const showStack = frames.length >= 3;
  const SW = 200;
  if (showStack) {
    let y = TOPY;
    S.add({ key: 'sect:stack', x: PAD, y, w: SW, h: 16, cls: 'sect', html: 'call stack', noflash: true });
    y += 24;
    let list = frames.slice(1).map((f, i) => ({ f, i: i + 1 }));
    if (list.length > 14) list = [...list.slice(0, 3), { coll: list.length - 12 }, ...list.slice(-9)];
    for (const it of list.slice().reverse()) {
      if (it.coll) { S.add({ key: 'fs:coll', x: PAD, y, w: SW, h: 22, cls: 'note', html: `⋯ ${it.coll} more ⋯`, noflash: true }); y += 28; continue; }
      const f = it.f, isTop = it.i === frames.length - 1;
      const pn = T.params.get(f.id);
      const args = f.vars.filter(([n, v]) => n !== 'self' && !isRef(v) && (!pn || pn.includes(n))).slice(0, 3).map(([n, v]) => `${n}=${trunc(primText(v, true), 7)}`).join(', ');
      S.add({
        key: 'fs:' + f.id, x: PAD, y, w: SW, h: 30, cls: 'fcard' + (isTop ? ' active' : ''), noflash: true,
        html: `<span>${esc(trunc(`${f.name}(${args})`, 22))}</span><span class="ln">${viewLine(f.line) ? 'L' + viewLine(f.line) : ''}</span>`,
        enter: { dy: -24 }, exit: { dy: -24 },
      });
      y += 36;
    }
  }
  const colX0 = showStack ? PAD + SW + 40 : PAD;
  const colW = Math.max(360, viewW - colX0 - PAD);

  // ================================================================ blocks
  const blocks = [];
  const fs = k => T.firstSeen.has(k) ? T.firstSeen.get(k) : 1e9;
  const treeNodes = [], llNodes = [], trieNodes = [], gNodes = [];
  for (const id in H) {
    const o = H[id], k = K(id);
    if (k === 'tree') { treeNodes.push(id); continue; }
    if (k === 'll') { llNodes.push(id); continue; }
    if (k === 'trie') { trieNodes.push(id); continue; }
    if (k === 'gnode') { gNodes.push(id); continue; }
    if (absorbed.has(id)) continue;
    if (o.t === 'obj' && !Object.keys(o.f).length) continue;
    blocks.push({ kind: graphs.has(id) ? 'graph' : k, id, key: id, o, order: fs(id) });
  }
  if (trieDict.size || trieNodes.length) {
    const ids = [...trieDict.keys(), ...trieNodes];
    blocks.push({ kind: 'tries', key: 'zone:trie', order: Math.min(...ids.map(fs)) });
  }
  if (gNodes.length) blocks.push({ kind: 'ogs', key: 'zone:og', nodes: gNodes, order: Math.min(...gNodes.map(fs)) });
  if (treeNodes.length) blocks.push({ kind: 'trees', key: 'zone:tree', nodes: treeNodes, order: Math.min(...treeNodes.map(fs)) });
  if (llNodes.length) blocks.push({ kind: 'lls', key: 'zone:ll', nodes: llNodes, order: Math.min(...llNodes.map(fs)) });
  const strSeen = new Set();
  for (let fi = frames.length - 1; fi >= 0; fi--) {
    for (const [n, v] of frames[fi].vars) {
      if (typeof v !== 'string' || !PM.arrays.has(n) || strSeen.has(n) || v.length > 60 || !v.length) continue;
      if (fi !== frames.length - 1 && fi !== 0) continue;
      strSeen.add(n);
      blocks.push({ kind: 'str', key: 's:' + n, o: { t: 'str', v: [...v], len: v.length }, order: fs('s:' + n),
        names: [{ label: n, simple: n, rank: frames.length - 1 - fi, vis: true }] });
    }
  }
  blocks.sort((a, b) => a.order - b.order || String(a.key).localeCompare(String(b.key)));

  const usedPtr = new Set();
  let y = TOPY;
  for (const b of blocks) {
    const start = S.nodes.length;
    let r;
    switch (b.kind) {
      case 'list': case 'tuple': case 'deque': case 'str': r = layArray(b, 0, y); break;
      case 'grid': r = layGrid(b, 0, y); break;
      case 'dict': r = layDict(b, 0, y); break;
      case 'graph': r = layGraph(b, 0, y); break;
      case 'set': r = laySet(b, 0, y); break;
      case 'trees': r = layTrees(b, 0, y); break;
      case 'lls': r = layLLs(b, 0, y); break;
      case 'tries': r = layTries(b, 0, y); break;
      case 'ogs': r = layObjGraphs(b, 0, y); break;
      case 'obj': r = layObj(b, 0, y); break;
      default: r = layOther(b, 0, y);
    }
    // center the block horizontally in its column
    const added = S.nodes.slice(start);
    if (added.length) {
      let minX = Infinity, maxX = -Infinity;
      for (const n of added) { minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x + n.w); }
      const dx = colX0 + Math.max(0, (colW - (maxX - minX)) / 2) - minX;
      for (const n of added) n.x += dx;
    }
    y += r.h + BLOCK_GAP;
  }
  if (!blocks.length && T.bitwise) layBits(TOPY);
  else if (!blocks.length) S.add({ key: 'empty', x: colX0 + colW / 2 - 150, y: TOPY + 40, w: 300, h: 30, cls: 'emptystage', html: 'nothing to draw yet', noflash: true });
  S.measure();
  S.usedPtr = usedPtr;
  return S;

  // ---------------------------------------------------------------- bit rows for bit-manipulation problems
  function layBits(y0) {
    const ints = [...topVals].filter(([n, v]) => isInt(v) && v >= 0 && v < 2 ** 32 && n !== '_');
    if (!ints.length) return;
    if (T._bw == null) {   // one width for the whole run so columns never jump
      let w = 4;
      for (const s2 of T.steps) for (const f of s2.frames) for (const [n, v] of f.vars) if (isInt(v) && v >= 0 && v < 2 ** 32 && n !== '_') w = Math.max(w, v.toString(2).length);
      T._bw = Math.min(32, w);
    }
    const width = T._bw;
    const cw = 22, gap = 3, rowH = 52;
    const prevTop = prev ? frameById(prev, top.id) : null;
    const prevVals = prevTop ? new Map(prevTop.vars) : new Map();
    const totalW = width * (cw + gap);
    const x0 = colX0 + Math.max(90, (colW - totalW) / 2);
    ints.forEach(([n, v], r) => {
      const bits = v.toString(2).padStart(width, '0').slice(-width);
      const pv = prevVals.get(n);
      const pbits = isInt(pv) && pv >= 0 ? pv.toString(2).padStart(width, '0').slice(-width) : null;
      const y = y0 + 18 + r * rowH;
      S.add({ key: `bl:${n}`, x: x0 - 96, y: y + 4, w: 84, h: 20, cls: 'slbl', html: esc(n), noflash: true });
      S.add({ key: `bv:${n}`, x: x0 + totalW + 10, y: y + 4, w: 120, h: 20, cls: 'sidenote', html: esc(String(v)) });
      for (let i = 0; i < width; i++) {
        if (r === 0) S.add({ key: `bx:${i}`, x: x0 + i * (cw + gap), y: y0, w: cw, h: 13, cls: 'idx', html: String(width - 1 - i), noflash: true });
        const chg = pbits && pbits[i] !== bits[i];
        S.add({ key: `b:${n}:${width - 1 - i}`, x: x0 + i * (cw + gap), y: y + 16 - 12, w: cw, h: 28, cls: 'gcell' + (bits[i] === '1' ? ' c1' : '') + (chg ? ' chg' : ''), html: bits[i], noflash: true });
      }
    });
  }

  // ---------------------------------------------------------------- helpers
  function blockNames(b) { return b.names || names.get(String(b.id)) || []; }
  function nameMatches(b, mapped) { return !!mapped && blockNames(b).some(n => n.vis && mapped.has(n.simple)); }
  function sideLabel(b, xRight, yCenter, sub) {
    const nm = blockNames(b);
    const text = nm.length ? nm.slice(0, 2).map(n => n.label).join(', ') : (b.o && (b.o.cls || b.o.t)) || '';
    const w = Math.max(text.length * 8.6, sub ? sub.length * 6.4 : 0) + 4;
    const h = sub ? 38 : 20;
    S.add({
      key: 'lbl:' + b.key, x: xRight - 18 - w, y: yCenter - h / 2, w, h, cls: 'slbl' + (sub ? ' col' : ''), noflash: true,
      html: esc(text) + (sub ? `<span class="sub">${esc(sub)}</span>` : ''),
    });
  }
  function ptrSprite(key, name, cx, y, off) {
    const w = Math.max(22, name.length * 8.4 + 8);
    S.add({ key, x: cx - w / 2, y, w, h: 32, cls: 'ptr' + (off ? ' off' : ''), html: `<span class="tri">▲</span><span class="pn">${esc(name)}</span>`, vars: { '--pc': colorFor(name) }, z: 6 });
    usedPtr.add(name);
  }
  function ptrsForArray(b, len, o) {
    const out = [];
    if (!blockNames(b).some(n => n.vis)) return out;
    const indexed = [...topInts.keys()].some(vn => PM.ptr.has(vn) && nameMatches(b, PM.ptr.get(vn)));
    for (const [vn, val] of topInts) {
      const mapped = PM.ptr.get(vn);
      const ok = mapped ? nameMatches(b, mapped) : STRONG_PTRS.has(vn) || (!indexed && FALLBACK_PTRS.has(vn));
      if (ok && val >= 0 && val <= len) out.push({ name: vn, idx: val });
    }
    // for x in seq  → pointer x at the element it came from
    for (const lp of st.loopPtrs || []) {
      if (out.some(p => p.name === lp.name) || !blockNames(b).some(n => n.vis && n.simple === lp.iter)) continue;
      const cur = topVals.get(lp.name);
      if (lp.idx < 0 || lp.idx >= o.v.length || cur === undefined) continue;
      if (vk(o.v[lp.idx]) !== vk(cur)) continue;
      out.push({ name: lp.name, idx: lp.idx });
    }
    out.sort((a, c) => a.name.localeCompare(c.name));
    return out;
  }
  function lookups(b, keyTexts) {
    const out = [];
    if (!blockNames(b).some(n => n.vis)) return out;
    for (const [vn, val] of topVals) {
      const mapped = PM.memb.get(vn);
      if (!mapped || !nameMatches(b, mapped)) continue;
      if (val === null || typeof val === 'boolean') continue;
      const t = isRef(val) ? inlineText(val, H) : vk(val);
      const idx = keyTexts.indexOf(t);
      if (idx < 0 && !nameMatches(b, PM.inTest.get(vn))) continue;   // only real `x in d` checks can miss
      out.push({ name: vn, idx, val });
    }
    out.sort((a, c) => a.name.localeCompare(c.name));
    return out;
  }

  // ---------------------------------------------------------------- arrays
  function layArray(b, x0, y0) {
    const o = b.o, n = o.v.length, isStr = b.kind === 'str';
    const keys = isStr ? null : st.keys[b.id];
    const nmStr = blockNames(b).map(x => x.simple).join(' ');
    if (!isStr && o.t === 'list' && /stack|stk|^st$/i.test(nmStr) && n <= 10) return layStack(b, x0, y0);
    const texts = o.v.map(v => cellContent(v));
    const maxLen = Math.max(1, ...texts.map(t => t.len));
    const cw = clamp(maxLen * CHW + 18, 40, 170), ch = 40, gap = 8;
    // keep up to ~12 cells on one row even on phones (auto-fit zoom shrinks the stage instead of wrapping)
    const cols = Math.max(1, Math.min(Math.max(n, 1), Math.floor((Math.max(colW, 700) - 130 + gap) / (cw + gap))));
    const ptrs = ptrsForArray(b, n, o);
    const lvl = new Map();
    for (const p of ptrs) { const k = Math.min(p.idx, n); p.level = lvl.get(k) || 0; lvl.set(k, p.level + 1); }
    const maxLv = Math.max(0, ...lvl.values());
    const rowH = 16 + ch + (maxLv ? 8 + maxLv * 34 : 0) + 10;
    const posOf = i => ({ x: x0 + (i % cols) * (cw + gap), y: y0 + Math.floor(i / cols) * rowH });
    sideLabel(b, x0, y0 + 16 + ch / 2);
    const hot = new Set(ptrs.filter(p => p.idx < n).map(p => p.idx));
    const prevKeys = !isStr && prev && prev.keys[b.id] ? new Set(prev.keys[b.id]) : null;
    const pm = new Map(ptrs.map(p => [p.name, p.idx]));
    for (const [a, c] of RANGE_PAIRS) {
      if (!pm.has(a) || !pm.has(c)) continue;
      const lo = pm.get(a), hi = Math.min(pm.get(c), n - 1);
      if (lo > hi || lo >= n) break;
      const pa = posOf(lo), pc = posOf(hi);
      if (pa.y !== pc.y) break;
      S.add({ key: `rg:${b.key}`, x: pa.x - 5, y: pa.y + 11, w: pc.x + cw - pa.x + 10, h: ch + 10, cls: 'rng', html: '', z: 1, noflash: true });
      break;
    }
    if (n === 0) S.add({ key: `empty:${b.key}`, x: x0, y: y0 + 16, w: 64, h: ch, cls: 'cell empty', html: 'empty', noflash: true });
    for (let i = 0; i < n; i++) {
      const p = posOf(i);
      S.add({ key: `ix:${b.key}:${i}`, x: p.x, y: p.y, w: cw, h: 13, cls: 'idx', html: String(i), noflash: true });
      const ek = keys ? `c:${keys[i]}` : `c:${b.key}:${i}`;
      let cls = 'cell' + (texts[i].len > 7 ? ' small' : '');
      if (hot.has(i)) cls += ' hot';
      else if (prevKeys && keys && !prevKeys.has(keys[i])) cls += ' chg';
      S.add({ key: ek, x: p.x, y: p.y + 16, w: cw, h: ch, cls, html: texts[i].html, enter: { dy: -14 } });
      if (texts[i].ref) refArrow(ek, texts[i].ref);
    }
    if (o.len > n) {
      const p = posOf(n);
      S.add({ key: `more:${b.key}`, x: p.x, y: p.y + 16, w: 56, h: ch, cls: 'cell empty', html: `+${o.len - n}`, noflash: true });
    }
    for (const p of ptrs) {
      const i = Math.min(p.idx, n);
      let pp;
      if (i < n) pp = posOf(i);
      else if (n === 0) pp = { x: x0, y: y0 };
      else { const l = posOf(n - 1); pp = { x: l.x + cw + gap, y: l.y }; }
      ptrSprite(`pt:${b.key}:${p.name}`, p.name, pp.x + cw / 2, pp.y + 16 + ch + 6 + p.level * 34, i >= n);
    }
    const rows = Math.max(1, Math.ceil(Math.max(n, 1) / cols));
    let h = rows * rowH - 10;
    if (!isStr && /heap|^pq$|^h$|minh|maxh/i.test(nmStr) && n > 0) h += layHeapTree(b, keys, texts, prevKeys, x0, y0 + h + 18) + 18;
    return { h };
  }

  function layStack(b, x0, y0) {
    const o = b.o, n = o.v.length, keys = st.keys[b.id];
    const texts = o.v.map(v => cellContent(v));
    const cw = clamp(Math.max(1, ...texts.map(t => t.len)) * CHW + 40, 64, 170), ch = 36, gap = 6;
    const slots = Math.max(n, 3);
    const innerH = slots * (ch + gap) + gap;
    S.add({ key: `stk:${b.key}`, x: x0, y: y0, w: cw + 24, h: innerH + 4, cls: 'stackbox', html: '', z: 1, noflash: true });
    sideLabel(b, x0, y0 + innerH - 30, 'last in, first out');
    for (let i = 0; i < n; i++) {
      const yy = y0 + innerH - (i + 1) * (ch + gap);
      S.add({
        key: `c:${keys[i]}`, x: x0 + 12, y: yy, w: cw, h: ch, cls: 'sitem' + (i === n - 1 ? ' top' : ''), html: texts[i].html,
        enter: { dy: -70, s: 1 }, exit: { dy: -70, s: 1 },
      });
    }
    if (n) S.add({ key: `top:${b.key}`, x: x0 + cw + 36, y: y0 + innerH - n * (ch + gap) + ch / 2 - 9, w: 40, h: 18, cls: 'sidenote', html: 'top', noflash: true });
    else S.add({ key: `top:${b.key}`, x: x0 + cw + 36, y: y0 + innerH - 26, w: 50, h: 18, cls: 'sidenote', html: 'empty', noflash: true });
    return { h: innerH + 6 };
  }

  function layHeapTree(b, keys, texts, prevKeys, x0, y0) {
    const n = texts.length, R = 40, NY = 62;
    const W = Math.max(R, Math.max(...texts.map(t => t.len)) * 8.4 + 18), NX = W + 10;
    const pos = new Array(n);
    let c = 0, maxD = 0;
    const walk = (i, d) => { if (i >= n) return; walk(2 * i + 1, d + 1); pos[i] = { c: c++, d }; maxD = Math.max(maxD, d); walk(2 * i + 2, d + 1); };
    walk(0, 0);
    for (let i = 0; i < n; i++) {
      const k = `hn:${keys ? keys[i] : b.key + ':' + i}`;
      const chg = prevKeys && keys && !prevKeys.has(keys[i]);
      S.add({ key: k, x: x0 + pos[i].c * NX, y: y0 + pos[i].d * NY, w: W, h: R, cls: 'tnode' + (W > R ? ' pill' : '') + (chg ? ' chg' : ''), html: texts[i].html, round: W === R });
      if (i > 0) {
        const pk = `hn:${keys ? keys[(i - 1) >> 1] : b.key + ':' + ((i - 1) >> 1)}`;
        S.arrow({ key: `he:${b.key}:${i}`, from: pk, to: k, cls: 'a-edge', head: false, fromEdge: true });
      }
    }
    S.add({ key: `hroot:${b.key}`, x: x0 + pos[0].c * NX + W + 10, y: y0 + R / 2 - 9, w: 70, h: 18, cls: 'sidenote', html: 'smallest', noflash: true });
    return (maxD + 1) * NY - (NY - R);
  }

  // ---------------------------------------------------------------- grid
  function layGrid(b, x0, y0) {
    const rows = b.o.v.map(r => H[r.r]);
    const R = rows.length, Cn = Math.max(0, ...rows.map(r => r.v.length));
    const texts = rows.map(r => r.v.map(v => primText(v, false)));
    const maxLen = Math.max(1, ...texts.flat().map(t => t.length));
    const cs = clamp(maxLen * 8.6 + 16, 36, 90), ch = 36, gap = 5;
    const gx = x0 + 22, gy = y0 + 16;
    const distinct = new Set(texts.flat());
    const anyStr = rows.some(r => r.v.some(v => typeof v === 'string' || typeof v === 'boolean'));
    const binary = [...distinct].every(t => ['0', '1', 'True', 'False'].includes(t));
    const smallInts = [...distinct].every(t => /^\d$/.test(t) && +t <= 3);
    const colorize = distinct.size <= 6 && (anyStr || binary || (smallInts && distinct.has('2')));
    const FIXED = { '0': 0, '.': 0, 'False': 0, 'None': 0, '': 0, ' ': 0, '1': 1, 'True': 1, 'L': 1, '#': 3, '2': 2, 'X': 5, 'O': 6, 'W': 2, 'x': 5, '*': 4 };
    const colorOf = t => t in FIXED ? FIXED[t] : 1 + (hashStr(t) % 7);
    const prevRows = PH[b.id] ? PH[b.id].v.map(r => PH[r.r] ? PH[r.r].v.map(vk) : []) : null;
    sideLabel(b, x0, gy + (R * (ch + gap)) / 2);
    for (let c = 0; c < Cn; c++) S.add({ key: `gx:${b.key}:${c}`, x: gx + c * (cs + gap), y: y0, w: cs, h: 13, cls: 'idx', html: String(c), noflash: true });
    for (let r = 0; r < R; r++) {
      S.add({ key: `gy:${b.key}:${r}`, x: x0, y: gy + r * (ch + gap) + ch / 2 - 7, w: 16, h: 13, cls: 'idx', html: String(r), noflash: true });
      rows[r].v.forEach((v, c) => {
        const t = trunc(texts[r][c], 10);
        const chg = prevRows && prevRows[r] && prevRows[r][c] !== undefined && prevRows[r][c] !== vk(v);
        const cls = 'gcell' + (colorize ? ' c' + colorOf(texts[r][c]) : '') + (chg && !colorize ? ' chg' : '');
        S.add({ key: `g:${b.key}:${r}:${c}`, x: gx + c * (cs + gap), y: gy + r * (ch + gap), w: cs, h: ch, cls, html: `<span>${esc(t)}</span>` });
      });
    }
    const seenPair = new Set();
    for (const [arr, rv, cv] of PM.pairs) {
      if (!blockNames(b).some(n => n.simple === arr && n.vis)) continue;
      const pk = rv + ',' + cv;
      if (seenPair.has(pk) || !topInts.has(rv) || !topInts.has(cv)) continue;
      seenPair.add(pk);
      const r = topInts.get(rv), c = topInts.get(cv);
      usedPtr.add(rv); usedPtr.add(cv);
      if (r < 0 || r >= R || c < 0 || c >= (rows[r] ? rows[r].v.length : 0)) continue;
      const x = gx + c * (cs + gap), yy = gy + r * (ch + gap);
      S.add({ key: `gr:${b.key}:${pk}`, x: x - 3, y: yy - 3, w: cs + 6, h: ch + 6, cls: 'gring', html: '', vars: { '--pc': C.khaki }, z: 4, noflash: true });
    }
    // single-index pointers into the rows (intervals[i], grid[r] …) → "◀ i" beside the row
    const ringVars = new Set([...seenPair].flatMap(k => k.split(',')));
    const rowLv = new Map();
    for (const [vn, val] of topInts) {
      if (ringVars.has(vn) || val < 0 || val >= R) continue;
      if (!nameMatches(b, PM.ptr.get(vn))) continue;
      const lv = rowLv.get(val) || 0;
      rowLv.set(val, lv + 1);
      const w = vn.length * 8.4 + 26;
      S.add({ key: `grp:${b.key}:${vn}`, x: gx + Cn * (cs + gap) + 8 + lv * (w + 4), y: gy + val * (ch + gap) + ch / 2 - 10, w, h: 20, cls: 'rowtag', html: `<b>◀</b>${esc(vn)}`, vars: { '--pc': colorFor(vn) }, z: 6 });
      usedPtr.add(vn);
    }
    return { h: 16 + R * (ch + gap) };
  }

  // ---------------------------------------------------------------- dict (key/value table)
  function layDict(b, x0, y0) {
    const o = b.o, n = o.k.length;
    const keyTexts = o.k.map(k => isRef(k) ? inlineText(k, H) : vk(k));
    const kc = o.k.map(k => cellContent(k)), vc = o.v.map(v => cellContent(v));
    const kw = clamp(Math.max(2, ...kc.map(t => t.len)) * CHW + 30, 64, 220);
    const vw = clamp(Math.max(2, ...vc.map(t => t.len)) * CHW + 30, 64, 280);
    const perCol = 12, rowH = 38, colW2 = kw + vw + 60;
    const nm = blockNames(b).map(x => x.simple).join(' ');
    const allInt = o.v.length && o.v.every(isInt);
    const vHead = o.cls === 'Counter' ? 'count' : allInt && /seen|idx|index|pos|last|loc/i.test(nm) ? 'index' : 'value';
    const looks = lookups(b, keyTexts);
    const hitRows = new Set(looks.filter(l => l.idx >= 0).map(l => l.idx));
    const prevMap = PH[b.id] && PH[b.id].t === 'dict' ? new Map(PH[b.id].k.map((k, i) => [isRef(k) ? inlineText(k, PH) : vk(k), vk(PH[b.id].v[i])])) : null;
    const yb = y0 + 20;
    const rowPos = i => ({ x: x0 + Math.floor(i / perCol) * colW2, y: yb + (i % perCol) * rowH });
    const shown = Math.min(n + 1, perCol);
    sideLabel(b, x0, yb + (shown * rowH) / 2 - 3);
    S.add({ key: `dh:${b.key}:k`, x: x0, y: y0, w: kw, h: 14, cls: 'hdr', html: 'key', noflash: true });
    S.add({ key: `dh:${b.key}:v`, x: x0 + kw + 6, y: y0, w: vw, h: 14, cls: 'hdr', html: vHead, noflash: true });
    for (let i = 0; i < n; i++) {
      const p = rowPos(i), kid = keyTexts[i];
      const chg = prevMap && (!prevMap.has(kid) || prevMap.get(kid) !== vk(o.v[i]));
      const hl = hitRows.has(i) || chg ? ' hot' : '';
      S.add({ key: `dk:${b.key}:${kid}`, x: p.x, y: p.y, w: kw, h: 32, cls: 'dk' + hl, html: kc[i].html, enter: { dy: -10 } });
      const vkey = `dv:${b.key}:${kid}`;
      S.add({ key: vkey, x: p.x + kw + 6, y: p.y, w: vw, h: 32, cls: 'dv' + hl, html: vc[i].html, enter: { dy: -10 } });
      if (vc[i].ref) refArrow(vkey, vc[i].ref);
    }
    if (n < perCol) {   // empty placeholder row: slides down as entries are added
      const p = rowPos(n);
      S.add({ key: `dg:${b.key}:k`, x: p.x, y: p.y, w: kw, h: 32, cls: 'dk ghost', html: '', noflash: true });
      S.add({ key: `dg:${b.key}:v`, x: p.x + kw + 6, y: p.y, w: vw, h: 32, cls: 'dv ghost', html: '', noflash: true });
    }
    let missY = yb + shown * rowH + 2, missUsed = false;
    for (const l of looks) {
      if (l.idx >= 0) {
        const p = rowPos(l.idx);
        const w = l.name.length * 8.4 + 22;
        S.add({ key: `dt:${b.key}:${l.name}`, x: p.x + kw + vw + 16, y: p.y + 7, w, h: 18, cls: 'ntag', html: `<span class="pn">◀ ${esc(l.name)}</span>`, vars: { '--pc': colorFor(l.name) }, z: 6 });
      } else {
        const txt = `${trunc(isRef(l.val) ? inlineText(l.val, H) : primText(l.val, true), 12)} not in ${blockNames(b)[0] ? blockNames(b)[0].label : 'dict'}`;
        S.add({ key: `dt:${b.key}:${l.name}`, x: x0, y: missY, w: txt.length * 7.4 + 10, h: 18, cls: 'misstag', html: esc(txt), z: 6 });
        missY += 22; missUsed = true;
      }
      usedPtr.add(l.name);
    }
    return { h: 20 + shown * rowH + (missUsed ? missY - (yb + shown * rowH) : 0) };
  }

  // ---------------------------------------------------------------- set
  function laySet(b, x0, y0) {
    const o = b.o, n = o.v.length;
    const keyTexts = o.v.map(v => isRef(v) ? inlineText(v, H) : vk(v));
    const cc = o.v.map(v => cellContent(v));
    const looks = lookups(b, keyTexts);
    const hits = new Set(looks.filter(l => l.idx >= 0).map(l => l.idx));
    const prevSet = PH[b.id] && PH[b.id].t === 'set' ? new Set(PH[b.id].v.map(v => isRef(v) ? inlineText(v, PH) : vk(v))) : null;
    const maxW = Math.min(colW - 120, 620);
    let x = x0 + 12, yy = y0 + 10, maxX = x0 + 70;
    const pos = [];
    for (let i = 0; i < n; i++) {
      const w = Math.max(40, cc[i].len * CHW + 24);
      if (x + w > x0 + maxW && x > x0 + 12) { x = x0 + 12; yy += 44; }
      pos.push({ x, y: yy, w }); x += w + 8; maxX = Math.max(maxX, x);
    }
    const bottom = n ? yy + 36 + 10 : y0 + 56;
    if (n === 0) S.add({ key: `empty:${b.key}`, x: x0 + 12, y: y0 + 10, w: 60, h: 36, cls: 'cell empty', html: 'empty', noflash: true });
    S.add({ key: `sf:${b.key}`, x: x0, y: y0, w: Math.max(maxX - x0 + 4, 84), h: bottom - y0, cls: 'setframe', html: '', z: 1, noflash: true });
    sideLabel(b, x0, y0 + (bottom - y0) / 2);
    for (let i = 0; i < n; i++) {
      const p = pos[i];
      const chg = prevSet && !prevSet.has(keyTexts[i]);
      S.add({ key: `se:${b.key}:${keyTexts[i]}`, x: p.x, y: p.y, w: p.w, h: 36, cls: 'chip2' + (hits.has(i) ? ' hot' : chg ? ' chg' : ''), html: cc[i].html });
    }
    let missY = bottom + 6, missUsed = false;
    for (const l of looks) {
      usedPtr.add(l.name);
      if (l.idx >= 0) continue;
      const txt = `${trunc(isRef(l.val) ? inlineText(l.val, H) : primText(l.val, true), 12)} not in ${blockNames(b)[0] ? blockNames(b)[0].label : 'set'}`;
      S.add({ key: `st:${b.key}:${l.name}`, x: x0, y: missY, w: txt.length * 7.4 + 10, h: 18, cls: 'misstag', html: esc(txt), z: 6 });
      missY += 22; missUsed = true;
    }
    return { h: bottom - y0 + (missUsed ? missY - bottom : 0) };
  }

  // ---------------------------------------------------------------- graph (adjacency dict) + adjacency list
  function layGraph(b, x0, y0) {
    const g = graphs.get(b.id);
    const ids = [], idText = new Map(), adj = new Map(), wts = new Map();
    const addNode = v => { const k = vk(v); if (!idText.has(k)) { idText.set(k, primText(v, false)); ids.push(k); } return k; };
    g.entries.forEach(([k, nb]) => {
      const u = addNode(k);
      adj.set(u, nb.map(([v, w]) => { const kk = addNode(v); if (w != null) wts.set(u + '>' + kk, w); return kk; }));
    });
    const n = ids.length;
    const R = Math.max(80, n * 17), NS = 40;
    const cx = x0 + R + 30, cy = y0 + R + 26;
    const pos = new Map();
    ids.forEach((k, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      pos.set(k, { x: cx + R * Math.cos(a) - NS / 2, y: cy + R * Math.sin(a) - NS / 2 });
    });
    const visited = new Set(), queued = new Set();
    for (const id in H) {
      const ob = H[id], nm = simpleNames(id).join(' ');
      if (ob.t === 'set' && /visit|seen|done|explored/i.test(nm)) ob.v.forEach(v => visited.add(vk(v)));
      if (LISTLIKE.has(ob.t) && /queue|^q$|stack|frontier|todo|bfs/i.test(nm)) ob.v.forEach(v => {
        if (isRef(v) && H[v.r] && H[v.r].t === 'tuple' && H[v.r].v.length) queued.add(vk(H[v.r].v[0])); else if (!isRef(v)) queued.add(vk(v));
      });
      if (ob.t === 'dict' && /visit|seen|dist|parent/i.test(nm)) ob.k.forEach(v => visited.add(vk(v)));
    }
    const gnames = new Set(simpleNames(b.id));
    const CUR = /^(node|cur|curr|u|v|nei|neighbor|neighbour|nxt|src|start|goal|target|dst|end|course|pre|vertex|city|a|b)$/;
    const tags = new Map();
    for (const [vn, val] of topVals) {
      if (isRef(val) || val === null || typeof val === 'boolean') continue;
      const mapped = PM.memb.get(vn) || PM.ptr.get(vn);
      const ok = CUR.test(vn) || (mapped && [...mapped].some(m => gnames.has(m)));
      const k = vk(val);
      if (!ok || !pos.has(k)) continue;
      if (!tags.has(k)) tags.set(k, []);
      tags.get(k).push(vn); usedPtr.add(vn);
    }
    const active = new Set();
    for (const [k, l] of tags) if (l.some(x => /^(node|cur|curr|u|a)$/.test(x))) active.add(k);
    const blue = new Set();
    for (const k of tags.keys()) if (!active.has(k)) blue.add(k);
    for (const k of ids) {
      const p = pos.get(k);
      let cls = 'gnode';
      if (active.has(k)) cls += ' active'; else if (blue.has(k) || visited.has(k)) cls += ' visited';
      if (queued.has(k) && !active.has(k)) cls += ' queued';
      S.add({ key: `gn:${b.key}:${k}`, x: p.x, y: p.y, w: NS, h: NS, cls, html: `<span>${esc(trunc(idText.get(k), 5))}</span>`, round: true });
      (tags.get(k) || []).sort().forEach((vn, j) => {
        const w = Math.max(22, vn.length * 8.4 + 8);
        S.add({ key: `gt:${b.key}:${vn}`, x: p.x + NS / 2 - w / 2, y: p.y - 30 - j * 26, w, h: 28, cls: 'ntag', html: `<span class="pn">${esc(vn)}</span><span class="tri">▼</span>`, vars: { '--pc': colorFor(vn) }, z: 6 });
      });
    }
    // which adjacency lists changed this step (highlight the new edge)
    const prevAdj = new Map();
    const pg = PH[b.id] ? adjOf(b.id, PH) : null;
    if (pg) pg.entries.forEach(([k, nb]) => prevAdj.set(vk(k), nb.map(([v]) => vk(v))));
    const newEdges = new Set();
    for (const [u, nb] of adj) {
      const before = prevAdj.get(u);
      if (pg && (!before || nb.length > before.length)) nb.slice(before ? before.length : 0).forEach(v => { newEdges.add(u + '>' + v); newEdges.add(v + '>' + u); });
    }
    for (const [u, nb] of adj) for (const v of nb) {
      if (u === v || !pos.has(v)) continue;
      const back = (adj.get(v) || []).includes(u) && !wts.size;
      if (back && u > v) continue;
      const hot = active.has(u) || active.has(v) || newEdges.has(u + '>' + v);
      S.arrow({ key: `ge:${b.key}:${u}>${v}`, from: `gn:${b.key}:${u}`, to: `gn:${b.key}:${v}`, cls: 'a-graph' + (hot ? ' hot' : ''), head: !back, fromEdge: true });
      if (wts.has(u + '>' + v)) {
        const a = pos.get(u), c = pos.get(v), wt = primText(wts.get(u + '>' + v), false);
        const mx = (a.x + c.x) / 2 + NS / 2, my = (a.y + c.y) / 2 + NS / 2, ww = wt.length * 8 + 10;
        S.add({ key: `gw:${b.key}:${u}>${v}`, x: mx - ww / 2, y: my - 9, w: ww, h: 18, cls: 'wlabel', html: esc(wt), noflash: true, z: 6 });
      }
    }
    // adjacency list text
    const ay = cy + R + 40;
    S.add({ key: `adjh:${b.key}`, x: cx - 60, y: ay, w: 120, h: 16, cls: 'hdr', html: 'adjacency list', noflash: true });
    const half = Math.ceil(g.entries.length / 2);
    const colWd = 180;
    g.entries.forEach(([k, nb], i) => {
      const ktxt = vk(k);
      const txt = '[' + nb.map(([v, w]) => primText(v, false) + (w != null ? ':' + primText(w, false) : '')).join(', ') + ']';
      const before = prevAdj.get(ktxt);
      const chg = !!pg && (!before || before.join(',') !== nb.map(([v]) => vk(v)).join(','));
      const col = i < half ? 0 : 1, row = i < half ? i : i - half;
      S.add({
        key: `adj:${b.key}:${ktxt}`, x: cx - colWd + col * (colWd + 10) + 10, y: ay + 24 + row * 24, w: colWd, h: 22,
        cls: 'adj' + (chg ? ' chg' : ''), html: `<b>${esc(primText(k, false))}:</b> ${esc(trunc(txt, 20))}`,
      });
    });
    return { h: ay + 24 + half * 24 - y0 };
  }

  // ---------------------------------------------------------------- object graphs (Clone Graph style Node objects)
  function layObjGraphs(b, x0, y0) {
    const set = new Set(b.nodes);
    const nb = new Map(b.nodes.map(id => [id, graphNeighbors(H[id], H).ids.filter(x => set.has(x))]));
    const comps = [], seen = new Set();
    const order = b.nodes.slice().sort((a, c) => fs(a) - fs(c) || a - c);
    for (const s0 of order) {
      if (seen.has(s0)) continue;
      const comp = [], stack = [s0];
      seen.add(s0);
      while (stack.length) {
        const u = stack.pop();
        comp.push(u);
        for (const v of nb.get(u)) if (!seen.has(v)) { seen.add(v); stack.push(v); }
        for (const [w, l] of nb) if (!seen.has(w) && l.includes(u)) { seen.add(w); stack.push(w); }
      }
      comp.sort((a, c) => fs(a) - fs(c) || a - c);
      comps.push(comp);
    }
    const tags = nodeTags(set), stateOf = nodeState(set);
    const NS = 40;
    let x = x0, maxH = 0;
    for (const comp of comps) {
      const n = comp.length, R = n === 1 ? 0 : Math.max(48, n * 16);
      const cx = x + R + NS / 2, cy = y0 + 30 + R + NS / 2;
      comp.forEach((id, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
        const px = cx + R * Math.cos(a) - NS / 2, py = cy + R * Math.sin(a) - NS / 2;
        const vf = nodeValField(H[id]);
        const stt = stateOf(id);
        S.add({ key: 'og:' + id, x: px, y: py, w: NS, h: NS, cls: 'gnode' + (stt === ' active' ? ' active' : stt ? ' visited' : ''), html: esc(vf ? trunc(primText(H[id].f[vf], false), 5) : '•'), round: true });
        drawTags(tags, id, px + NS / 2, py);
      });
      for (const u of comp) for (const v of nb.get(u)) {
        if (u === v) continue;
        const back = nb.get(v).includes(u);
        if (back && +u > +v) continue;
        S.arrow({ key: `oge:${u}>${v}`, from: 'og:' + u, to: 'og:' + v, cls: 'a-graph', head: !back, fromEdge: true });
      }
      x = cx + R + NS / 2 + 60;
      maxH = Math.max(maxH, 30 + 2 * R + NS);
    }
    return { h: maxH };
  }

  // ---------------------------------------------------------------- node tags (name + ▼)
  function nodeTags(set) {
    const tags = new Map();
    const push = (id, t) => { if (!tags.has(id)) tags.set(id, []); tags.get(id).push(t); };
    if (top) for (const [n, v] of top.vars) if (isRef(v) && set.has(String(v.r)) && n !== 'self') push(String(v.r), { name: n, key: 'nt:' + n, dim: false });
    if (frames.length > 1) for (const [n, v] of frames[0].vars) {
      if (!isRef(v) || !set.has(String(v.r))) continue;
      if ((tags.get(String(v.r)) || []).some(t => t.name === n)) continue;
      push(String(v.r), { name: n, key: 'ng:' + n, dim: true });
    }
    for (const l of tags.values()) l.sort((a, b) => (a.dim - b.dim) || a.name.localeCompare(b.name));
    return tags;
  }
  function nodeState(set) {
    const onstack = new Set(), active = new Set();
    frames.forEach((f, fi) => {
      for (const [n, v] of f.vars) if (isRef(v) && set.has(String(v.r)) && n !== 'self') (fi === frames.length - 1 ? active : onstack).add(String(v.r));
    });
    return id => active.has(id) ? ' active' : onstack.has(id) && frames.length > 2 ? ' onstack' : '';
  }
  function drawTags(tags, id, cx, ytop) {
    (tags.get(id) || []).forEach((t, j) => {
      const w = Math.max(22, t.name.length * 8.4 + 8);
      S.add({ key: t.key, x: cx - w / 2, y: ytop - 30 - j * 24, w, h: 28, cls: 'ntag' + (t.dim ? ' dim' : ''), html: `<span class="pn">${esc(t.name)}</span><span class="tri">▼</span>`, vars: { '--pc': colorFor(t.name) }, z: 6 });
      if (!t.dim) usedPtr.add(t.name);
    });
  }
  function extraRefArrows(id, skip, keyPrefix) {
    for (const [fn, fv] of Object.entries(H[id].f)) {
      if (skip.includes(fn) || !isRef(fv)) continue;
      const tk = targetKey(fv.r);
      if (tk && tk !== keyPrefix + id) S.arrow({ key: `x:${id}:${fn}`, from: keyPrefix + id, to: tk, cls: 'a-dash', bend: 34, fromEdge: true });
    }
  }

  // ---------------------------------------------------------------- binary trees
  function layTrees(b, x0, y0) {
    const set = new Set(b.nodes);
    const kids = id => { const f = H[id].f; return [f.left, f.right].map(v => isRef(v) && set.has(String(v.r)) ? String(v.r) : null); };
    const child = new Set();
    for (const id of b.nodes) for (const c of kids(id)) if (c) child.add(c);
    let roots = b.nodes.filter(id => !child.has(id)).sort((a, c) => fs(a) - fs(c) || a - c);
    if (!roots.length) roots = [b.nodes[0]];
    const pos = new Map(), seen = new Set();
    let col = 0, maxD = 0;
    const walk = (id, d) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      const [l, r] = kids(id);
      walk(l, d + 1); pos.set(id, { c: col++, d }); maxD = Math.max(maxD, d); walk(r, d + 1);
    };
    for (const r of roots) { walk(r, 0); col += 0.7; }
    for (const id of b.nodes) if (!pos.has(id)) { walk(id, 0); col += 0.7; }
    const tags = nodeTags(set), stateOf = nodeState(set);
    let rootTagLv = 0;
    for (const [id, p] of pos) if (p.d === 0) rootTagLv = Math.max(rootTagLv, (tags.get(id) || []).length);
    const NX = 54, NY = 72, NS = 42, top0 = y0 + rootTagLv * 26;
    const vf = id => { const f = nodeValField(H[id]); return f ? primText(H[id].f[f], false) : '•'; };
    for (const [id, p] of pos) {
      const x = x0 + p.c * NX, yy = top0 + p.d * NY;
      S.add({ key: 'tn:' + id, x, y: yy, w: NS, h: NS, cls: 'tnode' + stateOf(id), html: esc(trunc(vf(id), 5)), round: true });
      drawTags(tags, id, x + NS / 2, yy);
      const [l, r] = kids(id);
      for (const [c, side] of [[l, 'L'], [r, 'R']]) if (c && pos.has(c)) {
        const hot = stateOf(id) && stateOf(c);
        S.arrow({ key: `te:${id}:${side}`, from: 'tn:' + id, to: 'tn:' + c, cls: 'a-edge' + (hot ? ' path' : ''), head: false, fromEdge: true });
      }
      extraRefArrows(id, ['left', 'right'], 'tn:');
    }
    return { h: top0 - y0 + (maxD + 1) * NY - (NY - NS) };
  }

  // ---------------------------------------------------------------- tries
  function layTries(b, x0, y0) {
    const nodes = new Map();       // id -> {children, end}
    for (const [id, v] of trieDict) nodes.set(id, v);
    for (const id in H) {
      if (K(id) !== 'trie') continue;
      const o = H[id], tc = trieObjChildren(o, H);
      const end = TRIE_END.some(f => o.f[f] === true || (typeof o.f[f] === 'string' && o.f[f] !== '') || (isInt(o.f[f]) && o.f[f] > 0));
      nodes.set(id, { children: tc ? tc.list : [], end });
    }
    const child = new Map();
    for (const [id, nd] of nodes) for (const [ch, c] of nd.children) child.set(c, { parent: id, ch });
    const roots = [...nodes.keys()].filter(id => !child.has(id)).sort((a, c) => fs(a) - fs(c));
    const set = new Set(nodes.keys());
    const tags = nodeTags(set);
    const active = new Set(), path = new Set();
    if (top) for (const [n, v] of top.vars) if (isRef(v) && set.has(String(v.r)) && n !== 'self') active.add(String(v.r));
    for (const a of active) { let c = a; while (child.has(c)) { c = child.get(c).parent; path.add(c); } }
    const pos = new Map();
    let leaf = 0, maxD = 0;
    const walk = (id, d) => {
      const nd = nodes.get(id);
      maxD = Math.max(maxD, d);
      if (!nd || !nd.children.length) { pos.set(id, { x: leaf++, d }); return; }
      const xs = nd.children.map(([, c]) => { walk(c, d + 1); return pos.get(c).x; });
      pos.set(id, { x: (xs[0] + last(xs)) / 2, d });
    };
    roots.forEach(r => { walk(r, 0); leaf += 0.6; });
    const NX = 46, NY = 76, NS = 34, top0 = y0 + 30;
    for (const [id, p] of pos) {
      const isRoot = !child.has(id);
      const cx = x0 + p.x * NX + NS / 2, cy = top0 + p.d * NY + NS / 2;
      if (isRoot) {
        S.add({ key: 'tr:' + id, x: cx - 7, y: cy - 7, w: 14, h: 14, cls: 'troot', html: '', round: true, noflash: true });
      } else {
        const nd = nodes.get(id);
        const cls = 'trnode' + (active.has(id) ? ' active' : path.has(id) ? ' path' : '') + (nd.end ? ' end' : '');
        S.add({ key: 'tr:' + id, x: cx - NS / 2, y: cy - NS / 2, w: NS, h: NS, cls, html: esc(child.get(id).ch), round: true });
      }
      drawTags(tags, id, cx, cy - (isRoot ? 7 : NS / 2));
      for (const [, c] of (nodes.get(id) || { children: [] }).children) {
        const onPath = (path.has(id) || active.has(id)) && (path.has(c) || active.has(c));
        S.arrow({ key: `tre:${c}`, from: 'tr:' + id, to: 'tr:' + c, cls: 'a-edge' + (onPath ? ' path' : ''), head: false, fromEdge: true });
      }
    }
    if ([...nodes.values()].some(n => n.end)) {
      S.add({ key: 'trie:legend', x: x0 + leaf * NX + 20, y: top0 + maxD * NY + NS / 2 - 9, w: 150, h: 18, cls: 'sidenote', html: '<span style="color:var(--green)">○</span>&nbsp; a word ends here', noflash: true });
    }
    return { h: top0 - y0 + (maxD + 1) * NY - (NY - NS) };
  }

  // ---------------------------------------------------------------- linked lists
  function layLLs(b, x0, y0) {
    const set = new Set(b.nodes);
    const P = st.ll || new Map();
    const pts = b.nodes.filter(id => P.has(id)).map(id => [id, P.get(id)]);
    const rowsUsed = [...new Set(pts.map(([, p]) => p.r))].sort((a, c) => a - c);
    const rowIdx = new Map(rowsUsed.map((r, i) => [r, i]));
    const minC = Math.min(...pts.map(([, p]) => p.c));
    const tags = nodeTags(set), stateOf = nodeState(set);
    const maxTags = Math.max(0, ...[...tags.values()].map(l => l.length));
    const NW = 70, NH = 40, NX = 108, rowH = NH + 34 + maxTags * 26;
    const top0 = y0 + maxTags * 26 + 4;
    const vf = id => { const f = nodeValField(H[id]); return f ? primText(H[id].f[f], false) : '•'; };
    for (const [id, p] of pts) {
      const x = x0 + (p.c - minC) * NX, yy = top0 + rowIdx.get(p.r) * rowH;
      const nx = H[id].f.next;
      const hasNext = isRef(nx) && set.has(String(nx.r));
      // olive = the node whose pointer just changed; outlined = a variable points at it
      const changed = PH[id] && vk(PH[id].f) !== vk(H[id].f);
      const lcls = changed ? ' active' : stateOf(id) ? ' ref' : '';
      S.add({ key: 'ln:' + id, x, y: yy, w: NW, h: NH, cls: 'lnode' + lcls, html: `<span class="v">${esc(trunc(vf(id), 6))}</span><span class="p">${hasNext ? '●' : '∅'}</span>` });
      drawTags(tags, id, x + NW / 2 - 11, yy);
      if (hasNext && String(nx.r) !== id) S.arrow({ key: 'la:' + id, from: 'ln:' + id, to: 'ln:' + nx.r, cls: 'a-next', fromPt: 'ptr', bend: 'auto' });
      extraRefArrows(id, ['next'], 'ln:');
    }
    return { h: top0 - y0 + rowsUsed.length * rowH - 34 };
  }

  // ---------------------------------------------------------------- plain objects
  function layObj(b, x0, y0) {
    const o = b.o, entries = Object.entries(o.f), W = 250;
    const myLabels = blockNames(b).map(n => n.label);
    S.add({ key: `oh:${b.key}`, x: x0, y: y0 + 4, w: W, h: 22, cls: 'ohead', html: esc(o.cls), noflash: true });
    let yy = y0 + 30;
    for (const [fn, fv] of entries) {
      const key = `of:${b.key}:${fn}`;
      let vh;
      if (!isRef(fv)) vh = `<span class="${primCls(fv)}">${esc(trunc(primText(fv, true), 22))}</span>`;
      else {
        const id = String(fv.r), k = K(id), t = H[id];
        let txt;
        if (absorbed.has(id) || k === 'tree' || k === 'll') txt = inlineText(fv, H);
        else if (t && t.t === 'dict') txt = `dict · ${t.len}`;
        else if (t && LISTLIKE.has(t.t)) txt = `${t.t} · ${t.len}`;
        else if (t && t.t === 'set') txt = `set · ${t.len}`;
        else txt = t ? t.cls : '…';
        vh = `<span class="typechip">${esc(trunc(txt, 20))}</span>`;
        const labelled = (names.get(id) || []).some(n => myLabels.some(l => n.label === l + '.' + fn));
        if (!labelled && !absorbed.has(id)) refArrow(key, id);
      }
      S.add({ key, x: x0 + 4, y: yy, w: W - 8, h: 26, cls: 'orow', html: `<span class="vn">${esc(fn)}</span>${vh}` });
      yy += 27;
    }
    yy += 6;
    S.add({ key: `oc:${b.key}`, x: x0, y: y0, w: W, h: yy - y0, cls: 'ocard', html: '', z: 0, noflash: true });
    sideLabel(b, x0, y0 + 15);
    return { h: yy - y0 };
  }

  function layOther(b, x0, y0) {
    const t = trunc(b.o.repr || '', 60);
    S.add({ key: `ot:${b.key}`, x: x0, y: y0, w: Math.max(80, t.length * 8 + 24), h: 34, cls: 'other', html: esc(t) });
    sideLabel(b, x0, y0 + 17);
    return { h: 34 };
  }
}

// ------------------------------------------------------------------ 7. stage: sprites + tweening
class Stage {
  constructor() {
    this.host = $('stageHost'); this.sizer = $('stageSizer'); this.world = $('world'); this.svg = $('arrows');
    this.sprites = new Map(); this.arrows = new Map();
    this.zoom = 1; this.w = 0; this.h = 0; this.raf = 0;
    this.tick = this.tick.bind(this);
  }
  viewWidth() { return (this.host.clientWidth - 14) / this.zoom; }
  clear() {
    for (const sp of this.sprites.values()) sp.el.remove();
    for (const a of this.arrows.values()) a.el.remove();
    this.sprites.clear(); this.arrows.clear();
  }
  setZoom(z) {
    this.zoom = clamp(Math.round(z * 100) / 100, 0.3, 2.5);
    this.world.style.transform = `scale(${this.zoom})`;
    this.applySize();
    $('zoomLbl').textContent = Math.round(this.zoom * 100) + '%';
  }
  applySize() {
    this.sizer.style.width = this.w * this.zoom + 'px';
    this.sizer.style.height = this.h * this.zoom + 'px';
    this.world.style.width = this.w + 'px'; this.world.style.height = this.h + 'px';
    this.svg.setAttribute('width', this.w); this.svg.setAttribute('height', this.h);
  }
  render(scene, dur) {
    const seen = new Set();
    for (const n of scene.nodes) {
      seen.add(n.key);
      let sp = this.sprites.get(n.key);
      const to = { x: n.x, y: n.y, w: n.w, h: n.h, o: n.o == null ? 1 : n.o, s: 1 };
      if (!sp) {
        const el = document.createElement('div');
        el.className = 'sp ' + n.cls;
        el.innerHTML = n.html;
        this.world.insertBefore(el, this.svg);
        const en = n.enter || {};
        sp = { el, html: n.html, cls: n.cls, vars: '', cur: { ...to, x: to.x + (en.dx || 0), y: to.y + (en.dy || 0), o: 0, s: en.s == null ? 0.5 : en.s } };
        this.sprites.set(n.key, sp);
      } else {
        if (sp.html !== n.html) {
          sp.el.innerHTML = n.html; sp.html = n.html;
          if (!n.noflash && !sp.dying && dur > 0) {
            sp.el.classList.remove('flash'); void sp.el.offsetWidth; sp.el.classList.add('flash');
            clearTimeout(sp.ft); sp.ft = setTimeout(() => sp.el.classList.remove('flash'), 700);
          }
        }
        if (sp.cls !== n.cls) { sp.cls = n.cls; sp.el.className = 'sp ' + n.cls + (sp.el.classList.contains('flash') ? ' flash' : ''); }
      }
      const vars = n.vars ? JSON.stringify(n.vars) : '';
      if (vars !== sp.vars) {
        sp.vars = vars;
        sp.el.style.removeProperty('--pc');
        if (n.vars) for (const [k, v] of Object.entries(n.vars)) sp.el.style.setProperty(k, v);
      }
      sp.el.style.zIndex = n.z == null ? 2 : n.z;
      sp.dying = false; sp.round = !!n.round; sp.exit = n.exit || null;
      sp.from = { ...sp.cur }; sp.to = to;
    }
    for (const [k, sp] of this.sprites) if (!seen.has(k)) {
      if (!sp.dying) {
        sp.dying = true; sp.from = { ...sp.cur };
        const ex = sp.exit || {};
        sp.to = { ...sp.cur, x: sp.cur.x + (ex.dx || 0), y: sp.cur.y + (ex.dy || 0), o: 0, s: ex.s == null ? 0.5 : ex.s };
      } else sp.from = { ...sp.cur };
    }
    const seenA = new Set();
    for (const a of scene.arrows) {
      seenA.add(a.key);
      let ar = this.arrows.get(a.key);
      if (!ar) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        this.svg.appendChild(el);
        ar = { el, o: 0 };
        this.arrows.set(a.key, ar);
      }
      ar.def = a; ar.dying = false; ar.fromO = ar.o; ar.toO = 1;
      const cls = a.cls || 'a-ref';
      if (ar.cls !== cls) { ar.cls = cls; ar.el.setAttribute('class', cls); }
      const marker = a.head === false ? '' : cls.includes('a-dash') ? 'url(#ah-dim)' : cls.includes('hot') ? 'url(#ah-khaki)' : 'url(#ah-gray)';
      if (ar.marker !== marker) { ar.marker = marker; if (marker) ar.el.setAttribute('marker-end', marker); else ar.el.removeAttribute('marker-end'); }
    }
    for (const [k, ar] of this.arrows) if (!seenA.has(k)) { ar.dying = true; ar.fromO = ar.o; ar.toO = 0; }
    this.targetW = scene.w; this.targetH = scene.h;
    this.w = Math.max(this.w, scene.w); this.h = Math.max(this.h, scene.h);
    this.applySize();
    this.t0 = performance.now(); this.dur = Math.max(0, dur);
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }
  tick() {
    const now = performance.now();
    const t = this.dur <= 0 ? 1 : clamp((now - this.t0) / this.dur, 0, 1);
    const e = ease(t);
    for (const sp of this.sprites.values()) {
      const f = sp.from, to = sp.to, c = sp.cur;
      c.x = lerp(f.x, to.x, e); c.y = lerp(f.y, to.y, e); c.w = lerp(f.w, to.w, e); c.h = lerp(f.h, to.h, e);
      c.o = lerp(f.o, to.o, e); c.s = lerp(f.s, to.s, e);
      const key = `${c.x.toFixed(2)},${c.y.toFixed(2)},${c.w.toFixed(2)},${c.h.toFixed(2)},${c.o.toFixed(3)},${c.s.toFixed(3)}`;
      if (key === sp.lastKey) continue;
      sp.lastKey = key;
      const s = sp.el.style;
      s.transform = `translate3d(${c.x}px,${c.y}px,0) scale(${c.s})`;
      s.width = c.w + 'px'; s.height = c.h + 'px'; s.opacity = c.o;
    }
    for (const ar of this.arrows.values()) {
      ar.o = lerp(ar.fromO, ar.toO, e);
      const d = this.pathFor(ar.def);
      if (!d) { ar.el.setAttribute('d', ''); continue; }
      ar.el.setAttribute('d', d.d);
      ar.el.style.opacity = Math.min(ar.o, d.o);
    }
    if (t < 1) { this.raf = requestAnimationFrame(this.tick); return; }
    this.raf = 0;
    for (const [k, sp] of this.sprites) if (sp.dying) { sp.el.remove(); this.sprites.delete(k); }
    for (const [k, ar] of this.arrows) if (ar.dying) { ar.el.remove(); this.arrows.delete(k); }
    if (this.w !== this.targetW || this.h !== this.targetH) { this.w = this.targetW; this.h = this.targetH; this.applySize(); }
  }
  rect(sp) {
    const c = sp.cur, w = c.w * c.s, h = c.h * c.s;
    return { x: c.x + (c.w - w) / 2, y: c.y + (c.h - h) / 2, w, h, o: c.o };
  }
  pathFor(a) {
    const A = this.sprites.get(a.from), B = this.sprites.get(a.to);
    if (!A || !B || A === B) return null;
    const ra = this.rect(A), rb = this.rect(B);
    let s = a.fromPt === 'ptr' ? { x: ra.x + ra.w - 11, y: ra.y + ra.h / 2 } : { x: ra.x + ra.w / 2, y: ra.y + ra.h / 2 };
    const cb = { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 };
    let bend = a.bend || 0;
    if (bend === 'auto') {
      const dx = cb.x - s.x, dy = cb.y - s.y;
      bend = 0;
      if (a.fromPt === 'ptr' && dx < 0) {
        bend = Math.abs(dy) < 20 ? 34 + Math.min(50, Math.abs(dx) * 0.12) : 26;
        s = { x: s.x, y: ra.y + ra.h };
      } else if (Math.abs(dx) < 8 && Math.abs(dy) > 60) bend = 40;
    }
    const mx = (s.x + cb.x) / 2, my = (s.y + cb.y) / 2;
    const dx = cb.x - s.x, dy = cb.y - s.y, len = Math.hypot(dx, dy) || 1;
    const ctrl = { x: mx + (dy / len) * bend, y: my - (dx / len) * bend };
    const e = this.boundary(rb, B.round, bend ? ctrl : s, 3);
    if (a.fromEdge) s = this.boundary(ra, A.round, bend ? ctrl : e, 1);
    if (Math.hypot(e.x - s.x, e.y - s.y) < 4) return null;
    const c2 = bend ? ctrl : { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 };
    return { d: `M${s.x.toFixed(1)},${s.y.toFixed(1)} Q${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${e.x.toFixed(1)},${e.y.toFixed(1)}`, o: Math.min(ra.o, rb.o) };
  }
  boundary(r, round, toward, margin) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const dx = toward.x - cx, dy = toward.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    if (round) { const rad = r.w / 2 + margin; return { x: cx + dx / len * rad, y: cy + dy / len * rad }; }
    const hw = r.w / 2 + margin, hh = r.h / 2 + margin;
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return { x: cx + dx * t, y: cy + dy * t };
  }
}

// ------------------------------------------------------------------ 8. player / HUD / UI
const store = {   // localStorage can be missing or throw inside sandboxed frames
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
};
const editor = new Editor();
const stage = new Stage();
const ui = {
  run: $('runBtn'), play: $('playBtn'), timeline: $('timeline'), stepLbl: $('stepLbl'),
  console: $('console'), speed: $('speed'), stale: $('staleBadge'),
  title: $('sceneTitle'), chips: $('varChips'), capBig: $('capBig'), capSmall: $('capSmall'),
  file: $('fileName'), prob: $('probTitle'), diff: $('probDiff'), panel: $('problemPanel'),
  lib: $('lib'), libList: $('libList'), libSearch: $('libSearch'), scrim: $('libScrim'), libCount: $('libCount'),
  hud: $('hudTop'),
};
const P = { T: null, i: 0, playing: false, timer: 0, speed: 1, autoplay: true, fit: 1, autoFit: true, errLine: null };
const LIB = { data: null, problem: null, diff: '', query: '', open: new Set(), cache: new Map() };
const params = new URLSearchParams(location.search);
const narrow = () => window.matchMedia('(max-width: 900px)').matches;

// ---------------------------------------------------------------- code language (Python runs; others are shown in step)
const LANG = { cur: 'py', py: '', map: null, token: 0, files: new Map(), note: $('langNote'), sel: $('langSel') };
const pyCode = () => LANG.cur === 'py' ? editor.value : LANG.py;
/** python line -> line to highlight in the code view (null = nothing to highlight) */
function viewLine(line) {
  if (!line || LANG.cur === 'py') return line || null;
  if (!LANG.map) return null;
  for (let l = line; l >= 1 && l > line - 4; l--) { const o = LANG.map.fromPy.get(l); if (o) return o; }
  return null;
}
function pyLineOf(line) { return LANG.cur === 'py' ? line : (LANG.map && LANG.map.toPy.get(line)) || null; }
function updateFileName() {
  const p = LIB.problem;
  const base = p ? p.slug.replace(/^\d+-/, '').replace(/-/g, '_').slice(0, 28) : 'solution';
  ui.file.textContent = base + '.' + LANGS[LANG.cur].ext;
}
function setNote(kind, text) {
  const n = LANG.note;
  if (!text) { n.classList.add('hidden'); return; }
  n.className = 'langnote' + (kind ? ' ' + kind : '');
  n.innerHTML = (kind === 'busy' ? '<span class="spin"></span>' : '') + esc(text);
}
function codeFile(slug) {
  if (!LANG.files.has(slug))
    LANG.files.set(slug, fetch(`data/code/${slug}.json`).then(r => r.ok ? r.json() : null).catch(() => null));
  return LANG.files.get(slug);
}
let samplePromise = null;
function claudeSample() {
  if (!samplePromise) samplePromise = (async () => {
    // the artifact runtime adds window.claude a moment after the page starts, so wait for it briefly
    for (let i = 0; i < 20 && !(window.claude && window.claude.use); i++) await new Promise(r => setTimeout(r, 150));
    try { return window.claude && window.claude.use ? await window.claude.use('sample') : null; } catch (e) { return null; }
  })();
  return samplePromise;
}
const LANG_TARGET = { java: 'Java 17', cpp: 'C++17', js: 'modern JavaScript' };
function convertPrompt(py, lang) {
  return `Convert this Python program to ${LANG_TARGET[lang]}.
Rules:
- Keep the same algorithm, the same variable and function names, and the same order of statements, one statement per line where you can, so every line can be matched back to the Python line it came from.
- Do not add explanations, extra features or optimizations. Keep comments short.
- Assume LeetCode-style ListNode and TreeNode classes already exist, plus these helpers: buildList(array), toList(head), buildTree(array with nulls), treeToList(root)${lang === 'cpp' ? ', and print(value), which prints any value' : ''}. Do not define them.
- ${lang === 'js' ? 'Use console.log for output.' : lang === 'java' ? 'Write the test calls as plain statements after the class (like a LeetCode snippet, no main method). Use System.out.println for output.' : 'Write the test calls as plain statements after the class (like a LeetCode snippet, no main function). Use print(...) for output.'}
- Reply with only the code, without markdown fences.

Python:
${py}`;
}
const stripFences = t => t.replace(/^\s*```[\w+#-]*[^\n]*\n/, '').replace(/\n?```\s*$/, '');
async function translationFor(py, lang, onPartial) {
  const p = LIB.problem;
  if (p && py.trim() === p.code.trim()) {
    const f = await codeFile(p.slug);
    if (f && f[lang]) return { code: f[lang], how: 'pre' };
  }
  const key = `pyviz.conv.${lang}.${hashStr(py)}.${py.length}`;
  const cached = store.get(key, '');
  if (cached) return { code: cached, how: 'claude' };
  const sample = await claudeSample();
  if (!sample) return { code: null, how: 'none' };
  try {
    const res = await sample(convertPrompt(py, lang), { modelTier: 'default', onText: ({ text }) => onPartial(stripFences(text)) });
    const code = stripFences(res.text || '').trimEnd() + '\n';
    if (!res.truncated) store.set(key, code);
    return { code, how: 'claude' };
  } catch (e) {
    const msg = e && e.code === 'not_granted' ? 'Claude was not allowed to convert the code.'
      : e && e.code === 'rate_limited' ? 'Claude is busy right now. Switch language again in a minute.'
      : 'Converting failed: ' + ((e && e.message) || 'unknown error');
    return { code: null, how: 'error', msg };
  }
}
async function showTranslation() {
  const tok = ++LANG.token, lang = LANG.cur, py = LANG.py, name = LANGS[lang].name;
  LANG.map = null;
  editor.value = '';
  syncEditorLines();
  setNote('busy', `Converting to ${name}…`);
  const r = await translationFor(py, lang, partial => {
    if (tok !== LANG.token) return;
    editor.ta.value = partial; editor.refresh();
  });
  if (tok !== LANG.token) return;
  if (!r.code) {
    editor.value = '';
    setNote('warn', r.how === 'error' ? r.msg
      : `You changed the Python code. Converting your own code uses Claude, which works on the claude.ai version of this page. Press "Reset code" to see the ${name} version of the original solution, or switch back to Python.`);
    refreshLines();
    return;
  }
  editor.value = r.code;
  LANG.map = alignLines(py, r.code);
  setNote('', r.how === 'pre'
    ? `${name} version of this solution. The animation runs the Python and highlights the matching ${name} line. Switch to Python to edit.`
    : `Converted to ${name} by Claude from your Python. The animation highlights the matching line. Switch to Python to edit.`);
  refreshLines();
}
function applyLangUi(lang) {
  LANG.cur = lang;
  LANG.sel.value = lang;
  editor.lang = lang;
  editor.ta.readOnly = lang !== 'py';
  editor.ta.setAttribute('aria-label', LANGS[lang].name + ' code');
  document.body.classList.toggle('lang-other', lang !== 'py');
  updateFileName();
}
function setLang(lang) {
  if (!LANGS[lang] || lang === LANG.cur) return;
  if (LANG.cur === 'py') LANG.py = editor.value;
  store.set('pyviz.lang', lang);
  applyLangUi(lang);
  if (lang === 'py') { LANG.token++; LANG.map = null; editor.value = LANG.py; setNote(null); refreshLines(); }
  else showTranslation();
}
/** redraw everything that shows line numbers (code markers, call stack) */
function refreshLines() { if (P.T && P.T.steps.length) show(P.i, 120); else syncEditorLines(); }
/** put the current / next / error line markers on the code view */
function syncEditorLines() {
  const T = P.T;
  if (!T || !T.steps.length) {
    editor.setLine('cur', null); editor.setLine('next', null);
    const el = viewLine(P.errLine);
    editor.setLine('err', el);
    if (el) editor.reveal(el);
    return;
  }
  const i = P.i, st = T.steps[i], lastStep = i === T.steps.length - 1, exe = viewLine(executedLine(T, i));
  editor.setLine('cur', exe);
  editor.setLine('next', lastStep ? null : viewLine(st.line));
  editor.setLine('err', lastStep && T.error && T.error.line ? viewLine(T.error.line) : null);
  if (exe) editor.reveal(exe);
}

function interval() { return 1100 / P.speed; }
function tweenDur(kind) {
  if (kind === 'scrub') return 140;
  if (kind === 'play') return Math.min(interval() * 0.8, 650);
  return Math.min(480, interval() * 0.9);
}

/** The line that just ran (the state shown is right after it, like in the reels). */
function executedLine(T, i) {
  if (i === 0) return T.steps[0].line;
  const pv = T.steps[i - 1];
  if (pv.ev === 'return') { const f = pv.frames; return f.length >= 2 ? f[f.length - 2].line : pv.line; }
  return pv.line;
}

/** Build the scene; shrink the zoom (never grow it) so the drawing fits the stage width. */
function sceneFor(i) {
  const hostW = Math.max(200, stage.host.clientWidth - 14);
  const overlay = getComputedStyle(ui.hud).position === 'absolute';
  const top = overlay ? Math.max(96, ui.hud.offsetHeight + 14) : 20;
  let z = P.autoFit ? P.fit : stage.zoom;
  let scene = buildScene(P.T, i, hostW / z, top);
  if (P.autoFit && scene.w * z > hostW + 4) {
    z = clamp(Math.floor(hostW / scene.w * 100) / 100, 0.42, 1);
    scene = buildScene(P.T, i, hostW / z, top);
    P.fit = z;
  }
  if (P.autoFit && Math.abs(stage.zoom - z) > 0.001) stage.setZoom(z);
  return scene;
}

function show(i, dur) {
  const T = P.T;
  if (!T || !T.steps.length) return;
  i = clamp(i, 0, T.steps.length - 1);
  const moved = i !== P.i;
  P.i = i;
  const st = T.steps[i];
  stage.render(sceneFor(i), dur);
  const lastStep = i === T.steps.length - 1;
  syncEditorLines();
  renderHud(T, i);
  let out = esc(T.output.slice(0, st.out));
  if (lastStep) {
    if (T.error) out += `<span class="err">${out && !out.endsWith('\n') ? '\n' : ''}${esc(T.error.msg)}</span>`;
    if (T.truncated) out += `<span class="note">\n[stopped after ${T.steps.length} steps — use a smaller input]</span>`;
    if (!T.hasCalls && /class\s+Solution\b/.test(T.code)) out += `<span class="note">\nTip: add a call at the bottom, e.g. print(Solution().yourMethod(args))</span>`;
  }
  if (ui.console.innerHTML !== out) { ui.console.innerHTML = out; ui.console.scrollTop = ui.console.scrollHeight; }
  ui.timeline.max = T.steps.length - 1;
  ui.timeline.value = i;
  ui.stepLbl.textContent = `${i + 1} / ${T.steps.length}`;
  if (moved) followFocus();
}

function scalarText(v, T) {
  let t = esc(trunc(primText(v, true), 18));
  if (T.bitwise && isInt(v) && v >= 0 && v < 2 ** 32) t += `<i>${v.toString(2)}</i>`;
  return t;
}

function renderHud(T, i) {
  const st = T.steps[i], top = last(st.frames);
  const prev = i > 0 ? T.steps[i - 1] : null;
  let title = '';
  if (top.name !== 'Global') {
    const pnames = T.params.get(top.id) || [];
    const vars = new Map(top.vars);
    const scal = pnames.filter(n => n !== 'self' && vars.has(n) && !isRef(vars.get(n)));
    if (scal.length) {
      title = scal.slice(0, 3).map(n => {
        const v = vars.get(n);
        const t = typeof v === 'string' ? JSON.stringify(v) : primText(v, true);
        return `<span class="tn">${esc(n)}</span> = <span class="tv">${esc(trunc(t, 30))}</span>`;
      }).join('<span class="sep"></span>');
    } else {
      title = `<span class="fn">${esc(top.name)}(${esc(pnames.filter(n => n !== 'self').join(', '))})</span>`;
    }
  }
  if (ui.title.innerHTML !== title) ui.title.innerHTML = title;
  const pset = new Set(T.params.get(top.id) || []);
  const prevTop = prev ? frameById(prev, top.id) : null;
  const prevVals = prevTop ? new Map(prevTop.vars) : new Map();
  const chips = top.vars.filter(([n, v]) => !isRef(v) && !(v && typeof v === 'object' && 'fn' in v) && !(top.name !== 'Global' && pset.has(n)) && n !== '_')
    .slice(0, narrow() ? 6 : 10).map(([n, v]) => {
      const chg = prevTop && (!prevVals.has(n) || vk(prevVals.get(n)) !== vk(v));
      return `<span class="chipv${chg ? ' chg' : ''}">${esc(n)} = <b>${scalarText(v, T)}</b></span>`;
    }).join('');
  if (ui.chips.innerHTML !== chips) ui.chips.innerHTML = chips;
  setCaption(describe(T, i));
}

function setCaption(cap) {
  const key = cap.big + '|' + cap.small + '|' + !!cap.html;
  if (ui.capBig.dataset.key === key) return;
  ui.capBig.dataset.key = key;
  ui.capBig.innerHTML = cap.big || '&nbsp;';
  if (cap.html) ui.capSmall.innerHTML = cap.small || ''; else ui.capSmall.textContent = cap.small || '';
  ui.capBig.classList.toggle('err', !!cap.err);
  ui.capSmall.classList.toggle('err', !!cap.err);
  for (const el of [ui.capBig, ui.capSmall]) { el.classList.remove('cap-anim'); void el.offsetWidth; el.classList.add('cap-anim'); }
}

function followFocus() {
  const host = stage.host;
  let target = null;
  for (const [k, sp] of stage.sprites) {
    if (sp.dying) continue;
    if (k.startsWith('pt:') || k.startsWith('nt:') || k.startsWith('gr:') || (sp.cls && / (active|hot)\b/.test(' ' + sp.cls) && !k.startsWith('fs:'))) {
      target = sp; if (k.startsWith('pt:') || k.startsWith('gr:')) break;
    }
  }
  if (!target) return;
  const z = stage.zoom, t = target.to;
  const x = t.x * z, y = t.y * z, w = t.w * z, h = t.h * z;
  const overlay = getComputedStyle(ui.hud).position === 'absolute';
  const padT = overlay ? 110 : 10, padB = overlay ? 140 : 10;
  const vx = host.scrollLeft, vy = host.scrollTop, vw = host.clientWidth, vh = host.clientHeight;
  let nx = vx, ny = vy;
  if (x < vx + 20 || x + w > vx + vw - 20) nx = Math.max(0, x - vw / 2);
  if (y < vy + padT || y + h > vy + vh - padB) ny = Math.max(0, y - vh / 2);
  if (nx !== vx || ny !== vy) host.scrollTo({ left: nx, top: ny, behavior: 'smooth' });
}

function setPlaying(on) {
  P.playing = on;
  ui.play.textContent = on ? '❚❚' : '▶';
  clearTimeout(P.timer);
  if (on) loop();
}
function loop() {
  if (!P.playing || !P.T) return;
  if (P.i >= P.T.steps.length - 1) { setPlaying(false); return; }
  show(P.i + 1, tweenDur('play'));
  P.timer = setTimeout(loop, interval());
}
function togglePlay() {
  if (!P.T) return run();
  if (!P.playing && P.i >= P.T.steps.length - 1) show(0, tweenDur());
  setPlaying(!P.playing);
}
function step(d) { setPlaying(false); show(P.i + d, tweenDur()); }

// ---------------------------------------------------------------- running code: precomputed → local server → Pyodide
const runner = {
  server: null,                     // null = unknown, true/false after the first try
  worker: null, seq: 0, pending: new Map(), pyReady: false,
  async fetchTrace(slug) {
    if (LIB.cache.has(slug)) return LIB.cache.get(slug);
    const r = await fetch(`data/traces/${slug}.json`);
    if (!r.ok) throw new Error('trace not found');
    const t = await r.json();
    LIB.cache.set(slug, t);
    return t;
  },
  async viaServer(code) {
    if (this.server === false) return null;
    try {
      const r = await fetch('api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      if (!r.ok) { this.server = false; return null; }
      const j = await r.json();
      this.server = true;
      return j;
    } catch (e) { this.server = false; return null; }
  },
  startWorker() {
    if (this.worker) return;
    this.worker = new Worker('pyworker.js');
    this.worker.onmessage = e => {
      const { id, result, error, ready } = e.data;
      if (ready) this.pyReady = true;
      const p = this.pending.get(id);
      if (!p) return;
      this.pending.delete(id);
      clearTimeout(p.timer);
      if (error) p.reject(new Error(error)); else p.resolve(ready ? null : JSON.parse(result));
    };
    this.worker.onerror = e => { for (const p of this.pending.values()) p.reject(new Error(e.message || 'worker failed')); this.pending.clear(); };
  },
  viaPyodide(code) {
    this.startWorker();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.worker.terminate(); this.worker = null; this.pyReady = false;
        reject(new Error(this.pyReady ? 'Timed out (infinite loop?)' : 'Python took too long to load: check your connection'));
      }, this.pyReady ? 30000 : 120000);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, code });
      this.pyReady = this.pyReady;
    }).then(r => { this.pyReady = true; return r; });
  },
  async trace(code, onStatus) {
    const p = LIB.problem;
    if (p && code.trim() === p.code.trim()) return this.fetchTrace(p.slug);
    const s = await this.viaServer(code);
    if (s) return s;
    if (!this.pyReady) onStatus('Loading Python in your browser (first run only)…');
    else onStatus('Running your code…');
    return this.viaPyodide(code);
  },
};

async function run(opts = {}) {
  setPlaying(false);
  const code = pyCode();
  P.errLine = null;
  if (LIB.problem) store.set('pyviz.code.' + LIB.problem.slug, code === LIB.problem.code ? '' : code);
  ui.run.classList.add('busy'); ui.run.textContent = 'Tracing…';
  let res;
  try {
    res = await runner.trace(code, msg => setCaption({ big: '', small: `<span class="spin"></span>${esc(msg)}`, html: true }));
  } catch (e) {
    res = { steps: [], output: '', error: { msg: String(e.message || e), line: null } };
  }
  ui.run.classList.remove('busy'); ui.run.textContent = 'Visualize';
  ui.stale.classList.add('hidden');
  if (!res.steps || !res.steps.length) {
    P.T = null; stage.clear(); const empty = new Scene(); empty.measure(); stage.render(empty, 0);
    P.errLine = res.error && res.error.line;
    syncEditorLines();
    ui.title.innerHTML = ''; ui.chips.innerHTML = '';
    ui.capBig.dataset.key = '';
    setCaption({ big: esc(res.error ? res.error.msg : 'no steps recorded'), small: res.error && viewLine(res.error.line) ? `line ${viewLine(res.error.line)}` : '', err: true });
    ui.console.innerHTML = `<span class="err">${esc(res.error ? res.error.msg : '')}</span>`;
    ui.timeline.max = 0; ui.stepLbl.textContent = '0 / 0';
    return;
  }
  P.T = preprocess(res, code);
  stage.clear();
  stage.host.scrollTo(0, 0);
  if (P.autoFit) { P.fit = 1; stage.setZoom(1); }
  P.i = 0;
  show(0, 0);
  const startStep = +params.get('step');
  if (startStep && !run.used) { run.used = true; show(startStep - 1, 0); return; }
  if (P.autoplay && opts.autoplay !== false) setTimeout(() => setPlaying(true), 450);
}

// ---------------------------------------------------------------- problem library
const DIFF_ORDER = { Easy: 0, Medium: 1, Hard: 2 };
function patternOf(slug) {
  const prob = LIB.data.problems[slug];
  return LIB.data.patterns.find(p => p.key === prob.pattern);
}
function sectionOf(slug) {   // the section the user is browsing (refs included)
  const hint = LIB.section;
  if (hint && hint.items.includes(slug)) return hint;
  return patternOf(slug);
}
function seenSet() { try { return new Set(JSON.parse(store.get('pyviz.seen', '[]'))); } catch (e) { return new Set(); } }
function markSeen(slug) { const s = seenSet(); s.add(slug); store.set('pyviz.seen', JSON.stringify([...s])); }

function renderLibrary() {
  const D = LIB.data, q = LIB.query.trim().toLowerCase(), seen = seenSet();
  let html = '';
  const shownSet = new Set();
  for (const pat of D.patterns) {
    const items = pat.items.map(s => D.problems[s]).filter(p => {
      if (LIB.diff && p.diff !== LIB.diff) return false;
      if (!q) return true;
      return (p.title + ' ' + (p.num || '') + ' ' + pat.name + ' ' + p.q).toLowerCase().includes(q);
    });
    if (!items.length) continue;
    items.forEach(p => shownSet.add(p.slug));
    const open = q || LIB.diff || LIB.open.has(pat.key);
    html += `<div class="lsec${open ? ' open' : ''}" data-key="${pat.key}">
      <button class="lsec-h" aria-expanded="${open ? 'true' : 'false'}"><span class="car">▶</span><span>${esc(pat.name)}</span><span class="cnt">${items.length}</span></button>
      <div class="lsec-body">${q ? '' : `<div class="lsec-when">${esc(pat.when)}</div>`}
      ${items.map(p => `<a class="li${LIB.problem && LIB.problem.slug === p.slug && sectionOf(p.slug) === pat ? ' on' : ''}" href="#${p.slug}" data-sec="${pat.key}">
          <span class="n">${p.num || '·'}</span><span class="t">${esc(p.num ? p.title.replace(/^\d+\.\s*/, '') : p.title)}</span>
          ${seen.has(p.slug) ? '<span class="seen" title="watched">✓</span>' : ''}<span class="d ${p.diff.toLowerCase()}" title="${p.diff}"></span></a>`).join('')}
      </div></div>`;
  }
  ui.libList.innerHTML = html || '<div class="lib-empty">No problems match.</div>';
  ui.libCount.textContent = `${shownSet.size} problems`;
  const on = ui.libList.querySelector('.li.on');
  if (on && !q) on.scrollIntoView({ block: 'center' });
}
function openLib(open) {
  ui.lib.classList.toggle('open', open);
  ui.scrim.classList.toggle('hidden', !open);
  if (open) {
    if (LIB.problem) LIB.open.add(sectionOf(LIB.problem.slug).key);
    renderLibrary();
    if (!narrow()) setTimeout(() => ui.libSearch.focus(), 250);
  }
}

function renderProblemPanel(p) {
  const pat = sectionOf(p.slug), home = patternOf(p.slug);
  const items = pat.items, idx = items.indexOf(p.slug);
  const prevP = idx > 0 ? LIB.data.problems[items[idx - 1]] : null;
  const nextP = idx < items.length - 1 ? LIB.data.problems[items[idx + 1]] : null;
  const links = [];
  for (const v of p.v || []) links.push(`<a class="watch" href="${esc(v)}" target="_blank" rel="noopener">▶ Video walkthrough</a>`);
  if (p.lc) links.push(`<a href="${esc(p.lc)}" target="_blank" rel="noopener">Open on LeetCode ↗</a>`);
  ui.panel.innerHTML = `
    <div class="pmeta"><span class="diff ${p.diff.toLowerCase()}">${p.diff}</span>
      <button class="ppat" data-pat="${home.key}">${esc(home.name)}</button>
      ${pat !== home ? `<button class="ppat" data-pat="${pat.key}">${esc(pat.name)}</button>` : ''}</div>
    <h2>${esc(p.title)}</h2>
    ${(p.e && p.e.length ? p.e : [p.q]).map(t => /^Example:/.test(t)
      ? `<div class="pex"><span>Example</span>${esc(t.replace(/^Example:\s*/, ''))}</div>`
      : `<p>${esc(t)}</p>`).join('')}
    ${links.length ? `<div class="plinks">${links.join('')}</div>` : ''}
    <button class="askbtn" data-ask>💬 Have a doubt? Ask in Chat</button>
    <div class="pnav">
      ${prevP ? `<button data-go="${prevP.slug}" title="${esc(prevP.title)}">← ${esc(prevP.title)}</button>` : '<span></span>'}
      ${nextP ? `<button data-go="${nextP.slug}" title="${esc(nextP.title)}">${esc(nextP.title)} →</button>` : ''}
    </div>`;
  ui.panel.scrollTop = 0;
}

// ---------------------------------------------------------------- chat (asks Claude; works when the page runs on claude.ai)
const CHAT = { log: $('chatLog'), form: $('chatForm'), input: $('chatIn'), send: $('chatSend'), busy: null, backend: null, probe: null, forceSetup: false };
const CHAT_SUGGEST = [
  'Explain the question in simple words',
  'Why did this step happen?',
  'Walk me through the code line by line',
  'What is the time and space complexity?',
];
const chatKey = () => 'pyviz.chat.' + (LIB.problem ? LIB.problem.slug : 'scratch');
const chatMem = new Map();   // in-memory copy, in case localStorage is blocked
function chatMsgs(key = chatKey()) {
  if (!chatMem.has(key)) { let m = []; try { m = JSON.parse(store.get(key, '[]')) || []; } catch (e) { /* ignore */ } chatMem.set(key, m); }
  return chatMem.get(key).slice();
}
function saveChat(msgs, key = chatKey()) { msgs = msgs.slice(-30); chatMem.set(key, msgs); store.set(key, JSON.stringify(msgs)); }

/** small, safe markdown: code blocks, inline code, bold, lists, paragraphs */
function mdLite(src) {
  const parts = String(src).split(/```[\w+#-]*\n?/);
  return parts.map((part, k) => {
    if (k % 2) return `<pre>${esc(part.replace(/\n$/, ''))}</pre>`;
    const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    let html = '', list = null;
    for (const line of part.split('\n')) {
      const li = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)/);
      if (li) {
        const tag = li[1] ? 'ol' : 'ul';
        if (list !== tag) { if (list) html += `</${list}>`; html += `<${tag}>`; list = tag; }
        html += `<li>${inline(li[2])}</li>`;
        continue;
      }
      if (list) { html += `</${list}>`; list = null; }
      const h = line.match(/^#{1,4}\s+(.*)/);
      if (h) html += `<p><b>${inline(h[1])}</b></p>`;
      else if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
    if (list) html += `</${list}>`;
    return html;
  }).join('');
}

function stepContext() {
  const T = P.T;
  if (!T || !T.steps.length) return 'The animation has not run yet.';
  const st = T.steps[P.i], line = st.line ? (T.lines[st.line - 1] || '').trim() : '';
  const txt = el => (el.textContent || '').replace(/\s+/g, ' ').trim();
  return [
    `The learner is looking at step ${P.i + 1} of ${T.steps.length}.`,
    line ? `Line ${st.line} just ran: ${line}` : '',
    txt(ui.title) ? `Inputs: ${txt(ui.title)}` : '',
    txt(ui.chips) ? `Variables: ${txt(ui.chips)}` : '',
    txt(ui.capBig) ? `Caption: ${txt(ui.capBig)}${txt(ui.capSmall) ? ' · ' + txt(ui.capSmall) : ''}` : '',
    T.output ? `Printed so far: ${T.output.slice(0, st.out).trim().slice(-300)}` : '',
  ].filter(Boolean).join('\n');
}
function chatPrompt(question, first) {
  const p = LIB.problem, lang = LANGS[LANG.cur].name;
  const head = first ? [
    'You are a patient tutor inside PyViz, an app that animates LeetCode solutions step by step.',
    'Answer the learner\'s doubt clearly and briefly: plain words, short paragraphs or bullet points, small concrete examples, and the real values from the current step when they help.',
    'Do not repeat the whole problem back. Only write code when asked; when you do, write it in ' + lang + '.',
    '',
    p ? `Problem: ${p.title} (${p.diff})\n${(p.e && p.e.length ? p.e : [p.q]).join('\n')}` : 'The learner is running their own code.',
    '',
    'Python code the animation runs:',
    pyCode().trimEnd(),
    LANG.cur !== 'py' ? `\nThe learner is viewing the ${lang} version of this code.` : '',
  ].join('\n') + '\n\n' : '';
  return `${head}Current state of the animation:\n${stepContext()}\n\nLearner's question: ${question}`;
}

/** where answers come from: the local server (Gemini / DeepSeek key on this PC) or Claude on claude.ai */
async function localSample(messages, { onText, signal } = {}) {
  const r = await fetch('api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }), signal });
  if (!r.ok) { let m = 'HTTP ' + r.status; try { m = (await r.json()).error || m; } catch (e) { /* ignore */ } throw { message: m }; }
  const rd = r.body.getReader(), dec = new TextDecoder();
  let text = '';
  try {
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
      if (onText) onText({ text });
    }
  } catch (e) { throw { text, message: (e && e.message) || 'connection lost' }; }
  return { text, truncated: false };
}
function chatBackend(force) {
  if (!CHAT.probe || force) CHAT.probe = (async () => {
    const st = await fetch('api/chat/status', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (st && st.ready) return { kind: 'local', name: st.name, status: st, sample: localSample };
    if (st) return { kind: 'setup', name: 'AI', status: st };
    const s = await claudeSample();
    return s ? { kind: 'claude', name: 'Claude', sample: s } : { kind: 'none', name: 'AI' };
  })().then(be => (CHAT.backend = be));
  return CHAT.probe;
}
function setupHtml(be) {
  const st = be.status || {};
  if (!st.canSetKey) return `<div class="chat-setup"><p><b>Chat needs an API key.</b> Open the app on the PC that runs the server, go to the Chat tab and add a Gemini or DeepSeek key there. Then this device can chat too.</p></div>`;
  return `<div class="chat-setup">
    <p><b>Chat on this PC uses your own API key</b> for Gemini or DeepSeek.</p>
    <div class="keyrow">
      <select id="chatProv" aria-label="Provider">
        <option value="gemini"${st.provider === 'gemini' ? ' selected' : ''}>Gemini</option>
        <option value="deepseek"${st.provider === 'deepseek' ? ' selected' : ''}>DeepSeek</option>
      </select>
      <input id="chatKeyIn" type="password" placeholder="Paste your API key" autocomplete="off" spellcheck="false">
      <button type="button" class="btn primary" data-savekey>Save</button>
    </div>
    <p class="chat-hint">Get a key: <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Gemini (has a free tier)</a> · <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener">DeepSeek</a>. It is saved in <code>chat_config.json</code> next to server.py and is only sent from this PC to that provider, never to the page.</p>
    ${CHAT.forceSetup ? '<p class="chat-hint"><button type="button" class="linkbtn" data-cancelkey>Cancel</button></p>' : ''}
  </div>`;
}

function renderChat() {
  const msgs = chatMsgs(), be = CHAT.backend || { kind: 'unknown', name: 'AI' };
  const setup = be.kind === 'setup' || (CHAT.forceSetup && be.status && be.status.canSetKey) ? setupHtml(be) : '';
  const who = be.kind === 'local' || be.kind === 'claude' ? be.name : 'The AI';
  if (!msgs.length) {
    CHAT.log.innerHTML = `<div class="chat-empty">
      ${setup}
      <p><b>Have a doubt?</b> Ask about the question, the code, or the step on screen. ${esc(who)} sees the problem, the code and the current step.</p>
      ${be.kind === 'setup' ? '' : `<div class="chat-sugg">${CHAT_SUGGEST.map(s => `<button type="button" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
      ${be.kind === 'none' ? '<p class="chat-off">Chat works in the claude.ai version, or locally through <code>python server.py</code> with a Gemini or DeepSeek key.</p>' : ''}
    </div>`;
  } else {
    CHAT.log.innerHTML = setup + msgs.map(m => m.role === 'user'
      ? `<div class="msg me">${esc(m.text)}</div>`
      : `<div class="msg ai${m.err ? ' err' : ''}">${mdLite(m.text)}</div>`).join('')
      + `<div class="chat-tools"><button type="button" data-clear>Clear chat</button></div>`;
  }
  const tools = CHAT.log.querySelector('.chat-tools') || CHAT.log.querySelector('.chat-empty');
  if (be.kind === 'local' && tools) {
    const by = document.createElement('div');
    by.className = 'chat-by';
    by.innerHTML = `Answers by ${esc(be.name)} (${esc(be.status.model)})${be.status.canSetKey ? ' · <button type="button" class="linkbtn" data-changekey>change key</button>' : ''}`;
    tools.append(by);
  }
  CHAT.log.scrollTop = CHAT.log.scrollHeight;
  CHAT.send.textContent = CHAT.busy ? 'Stop' : 'Send';
}
async function saveKey() {
  const key = ($('chatKeyIn') || {}).value || '', provider = ($('chatProv') || {}).value;
  if (!key.trim()) { $('chatKeyIn').focus(); return; }
  const r = await fetch('api/chat/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, key: key.trim() }) }).catch(() => null);
  if (!r || !r.ok) { alert('Could not save the key. Is server.py running on this PC?'); return; }
  CHAT.forceSetup = false;
  await chatBackend(true);
  renderChat();
}

async function askChat(question) {
  question = question.trim();
  if (!question || CHAT.busy) return;
  const slug = chatKey(), msgs = chatMsgs();
  const first = !msgs.some(m => m.role === 'user');
  msgs.push({ role: 'user', text: question, sent: chatPrompt(question, first) });
  saveChat(msgs);
  CHAT.input.value = ''; autoGrow();
  renderChat();
  const bubble = document.createElement('div');
  bubble.className = 'msg ai';
  bubble.innerHTML = '<span class="spin"></span>Thinking…';
  CHAT.log.querySelector('.chat-tools')?.before(bubble);
  CHAT.log.scrollTop = CHAT.log.scrollHeight;
  const be = await chatBackend(), sample = be.sample;
  let reply, err = false;
  if (!sample) {
    reply = be.kind === 'setup' ? 'Add a Gemini or DeepSeek API key first (above), then ask again.'
      : 'Chat works in the claude.ai version, or locally through `python server.py` with a Gemini or DeepSeek key.';
    err = true;
  } else {
    const ctrl = new AbortController();
    CHAT.busy = ctrl; CHAT.send.textContent = 'Stop';
    const history = msgs.map(m => ({ role: m.role, content: m.role === 'user' ? m.sent : m.text })).filter(m => !m.err);
    try {
      const res = await sample(history.slice(-16), {
        modelTier: 'default', cache: false, signal: ctrl.signal,
        onText: ({ text }) => { if (chatKey() === slug) { bubble.innerHTML = mdLite(text); CHAT.log.scrollTop = CHAT.log.scrollHeight; } },
      });
      reply = (res.text || '').trim() + (res.truncated ? '\n\n(The answer was cut short. Ask me to continue.)' : '');
    } catch (e) {
      const partial = e && e.text ? e.text.trim() : '';
      if (ctrl.signal.aborted) reply = partial ? partial + '\n\n(stopped)' : '(stopped)';
      else {
        err = true;
        reply = be.kind === 'local' ? (e && e.text ? e.text.trim() + '\n\n' : '') + ((e && e.message) || 'Something went wrong.')
          : e && e.code === 'not_granted' ? 'Claude was not allowed to answer. Allow it when the page asks, then try again.'
          : e && e.code === 'rate_limited' ? 'Claude is busy right now. Try again in a minute.'
          : 'Something went wrong: ' + ((e && e.message) || 'unknown error');
      }
    }
    CHAT.busy = null;
  }
  // the learner may have switched problems while waiting: save into the conversation that asked
  const all = chatMsgs(slug);
  all.push(err ? { role: 'assistant', text: reply, err: true } : { role: 'assistant', text: reply });
  if (err) { const u = all.length - 2; if (all[u] && all[u].role === 'user') all[u].err = true; }
  saveChat(all, slug);
  renderChat();
}
function autoGrow() { CHAT.input.style.height = 'auto'; CHAT.input.style.height = Math.min(CHAT.input.scrollHeight, 140) + 'px'; }

CHAT.form.addEventListener('submit', e => { e.preventDefault(); if (CHAT.busy) CHAT.busy.abort(); else askChat(CHAT.input.value); });
CHAT.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); CHAT.form.requestSubmit(); } });
CHAT.input.addEventListener('input', autoGrow);
CHAT.log.addEventListener('click', e => {
  const q = e.target.closest('[data-q]');
  if (q) { askChat(q.dataset.q); return; }
  if (e.target.closest('[data-clear]')) { if (!CHAT.busy) { saveChat([]); renderChat(); } return; }
  if (e.target.closest('[data-savekey]')) { saveKey(); return; }
  if (e.target.closest('[data-changekey]')) { CHAT.forceSetup = true; renderChat(); CHAT.log.scrollTop = 0; return; }
  if (e.target.closest('[data-cancelkey]')) { CHAT.forceSetup = false; renderChat(); }
});
CHAT.log.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'chatKeyIn') { e.preventDefault(); saveKey(); } });

function selectTab(name) {
  for (const t of document.querySelectorAll('.tab')) t.classList.toggle('on', t.dataset.tab === name);
  for (const pnl of document.querySelectorAll('.panel')) pnl.classList.toggle('hidden', pnl.dataset.panel !== name);
  if (name === 'code') editor.refresh();
  if (name === 'chat') {
    renderChat();
    if (!narrow()) CHAT.input.focus();
    if (!CHAT.probe) chatBackend().then(() => renderChat());
  }
  store.set('pyviz.tab', name);
}

function loadProblem(slug, opts = {}) {
  const p = LIB.data && LIB.data.problems[slug];
  if (!p) return false;
  LIB.problem = p;
  document.title = `${p.title} · PyViz`;
  ui.prob.textContent = p.title;
  ui.diff.textContent = p.diff;
  ui.diff.className = 'diff ' + p.diff.toLowerCase();
  updateFileName();
  const saved = store.get('pyviz.code.' + slug, '');
  if (LANG.cur === 'py') editor.value = saved || p.code;
  else { LANG.py = saved || p.code; showTranslation(); }
  renderProblemPanel(p);
  if (!$('chatPanel').classList.contains('hidden')) renderChat();
  markSeen(slug);
  if (ui.lib.classList.contains('open')) renderLibrary();
  run({ autoplay: opts.autoplay });
  return true;
}

function goTo(slug) {
  if (location.hash.slice(1) === slug) loadProblem(slug);
  else location.hash = slug;
}

// ---------------------------------------------------------------- wiring
editor.onRun = run;
editor.onChange = () => {
  if (P.T) ui.stale.classList.remove('hidden');
  if (LIB.problem) store.set('pyviz.code.' + LIB.problem.slug, editor.value === LIB.problem.code ? '' : editor.value);
};
editor.onGutter = ln => {
  ln = pyLineOf(ln);
  if (!P.T || !ln) return;
  const n = P.T.steps.length;
  for (let k = 1; k <= n; k++) { const j = (P.i + k) % n; if (executedLine(P.T, j) === ln) { setPlaying(false); show(j, tweenDur()); return; } }
};
ui.run.onclick = () => { if (narrow() && document.querySelector('.tab.on').dataset.tab === 'problem') selectTab('code'); run(); };
ui.play.onclick = togglePlay;
$('nextBtn').onclick = () => step(1);
$('prevBtn').onclick = () => step(-1);
$('firstBtn').onclick = () => { setPlaying(false); show(0, tweenDur()); };
$('lastBtn').onclick = () => { setPlaying(false); if (P.T) show(P.T.steps.length - 1, tweenDur()); };
$('resetBtn').onclick = () => {
  if (!LIB.problem) return;
  if (LANG.cur === 'py') editor.value = LIB.problem.code; else { LANG.py = LIB.problem.code; showTranslation(); }
  store.set('pyviz.code.' + LIB.problem.slug, ''); run();
};
LANG.sel.onchange = () => setLang(LANG.sel.value);
ui.timeline.addEventListener('input', () => { setPlaying(false); show(+ui.timeline.value, tweenDur('scrub')); });
ui.speed.onchange = () => { P.speed = +ui.speed.value; store.set('pyviz.speed', ui.speed.value); };
$('zoomIn').onclick = () => { P.autoFit = false; stage.setZoom(stage.zoom + 0.1); if (P.T) show(P.i, 200); };
$('zoomOut').onclick = () => { P.autoFit = false; stage.setZoom(stage.zoom - 0.1); if (P.T) show(P.i, 200); };
stage.host.addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  P.autoFit = false;
  stage.setZoom(stage.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  if (P.T) show(P.i, 0);
}, { passive: false });
let resizeT = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { P.fit = 1; if (P.T) show(P.i, 250); }, 150); });

// swipe left / right on the stage to step
(() => {
  let sx = 0, sy = 0, st = 0;
  stage.host.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); }, { passive: true });
  stage.host.addEventListener('touchend', e => {
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Date.now() - st < 600 && Math.abs(dx) > 45 && Math.abs(dy) < Math.abs(dx) * 0.6) step(dx < 0 ? 1 : -1);
  }, { passive: true });
})();

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ui.lib.classList.contains('open')) { openLib(false); return; }
  if (e.target === editor.ta || e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
    if (e.target.tagName === 'INPUT' && e.target.type === 'range' && e.key === ' ') { e.preventDefault(); togglePlay(); }
    return;
  }
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'Home') { setPlaying(false); show(0, tweenDur()); }
  else if (e.key === 'End') { setPlaying(false); if (P.T) show(P.T.steps.length - 1, tweenDur()); }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run();
  else if (e.key === '/' ) { e.preventDefault(); openLib(true); }
});

for (const t of document.querySelectorAll('.tab')) t.onclick = () => selectTab(t.dataset.tab);
$('libBtn').onclick = () => openLib(!ui.lib.classList.contains('open'));
$('libClose').onclick = () => openLib(false);
ui.scrim.onclick = () => openLib(false);
ui.libSearch.addEventListener('input', () => { LIB.query = ui.libSearch.value; renderLibrary(); });
$('libFilters').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  LIB.diff = b.dataset.d;
  for (const c of document.querySelectorAll('#libFilters .chip')) c.classList.toggle('on', c === b);
  renderLibrary();
});
ui.libList.addEventListener('click', e => {
  const h = e.target.closest('.lsec-h');
  if (h) {
    const sec = h.parentElement, key = sec.dataset.key;
    if (LIB.open.has(key)) LIB.open.delete(key); else LIB.open.add(key);
    sec.classList.toggle('open');
    h.setAttribute('aria-expanded', sec.classList.contains('open') ? 'true' : 'false');
    return;
  }
  const a = e.target.closest('.li');
  if (a) {
    LIB.section = LIB.data.patterns.find(p => p.key === a.dataset.sec);
    openLib(false);
  }
});
ui.panel.addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (go) { goTo(go.dataset.go); return; }
  if (e.target.closest('[data-ask]')) { selectTab('chat'); return; }
  const pat = e.target.closest('[data-pat]');
  if (pat) { LIB.open.add(pat.dataset.pat); LIB.section = LIB.data.patterns.find(p => p.key === pat.dataset.pat); openLib(true); }
});
window.addEventListener('hashchange', () => {
  const slug = location.hash.slice(1);
  if (slug && (!LIB.problem || LIB.problem.slug !== slug)) loadProblem(slug);
});

(() => {   // splitter
  const sp = $('splitter'), left = $('leftPane');
  let drag = false;
  sp.addEventListener('mousedown', e => { drag = true; sp.classList.add('drag'); e.preventDefault(); });
  window.addEventListener('mousemove', e => { if (drag) left.style.width = clamp(e.clientX / window.innerWidth * 100, 20, 75) + '%'; });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    drag = false; sp.classList.remove('drag');
    P.fit = 1;
    if (P.T) show(P.i, 250);
  });
})();

(async () => {   // init
  const sp = params.get('speed') || store.get('pyviz.speed', '');
  if (sp) { ui.speed.value = sp; P.speed = +sp || 1; }
  if (params.get('autoplay') === '0') P.autoplay = false;
  if (params.get('zoom')) { P.autoFit = false; stage.setZoom(+params.get('zoom')); }
  selectTab(params.get('tab') || store.get('pyviz.tab', 'problem'));
  const lang = params.get('lang') || store.get('pyviz.lang', 'py');
  if (LANGS[lang] && lang !== 'py') applyLangUi(lang);
  setCaption({ big: '', small: '<span class="spin"></span>Loading problems…', html: true });
  try {
    const r = await fetch('data/problems.json');
    LIB.data = await r.json();
  } catch (e) {
    setCaption({ big: 'Could not load the problem library', small: 'Open this page through the server (python server.py) or the published link.', err: true });
    return;
  }
  const slug = location.hash.slice(1) || params.get('ex');
  if (!(slug && loadProblem(slug))) {
    loadProblem('1-two-sum', { autoplay: false });
    if (!params.get('nolib')) openLib(true);
  }
})();
