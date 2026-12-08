"""
Replace (or add) problem code in problems/*.txt from a "swap" file.

Swap file format:
    @@@ <slug>                                   replace the code of an existing problem
    <code ...>

    @@@ <new-slug> | <Title> | <Difficulty> | after=<slug>     add a new problem after <slug>
    Q: optional statement          (if omitted, Q/I/V are copied from <slug>)
    I: optional idea
    ---
    <code ...>

    python tools/swap_code.py swaps/03_fast_slow.txt
"""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main(path):
    text = open(path, encoding="utf-8").read().replace("\r\n", "\n")
    swaps, adds = {}, []
    for block in re.split(r"^@@@ ", text, flags=re.M)[1:]:
        head, _, body = block.partition("\n")
        fields = [f.strip() for f in head.split("|")]
        if len(fields) == 1:
            swaps[fields[0]] = body.strip("\n") + "\n"
            continue
        slug, title, diff, after = fields[0], fields[1], fields[2], fields[3].replace("after=", "").strip()
        meta, sep, code = body.partition("\n---\n")
        if not sep:
            meta, code = "", body
        adds.append((slug, title, diff, after, meta.strip("\n"), code.strip("\n") + "\n"))

    done = set()
    files = sorted(glob.glob(os.path.join(ROOT, "problems", "*.txt")))
    for f in files:
        src = open(f, encoding="utf-8").read().replace("\r\n", "\n")
        parts = re.split(r"(^### .*$)", src, flags=re.M)
        changed = False
        # replacements
        for i in range(1, len(parts), 2):
            slug = parts[i][4:].split("|")[0].strip()
            if slug in swaps:
                meta, sep, _ = parts[i + 1].partition("\n---\n")
                if sep:
                    parts[i + 1] = meta + "\n---\n" + swaps[slug] + "\n"
                    done.add(slug)
                    changed = True
        # additions (inserted after their base problem; re-running replaces an earlier addition)
        for slug, title, diff, after, meta, code in adds:
            existing = [i for i in range(1, len(parts), 2) if parts[i][4:].split("|")[0].strip() == slug]
            for i in reversed(existing):
                del parts[i:i + 2]
            base = [i for i in range(1, len(parts), 2) if parts[i][4:].split("|")[0].strip() == after]
            if not base:
                continue
            i = base[0]
            if not meta:
                meta = "\n".join(l for l in parts[i + 1].partition("\n---\n")[0].split("\n") if l[:2] in ("Q:", "I:", "V:"))
            block = f"\n{meta}\n---\n{code}\n"
            parts[i + 2:i + 2] = [f"### {slug} | {title} | {diff}", block]
            done.add(slug)
            changed = True
        if changed:
            open(f, "w", encoding="utf-8").write("".join(parts))
    wanted = set(swaps) | {a[0] for a in adds}
    missing = wanted - done
    print(f"updated {len(done)} problems" + (f"; NOT FOUND: {sorted(missing)}" if missing else ""))


if __name__ == "__main__":
    main(sys.argv[1])
