# PyViz: animated LeetCode patterns

Watch Python solutions run step by step, with the data structures animating like in coding reels. It includes 183 problems in 15 sets, using the code from your pictures: the 13 patterns from your notes, plus Important Easy and Important Medium. It works on a laptop or on a phone.

## Open it

| Where | How |
|---|---|
| On this PC | `python server.py` (or double-click `run.bat`), then open http://127.0.0.1:8765 |
| On your phone, same Wi-Fi | `python server.py --lan` (or `run_phone.bat`), then open the address it prints |
| Anywhere | the published page link (works on any phone; nothing needs to be running) |

Each library problem's animation is precomputed, so it plays instantly. When you **edit the code** and press **Visualize**:
- on this PC, the local server runs it;
- on a phone or the published page, Python runs in the browser (Pyodide, about 10 MB, downloaded once).

## Using it

- **☰ Problems**: the library, grouped by pattern. You can search by name, number or pattern, and filter by difficulty. A ✓ marks problems you've already watched.
- **Problem tab**: the question explained in plain words with a small example, video and LeetCode links, and previous/next buttons.
- **Chat tab**: ask Claude about anything you're stuck on. It sees the problem, the code and the step on screen, so "why did this step happen?" works. There are ready-made questions to tap. Each problem keeps its own conversation (**Clear chat** resets it).
  - On claude.ai, Claude answers.
  - Locally (`python server.py`), Gemini or DeepSeek answers with your own API key. The first time you open the Chat tab, pick the provider, paste the key and press Save. Keys come from https://aistudio.google.com/apikey (Gemini, has a free tier) or https://platform.deepseek.com/api_keys.
  - The key is saved in `chat_config.json` next to `server.py`. Only the server sends it to the provider; it never reaches the page. You can also set `GEMINI_API_KEY` or `DEEPSEEK_API_KEY` instead.
  - To use a different model, add `"gemini_model"` or `"deepseek_model"` to `chat_config.json`. The defaults are `gemini-flash-latest` and `deepseek-v4-flash`.
  - With `--lan`, phones on your Wi-Fi can chat through your PC's key, but only the PC itself can set or change the key. Don't share or upload `chat_config.json`.
- **Code tab**: edit the solution and press **Visualize** (or Ctrl+Enter). **Reset code** restores the original.
- **Language picker** (next to the code tab): Python, Java, C++ or JavaScript. Every problem has a ready-made conversion. The animation still runs the Python, and the code view highlights the matching line in the language you picked. If you edit the Python and then switch, Claude converts your edited code. That only works when the app is opened on claude.ai; locally it asks you to press Reset or switch back to Python. `?lang=java` (or `cpp`, `js`) in the URL opens straight into a language.
- **Playback**:
  - Space: play/pause.
  - ← / →: step back or forward. On a phone, swipe the stage left or right.
  - The slider scrubs through the steps; speed goes from 0.25× to 4×.
  - Click a line number to jump to that line.
- **Reading a step**:
  - The highlighted line is the line that just ran.
  - The title shows the function inputs; the chips under it show the other variables, and they turn olive when they change.
  - The caption at the bottom explains the line with real values, e.g. `x = 14 − 9 = 5`.

## What gets animated

| Structure | View |
|---|---|
| Arrays and strings | Cells with ▲ pointers (`i`, `l`/`r`, `lo`/`mid`/`hi`, `for x in nums`). Swaps slide, and windows are shaded. |
| Hashmaps / Counter / sets | Key/value tables and chips. Lookups like `x in seen` are highlighted. |
| Stacks / queues / heaps | A vertical stack box, deque cells, and a heap drawn as an array plus a tree. |
| 2D grids / DP tables | Coloured cells, a ring on `grid[r][c]`, and a ◀ marker on `intervals[i]`. |
| Linked lists (singly and doubly) | Nodes and arrows. Arrows rewire smoothly; `prev` pointers are dashed. |
| Binary trees, tries | A tree layout with the recursion path highlighted. |
| Graphs | Adjacency dicts/lists (weighted too) and `Node.neighbors` objects (Clone Graph). |
| Bit tricks | Every integer shown as a row of bits. |
| Classes | Field cards (e.g. MinStack), with the call stack during recursion. |

## Adding your own problems

Problem sets live in `problems/*.txt`. Each problem looks like this:

```
### 1-two-sum | 1. Two Sum | Easy
Q: one-line problem statement
E: the question explained for the Problem tab (one paragraph per E: line)
E: Example: nums = [2, 7, 11, 15], target = 9 → [0, 1]
I: the idea / approach (kept in the file, not shown)
V: https://youtu.be/optional-video
---
def two_sum(nums, target):
    ...
print(two_sum([2, 7, 11, 15], 9))
```

`### @ref slug` lists a problem from another set. After editing, run `python build.py`. It traces every solution, reports any errors, and rebuilds `static/data/`.

The Java / C++ / JavaScript versions live in `translations/*.txt`: a `### slug` line, then `--- java`, `--- cpp` and `--- js` sections. Keep the same names and statement order as the Python so lines can be matched. Run `python build.py --code` (add `-v` to list missing ones) to rebuild just these. `node tools/check_align.mjs --all` shows how well each conversion lines up, and `node tools/check_align.mjs <slug> java` shows the matching line by line. The conversions assume small LeetCode-style helpers (`buildList`, `toList`, `buildTree`, `treeToList`, and a C++ `print`) and, for JavaScript heaps, `@datastructures-js/priority-queue`.

## Files

- `tracer.py`: records every step with `sys.settrace`.
- `build.py`: builds the library, precomputes the traces, and writes `static/pyworker.js` (the in-browser Python runner).
- `server.py`: a local server (standard library only). `--lan` serves to phones; running code stays limited to this PC.
- `static/`: the app (editor, layout engine, animation renderer, library).
- `translations/`: the Java, C++ and JavaScript versions of every problem. `build.py` writes them to `static/data/code/`.
- `tools/`: `check_align.mjs` checks the line matching, and `show_code.py` prints the Python of a set.

## Limits

- At most 4000 steps per run, so keep test inputs small.
- `input()` isn't supported.
- Containers show their first 200 items.
