"""
PyViz - animated Python visualizer for LeetCode-style code.

Run:   python server.py          (opens http://127.0.0.1:8765 in your browser)
Only the Python standard library is needed.
"""
import json
import os
import socket
import subprocess
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(ROOT, "static")
TRACER = os.path.join(ROOT, "tracer.py")
TIMEOUT = 20  # seconds


def run_trace(code):
    try:
        proc = subprocess.run(
            [sys.executable, TRACER],
            input=json.dumps({"code": code}).encode("utf-8"),
            capture_output=True,
            timeout=TIMEOUT,
            cwd=ROOT,
            env={**os.environ, "PYTHONIOENCODING": "utf-8"},
        )
    except subprocess.TimeoutExpired:
        return {"steps": [], "output": "", "error": {
            "msg": f"Timed out after {TIMEOUT}s (infinite loop or very slow code?)", "line": None, "fatal": True}}
    out = proc.stdout.decode("utf-8", "replace")
    try:
        return json.loads(out)
    except ValueError:
        err = proc.stderr.decode("utf-8", "replace")[-2000:]
        return {"steps": [], "output": "", "error": {
            "msg": "Tracer crashed:\n" + (err or out[-2000:] or "no output"), "line": None, "fatal": True}}


# ---------------------------------------------------------------- chat (Gemini or DeepSeek, key stays on this PC)
CHAT_CONFIG = os.path.join(ROOT, "chat_config.json")
PROVIDERS = {
    "gemini": {"name": "Gemini", "env": "GEMINI_API_KEY", "model": "gemini-flash-latest"},
    "deepseek": {"name": "DeepSeek", "env": "DEEPSEEK_API_KEY", "model": "deepseek-v4-flash"},
}


def chat_config():
    try:
        with open(CHAT_CONFIG, encoding="utf-8") as f:
            cfg = json.load(f)
    except (OSError, ValueError):
        cfg = {}
    for p, info in PROVIDERS.items():
        if os.environ.get(info["env"]):
            cfg[p + "_key"] = os.environ[info["env"]]
    prov = cfg.get("provider")
    if prov not in PROVIDERS or not cfg.get(prov + "_key"):
        prov = next((p for p in PROVIDERS if cfg.get(p + "_key")), prov if prov in PROVIDERS else "gemini")
    return prov, cfg.get(prov + "_key", ""), cfg.get(prov + "_model") or PROVIDERS[prov]["model"]


def save_chat_key(provider, key):
    try:
        with open(CHAT_CONFIG, encoding="utf-8") as f:
            cfg = json.load(f)
    except (OSError, ValueError):
        cfg = {}
    cfg["provider"] = provider
    cfg[provider + "_key"] = key.strip()
    with open(CHAT_CONFIG, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)


def sse_lines(resp):
    for raw in resp:
        line = raw.decode("utf-8", "replace").strip()
        if line.startswith("data:"):
            data = line[5:].strip()
            if data == "[DONE]":
                return
            try:
                yield json.loads(data)
            except ValueError:
                continue


def chat_stream(messages):
    """Yields pieces of the answer. Raises RuntimeError with a readable message."""
    prov, key, model = chat_config()
    if not key:
        raise RuntimeError("No API key set.")
    msgs = [{"role": "assistant" if m.get("role") == "assistant" else "user", "content": str(m.get("content", ""))}
            for m in messages][-16:]
    if prov == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse"
        body = {"contents": [{"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
                             for m in msgs]}
        headers = {"x-goog-api-key": key}
    else:
        url = "https://api.deepseek.com/chat/completions"
        body = {"model": model, "messages": msgs, "stream": True}
        headers = {"Authorization": "Bearer " + key}
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), method="POST",
                                 headers={"Content-Type": "application/json", **headers})
    try:
        resp = urllib.request.urlopen(req, timeout=90)
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")
        try:
            j = json.loads(detail)
            j = j[0] if isinstance(j, list) else j
            detail = (j.get("error") or {}).get("message") or detail
        except (ValueError, AttributeError):
            pass
        hint = " Check the API key." if e.code in (400, 401, 403) and "key" in detail.lower() else ""
        raise RuntimeError(f"{PROVIDERS[prov]['name']} error {e.code}: {detail[:300]}{hint}")
    except (urllib.error.URLError, OSError) as e:
        raise RuntimeError(f"Could not reach {PROVIDERS[prov]['name']}: {e}")
    with resp:
        for ev in sse_lines(resp):
            if prov == "gemini":
                for c in ev.get("candidates") or []:
                    for part in (c.get("content") or {}).get("parts") or []:
                        if part.get("text") and not part.get("thought"):
                            yield part["text"]
            else:
                for c in ev.get("choices") or []:
                    piece = (c.get("delta") or {}).get("content")
                    if piece:
                        yield piece


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=STATIC, **k)

    def log_message(self, fmt, *args):
        pass  # keep the console quiet

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def is_local(self):
        return self.client_address[0] in ("127.0.0.1", "::1")

    def send_json(self, obj, code=200):
        data = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def read_json(self):
        length = int(self.headers.get("Content-Length", 0))
        try:
            return json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return None

    def do_GET(self):
        if self.path.split("?")[0] == "/api/chat/status":
            prov, key, model = chat_config()
            self.send_json({"ready": bool(key), "provider": prov, "name": PROVIDERS[prov]["name"],
                            "model": model, "canSetKey": self.is_local()})
            return
        super().do_GET()

    def do_POST(self):
        if self.path == "/api/chat/key":
            body = self.read_json()
            # only this PC may change the key (phones on --lan can chat, not read or set keys)
            if not self.is_local() or not body or body.get("provider") not in PROVIDERS or not body.get("key"):
                self.send_error(403 if not self.is_local() else 400)
                return
            save_chat_key(body["provider"], body["key"])
            self.send_json({"ok": True})
            return
        if self.path == "/api/chat":
            body = self.read_json()
            if not body or not isinstance(body.get("messages"), list):
                self.send_error(400)
                return
            pieces = chat_stream(body["messages"])
            try:
                first = next(pieces, "")
            except RuntimeError as e:
                self.send_json({"error": str(e)}, 502)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            try:
                self.wfile.write(first.encode("utf-8"))
                self.wfile.flush()
                for piece in pieces:
                    self.wfile.write(piece.encode("utf-8"))
                    self.wfile.flush()
            except RuntimeError as e:
                self.wfile.write(f"\n\n[{e}]".encode("utf-8"))
            except (BrokenPipeError, ConnectionResetError):
                pass  # the page stopped the answer
            except OSError as e:
                try:
                    self.wfile.write(f"\n\n[connection lost: {e}]".encode("utf-8"))
                except OSError:
                    pass
            return
        if self.path != "/api/run":
            self.send_error(404)
            return
        # Only this computer may execute code; other devices (phones on --lan) use in-browser Python.
        if self.client_address[0] not in ("127.0.0.1", "::1"):
            self.send_error(403)
            return
        length = int(self.headers.get("Content-Length", 0))
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            self.send_error(400)
            return
        result = run_trace(body.get("code", ""))
        data = json.dumps(result, separators=(",", ":")).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def free_port(preferred=8765):
    for port in range(preferred, preferred + 50):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return 0


def lan_ip():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        except OSError:
            return None


def main():
    if not os.path.exists(os.path.join(STATIC, "data", "problems.json")):
        print("Building the problem library first (python build.py)…")
        subprocess.run([sys.executable, os.path.join(ROOT, "build.py")], check=False)
    lan = "--lan" in sys.argv
    port = free_port(int(os.environ.get("PORT", 8765)))
    server = ThreadingHTTPServer(("0.0.0.0" if lan else "127.0.0.1", port), Handler)
    port = server.server_address[1]
    url = f"http://127.0.0.1:{port}"
    print(f"PyViz running at {url}   (Ctrl+C to stop)")
    if lan:
        ip = lan_ip()
        print(f"On your phone (same Wi-Fi): http://{ip or '<this-pc-ip>'}:{port}")
        print("Phones run edited code with in-browser Python; only this PC can use the local runner.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")


if __name__ == "__main__":
    main()
