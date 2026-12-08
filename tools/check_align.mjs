// Show how each converted line is matched to a Python line.
//   node tools/check_align.mjs <slug> [java|cpp|js]      one problem, line by line
//   node tools/check_align.mjs --all                     coverage summary for every problem
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const app = fs.readFileSync(path.join(ROOT, 'static/app.js'), 'utf8');
const start = app.indexOf('const words = s =>');
const end = app.indexOf('class Editor {');
const esc = s => s;
// eslint-disable-next-line no-new-func
const { alignLines } = new Function('esc', app.slice(start, end) + '\nreturn { alignLines };')(esc);

const probs = JSON.parse(fs.readFileSync(path.join(ROOT, 'static/data/problems.json'), 'utf8')).problems;
const codeDir = path.join(ROOT, 'static/data/code');

function report(slug, lang, verbose) {
  const file = path.join(codeDir, slug + '.json');
  if (!fs.existsSync(file)) return null;
  const conv = JSON.parse(fs.readFileSync(file, 'utf8'))[lang];
  if (!conv) return null;
  const py = probs[slug].code;
  const { toPy, fromPy } = alignLines(py, conv);
  const pyLines = py.split('\n');
  // python lines that actually do something (not blank / comment / pure def of a test helper)
  const real = pyLines.map((t, i) => [t.trim(), i + 1]).filter(([t]) => t && !t.startsWith('#'));
  const missed = real.filter(([, ln]) => !fromPy.has(ln));
  if (verbose) {
    conv.split('\n').forEach((t, i) => {
      const p = toPy.get(i + 1);
      console.log(`${String(i + 1).padStart(3)} ${p ? String(p).padStart(3) : '  .'} | ${t.padEnd(70).slice(0, 70)} | ${p ? pyLines[p - 1].trim().slice(0, 50) : ''}`);
    });
    console.log('python lines with no match:', missed.map(([t, ln]) => `${ln}: ${t}`).join('\n   '));
  }
  return { missed: missed.length, total: real.length };
}

const [arg, lang] = process.argv.slice(2);
if (arg === '--all') {
  let worst = [];
  for (const slug of Object.keys(probs)) for (const l of ['java', 'cpp', 'js']) {
    const r = report(slug, l, false);
    if (r) worst.push([r.missed / r.total, slug, l, r.missed, r.total]);
  }
  worst.sort((a, b) => b[0] - a[0]);
  for (const w of worst.slice(0, 25)) console.log(`${(w[0] * 100).toFixed(0).padStart(3)}% unmatched  ${w[3]}/${w[4]}  ${w[1]} ${w[2]}`);
  console.log(`${worst.length} conversions checked`);
} else {
  report(arg, lang || 'java', true);
}
