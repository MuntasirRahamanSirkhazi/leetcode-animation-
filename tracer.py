"""
Execution tracer for the Python visualizer.

Runs user code under sys.settrace and records a snapshot of every step:
the call stack (with local variables) and every heap object reachable from it.

Usage (used by server.py):  python tracer.py < {"code": "..."}  > trace json
"""
import builtins
import functools
import io
import json
import math
import sys
import traceback
import types

MAX_STEPS = 4000
MAX_ITEMS = 200          # items shown per container
MAX_OBJECTS = 600        # heap objects per step
MAX_STR = 300
MAX_STDOUT = 100_000
FILENAME = "<code>"

PRELUDE = r'''
from typing import *
from collections import *
from heapq import *
from bisect import *
from functools import lru_cache, cache, reduce, cmp_to_key
from itertools import *
from math import inf, gcd, sqrt, ceil, floor, log2
import heapq, bisect, math, collections, itertools, functools, string, random, re, operator

class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next
    def __repr__(self):
        return f"ListNode({self.val})"

class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right
    def __repr__(self):
        return f"TreeNode({self.val})"

class Node:
    """doubly linked list node (used by the doubly linked list notes)"""
    def __init__(self, val=0, prev=None, next=None):
        self.val = val
        self.prev = prev
        self.next = next
    def __repr__(self):
        return f"Node({self.val})"

def build_list(values):
    """[1,2,3] -> 1 -> 2 -> 3"""
    dummy = ListNode()
    cur = dummy
    for v in values:
        cur.next = ListNode(v)
        cur = cur.next
    return dummy.next

def to_list(head):
    """1 -> 2 -> 3 -> [1,2,3]"""
    out, seen = [], set()
    while head and id(head) not in seen:
        seen.add(id(head))
        out.append(head.val)
        head = head.next
    return out

def print_list(head):
    """prints 1 → 2 → 3"""
    out, seen = [], set()
    while head and id(head) not in seen:
        seen.add(id(head))
        out.append(str(head.val))
        head = head.next
    print(" → ".join(out) if out else "None")

def build_tree(values):
    """LeetCode level-order list -> TreeNode, e.g. [3,9,20,None,None,15,7]"""
    if not values or values[0] is None:
        return None
    it = iter(values)
    root = TreeNode(next(it))
    q = deque([root])
    while q:
        node = q.popleft()
        try:
            v = next(it)
            if v is not None:
                node.left = TreeNode(v)
                q.append(node.left)
            v = next(it)
            if v is not None:
                node.right = TreeNode(v)
                q.append(node.right)
        except StopIteration:
            break
    return root

def tree_to_list(root):
    out, q = [], deque([root])
    while q:
        n = q.popleft()
        if n:
            out.append(n.val)
            q.append(n.left)
            q.append(n.right)
        else:
            out.append(None)
    while out and out[-1] is None:
        out.pop()
    return out
'''

HIDDEN_TYPES = (
    types.FunctionType, types.BuiltinFunctionType, types.MethodType,
    types.ModuleType, type, functools.partial, staticmethod, classmethod,
    types.BuiltinMethodType,
)
try:
    HIDDEN_TYPES = HIDDEN_TYPES + (functools._lru_cache_wrapper,)
except AttributeError:
    pass


class StepLimit(BaseException):
    pass


def _hidden(name, value):
    if name.startswith("__") or name.startswith("."):
        return True
    if isinstance(value, HIDDEN_TYPES):
        return True
    mod = getattr(type(value), "__module__", "")
    if mod == "typing" or mod.startswith("typing"):
        return True
    return False


def _sorted_safe(items):
    try:
        return sorted(items)
    except Exception:
        try:
            return sorted(items, key=repr)
        except Exception:
            return list(items)


class Tracer:
    def __init__(self):
        self.steps = []
        self.ids = {}          # id(obj) -> small int
        self.keep = []         # keep objects alive so id() is never reused
        self.frame_ids = {}    # frame -> small int
        self.stdout = io.StringIO()
        self.prelude_ids = {}  # name -> id(value) of prelude globals
        self.truncated = False

    # ---------------------------------------------------------------- encoding
    def _ref(self, obj):
        k = id(obj)
        rid = self.ids.get(k)
        if rid is None:
            rid = len(self.ids) + 1
            self.ids[k] = rid
            self.keep.append(obj)
        return rid

    def enc(self, v, heap, queue):
        if v is None or isinstance(v, bool):
            return v
        if isinstance(v, int):
            return v if -(2 ** 53) < v < 2 ** 53 else {"n": str(v)}
        if isinstance(v, float):
            return {"f": repr(v)}
        if isinstance(v, complex):
            return {"f": repr(v)}
        if isinstance(v, str):
            return v if len(v) <= MAX_STR else v[:MAX_STR] + "…"
        if isinstance(v, (bytes, bytearray)):
            return {"f": repr(v)[:MAX_STR]}
        if isinstance(v, HIDDEN_TYPES):
            return {"fn": getattr(v, "__name__", type(v).__name__)}
        rid = str(self._ref(v))
        if rid not in heap:
            heap[rid] = None  # placeholder, filled by the queue
            queue.append((rid, v))
        return {"r": int(rid)}

    def enc_obj(self, v, heap, queue):
        e = lambda x: self.enc(x, heap, queue)
        cls = type(v).__name__
        if isinstance(v, (list, tuple)) or cls == "deque":
            t = "tuple" if isinstance(v, tuple) else ("deque" if cls == "deque" else "list")
            items = list(v)
            return {"t": t, "cls": cls, "len": len(items), "v": [e(x) for x in items[:MAX_ITEMS]]}
        if isinstance(v, (set, frozenset)):
            items = _sorted_safe(v)
            return {"t": "set", "cls": cls, "len": len(items), "v": [e(x) for x in items[:MAX_ITEMS]]}
        if isinstance(v, dict):
            items = list(v.items())[:MAX_ITEMS]
            return {"t": "dict", "cls": cls, "len": len(v),
                    "k": [e(k) for k, _ in items], "v": [e(x) for _, x in items]}
        if isinstance(v, range):
            return {"t": "other", "cls": cls, "repr": repr(v)}
        fields = None
        d = getattr(v, "__dict__", None)
        if isinstance(d, dict):
            fields = {k: x for k, x in d.items()
                      if not k.startswith("__") and (not callable(x) or isinstance(x, (list, dict, set)))}
        else:
            slots = getattr(type(v), "__slots__", None)
            if slots:
                if isinstance(slots, str):
                    slots = [slots]
                fields = {s: getattr(v, s) for s in slots if hasattr(v, s)}
        if fields is not None and not isinstance(v, (types.GeneratorType,)):
            return {"t": "obj", "cls": cls, "f": {k: e(x) for k, x in list(fields.items())[:MAX_ITEMS]}}
        try:
            r = repr(v)
        except Exception:
            r = "<" + cls + ">"
        return {"t": "other", "cls": cls, "repr": r[:120]}

    def drain(self, heap, queue):
        while queue:
            rid, v = queue.pop(0)
            if len(heap) > MAX_OBJECTS:
                heap[rid] = {"t": "other", "cls": type(v).__name__, "repr": "…"}
                continue
            heap[rid] = self.enc_obj(v, heap, queue)

    # ---------------------------------------------------------------- frames
    def _fid(self, frame):
        fid = self.frame_ids.get(frame)
        if fid is None:
            fid = len(self.frame_ids) + 1
            self.frame_ids[frame] = fid
        return fid

    def snapshot(self, frame, event, arg):
        stack = []
        f = frame
        while f is not None:
            if f.f_code.co_filename == FILENAME and (f.f_code.co_flags & 2 or f.f_code.co_name == "<module>"):
                stack.append(f)
            f = f.f_back
        stack.reverse()

        heap, queue, frames = {}, [], []
        for fr in stack:
            is_mod = fr.f_code.co_name == "<module>"
            scope = fr.f_globals if is_mod else fr.f_locals
            out = []
            for name, val in list(scope.items()):
                if _hidden(name, val):
                    continue
                if is_mod and self.prelude_ids.get(name) == id(val):
                    continue
                out.append([name, self.enc(val, heap, queue)])
            frames.append({
                "id": self._fid(fr),
                "name": "Global" if is_mod else fr.f_code.co_name,
                "line": fr.f_lineno,
                "vars": out,
            })
        step = {"line": frame.f_lineno, "ev": event, "frames": frames}
        if event == "call":
            co = frame.f_code
            n = co.co_argcount + co.co_kwonlyargcount + bool(co.co_flags & 4) + bool(co.co_flags & 8)
            step["args"] = list(co.co_varnames[:n])
        if event == "return":
            step["ret"] = self.enc(arg, heap, queue)
        elif event == "exception":
            et, ev, _ = arg
            step["exc"] = f"{et.__name__}: {ev}"
        self.drain(heap, queue)
        step["heap"] = heap
        step["out"] = len(self.stdout.getvalue())
        self.steps.append(step)

    # ---------------------------------------------------------------- trace fn
    def trace(self, frame, event, arg):
        code = frame.f_code
        if code.co_filename != FILENAME:
            return None
        # class bodies have no CO_NEWLOCALS flag: skip them (noise)
        if not (code.co_flags & 2) and code.co_name != "<module>":
            return None
        if event == "exception" and arg[0] in (StopIteration, GeneratorExit, StepLimit):
            return self.trace
        if len(self.steps) >= MAX_STEPS:
            self.truncated = True
            raise StepLimit()
        if self.stdout.tell() > MAX_STDOUT:
            self.truncated = True
            raise StepLimit()
        self.snapshot(frame, event, arg)
        return self.trace


def run(code):
    tracer = Tracer()
    g = {"__name__": "__main__", "__builtins__": builtins}
    exec(compile(PRELUDE, "<prelude>", "exec"), g)
    tracer.prelude_ids = {k: id(v) for k, v in g.items()}

    result = {"steps": tracer.steps, "error": None, "truncated": False}
    try:
        compiled = compile(code, FILENAME, "exec")
    except SyntaxError as e:
        result["error"] = {"msg": f"SyntaxError: {e.msg}", "line": e.lineno or 1, "fatal": True}
        result["output"] = ""
        return result

    def no_input(*a, **k):
        raise RuntimeError("input() is not supported in the visualizer - hardcode your test input")
    g["input"] = no_input

    real_out, real_err = sys.stdout, sys.stderr
    sys.stdout = tracer.stdout
    sys.stderr = tracer.stdout
    sys.setrecursionlimit(3000)
    sys.settrace(tracer.trace)
    try:
        exec(compiled, g)
    except StepLimit:
        result["truncated"] = True
    except SystemExit:
        pass
    except BaseException as e:  # noqa
        line = None
        tb = e.__traceback__
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == FILENAME:
                line = tb.tb_lineno
            tb = tb.tb_next
        result["error"] = {"msg": f"{type(e).__name__}: {e}", "line": line}
    finally:
        sys.settrace(None)
        sys.stdout, sys.stderr = real_out, real_err
    result["truncated"] = result["truncated"] or tracer.truncated
    result["output"] = tracer.stdout.getvalue()
    return result


def main():
    data = json.loads(sys.stdin.read() or "{}")
    res = run(data.get("code", ""))
    out = json.dumps(res, separators=(",", ":"), default=str)
    sys.stdout.write(out)
    sys.stdout.flush()


if __name__ == "__main__":
    main()
