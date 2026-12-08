"""
Build the problem library.

    python build.py

Reads problems/*.txt, traces every solution with tracer.py and writes:
  static/data/problems.json        patterns + problem metadata + code
  static/data/traces/<slug>.json   precomputed animation for each problem
  static/pyworker.js               in-browser Python (Pyodide) runner with tracer.py embedded
  static/data/code/<slug>.json     C++ / Java / JavaScript versions from translations/*.txt

    python build.py --code           rebuild only the C++ / Java / JavaScript versions
"""
import glob
import json
import os
import re
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
import tracer  # noqa: E402

OUT = os.path.join(ROOT, "static", "data")
TRACES = os.path.join(OUT, "traces")
PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/"


def parse(path):
    text = open(path, encoding="utf-8").read().replace("\r\n", "\n")
    head, *blocks = re.split(r"^### ", text, flags=re.M)
    pat = {"tips": [], "items": []}
    for line in head.splitlines():
        m = re.match(r"@(\w+)\s+(.*)", line)
        if not m:
            continue
        k, v = m.group(1), m.group(2).strip()
        if k == "tip":
            pat["tips"].append(v)
        else:
            pat[k] = v
    problems = []
    for b in blocks:
        first, _, rest = b.partition("\n")
        first = first.strip()
        if first.startswith("@ref "):
            pat["items"].append(first[5:].strip())
            continue
        slug, title, diff = [s.strip() for s in first.split("|")]
        meta, sep, code = rest.partition("\n---\n")
        if not sep:
            raise SystemExit(f"{path}: problem {slug} has no --- separator")
        p = {"slug": slug, "title": title, "diff": diff, "pattern": pat["key"], "q": "", "e": [], "i": "", "v": []}
        for line in meta.splitlines():
            if line.startswith("Q:"):
                p["q"] += line[2:].strip()
            elif line.startswith("E:"):
                p["e"].append(line[2:].strip())
            elif line.startswith("I:"):
                p["i"] += (" " if p["i"] else "") + line[2:].strip()
            elif line.startswith("V:"):
                p["v"].append(line[2:].strip())
        p["code"] = code.strip("\n") + "\n"
        m = re.match(r"(\d+)\.\s+(.*)", title)
        if m:
            p["num"] = int(m.group(1))
            name = re.sub(r"[^a-z0-9 -]", "", m.group(2).lower()).strip()
            p["lc"] = "https://leetcode.com/problems/" + re.sub(r"[\s-]+", "-", name) + "/"
        problems.append(p)
        pat["items"].append(slug)
    return pat, problems


LANGS = ("java", "cpp", "js")


def build_code(problems):
    """translations/*.txt -> static/data/code/<slug>.json  ({"java": ..., "cpp": ..., "js": ...})"""
    out = os.path.join(OUT, "code")
    os.makedirs(out, exist_ok=True)
    done, keep = {}, set()
    for path in sorted(glob.glob(os.path.join(ROOT, "translations", "*.txt"))):
        text = open(path, encoding="utf-8").read().replace("\r\n", "\n")
        for block in re.split(r"^### ", text, flags=re.M)[1:]:
            slug, _, body = block.partition("\n")
            slug = slug.strip()
            if slug not in problems:
                raise SystemExit(f"{os.path.basename(path)}: unknown problem {slug}")
            parts = re.split(r"^--- (java|cpp|js)[ \t]*$", body, flags=re.M)
            langs = {parts[i]: parts[i + 1].strip("\n") + "\n" for i in range(1, len(parts) - 1, 2)}
            if slug in done:
                raise SystemExit(f"{slug} converted twice")
            done[slug] = langs
            with open(os.path.join(out, slug + ".json"), "w", encoding="utf-8") as f:
                json.dump(langs, f, ensure_ascii=False, separators=(",", ":"))
            keep.add(slug + ".json")
    for f in os.listdir(out):
        if f not in keep:
            os.remove(os.path.join(out, f))
    missing = [s for s in problems if set(done.get(s, {})) != set(LANGS)]
    print(f"code: {len(done)} problems converted" + (f"; incomplete or missing: {len(missing)}" if missing else ", all complete"))
    return missing


def load_problems():
    patterns, problems = [], {}
    for path in sorted(glob.glob(os.path.join(ROOT, "problems", "*.txt"))):
        pat, probs = parse(path)
        patterns.append(pat)
        for p in probs:
            if p["slug"] in problems:
                raise SystemExit(f"duplicate slug {p['slug']}")
            problems[p["slug"]] = p
    return patterns, problems


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    os.makedirs(TRACES, exist_ok=True)
    patterns, problems = load_problems()
    if "--code" in sys.argv:          # only rebuild the C++ / Java / JavaScript versions
        missing = build_code(problems)
        if "-v" in sys.argv:
            print("missing:", " ".join(missing))
        return
    build_code(problems)
    for pat in patterns:
        for s in pat["items"]:
            if s not in problems:
                raise SystemExit(f"{pat['name'] if 'name' in pat else pat['key']}: unknown ref {s}")

    bad, total_bytes = [], 0
    keep = set()
    for slug, p in problems.items():
        t = time.time()
        res = tracer.run(p["code"])
        data = json.dumps(res, separators=(",", ":"), default=str)
        with open(os.path.join(TRACES, slug + ".json"), "w", encoding="utf-8") as f:
            f.write(data)
        keep.add(slug + ".json")
        total_bytes += len(data)
        p["steps"] = len(res["steps"])
        p["output"] = res["output"].strip()[:200]
        flag = ""
        if res["error"] or res["truncated"] or not res["steps"]:
            flag = "  <-- " + (res["error"]["msg"] if res["error"] else "TRUNCATED")
            bad.append(slug)
        print(f"{slug[:52]:52s} {len(res['steps']):5d} steps {len(data) // 1024:5d} KB "
              f"{time.time() - t:5.2f}s  out={p['output'][:38]!r}{flag}")
    for f in os.listdir(TRACES):           # remove traces of deleted problems
        if f not in keep:
            os.remove(os.path.join(TRACES, f))

    index = {
        "patterns": [{"key": p["key"], "name": p["pattern"], "when": p.get("when", ""), "tips": p["tips"], "items": p["items"]}
                     for p in patterns],
        "problems": problems,
    }
    with open(os.path.join(OUT, "problems.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, separators=(",", ":"), ensure_ascii=False)

    src = open(os.path.join(ROOT, "tracer.py"), encoding="utf-8").read()
    worker = (
        "// generated by build.py: runs user code in the browser with Pyodide + tracer.py\n"
        f"const PYODIDE = {json.dumps(PYODIDE)};\n"
        f"const TRACER_SRC = {json.dumps(src)};\n"
        "let ready = null;\n"
        "function boot() {\n"
        "  if (!ready) ready = (async () => {\n"
        "    importScripts(PYODIDE + 'pyodide.js');\n"
        "    const py = await loadPyodide({ indexURL: PYODIDE });\n"
        "    py.FS.writeFile('/home/pyodide/tracer.py', TRACER_SRC);\n"
        "    py.runPython('import sys, json\\nsys.path.insert(0, \"/home/pyodide\")\\nimport tracer');\n"
        "    return py;\n"
        "  })();\n"
        "  return ready;\n"
        "}\n"
        "self.onmessage = async (e) => {\n"
        "  const { id, code } = e.data;\n"
        "  try {\n"
        "    const py = await boot();\n"
        "    if (code === null) { self.postMessage({ id, ready: true }); return; }\n"
        "    py.globals.set('USER_CODE', code);\n"
        "    const out = py.runPython('json.dumps(tracer.run(USER_CODE), default=str)');\n"
        "    self.postMessage({ id, result: out });\n"
        "  } catch (err) {\n"
        "    self.postMessage({ id, error: String(err && err.message || err) });\n"
        "  }\n"
        "};\n"
    )
    with open(os.path.join(ROOT, "static", "pyworker.js"), "w", encoding="utf-8") as f:
        f.write(worker)

    n = len(problems)
    print(f"\n{len(patterns)} patterns, {n} problems, traces {total_bytes / 1e6:.1f} MB")
    if bad:
        print("PROBLEMS WITH ISSUES:", ", ".join(bad))
        sys.exit(1)


if __name__ == "__main__":
    main()
