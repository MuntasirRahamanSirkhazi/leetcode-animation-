"""Print the Python code of every problem in one set: python tools/show_code.py problems/02_two_pointers.txt"""
import re
import sys

sys.stdout.reconfigure(encoding="utf-8")
s = open(sys.argv[1], encoding="utf-8").read()
for b in re.split(r"^### ", s, flags=re.M)[1:]:
    head, _, rest = b.partition("\n")
    if head.startswith("@ref"):
        continue
    print("### " + head.split("|")[0].strip())
    print(rest.split("\n---\n", 1)[1].rstrip())
    print()
