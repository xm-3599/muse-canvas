"""Serve the local Muse Canvas workspace. Requires Python 3.9+."""
import argparse
import contextlib
import http.client
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import webbrowser
import assistant_service as assistant

ROOT = Path(__file__).resolve().parent
HOST, PORT = "127.0.0.1", 8765
URL = f"http://{HOST}:{PORT}/"
PUBLIC = {"/", "/index.html", "/style.css", "/model.js", "/icons.js", "/studio.js",
          "/workflow.js", "/bridge.js", "/assistant.js", "/assets/seeds.js", "/assets/brand.svg"}

class Handler(SimpleHTTPRequestHandler):
    def json_response(self, status, value):
        data = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def assistant_allowed(self, writing=False):
        return (self.headers.get("Host") == f"{HOST}:{PORT}"
                and self.headers.get("X-Muse-Assistant") == "1"
                and self.headers.get("Origin", "" if writing else URL[:-1]) == URL[:-1])

    def do_GET(self):
        path = urlsplit(self.path).path
        if not path.startswith("/assistant/"):
            return super().do_GET()
        if not self.assistant_allowed():
            return self.json_response(403, {"error": "请从本机画布打开助手。"})
        if path == "/assistant/status":
            return self.json_response(200, {"version": 2, "hasKey": bool(os.environ.get("OPENAI_API_KEY"))})
        if path.startswith("/assistant/jobs/"):
            try:
                return self.json_response(200, assistant.status(path.removeprefix("/assistant/jobs/")))
            except FileNotFoundError:
                return self.json_response(404, {"error": "此任务在本机已找不到，请重新创建。"})
            except (ValueError, OSError) as exc:
                return self.json_response(400, {"error": str(exc)[:350]})
        return self.json_response(404, {"error": "任务地址不存在。"})

    def do_POST(self):
        if not self.assistant_allowed(writing=True) or self.path != "/assistant/jobs":
            return self.json_response(403, {"error": "请求来源或路径无效。"})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if self.headers.get_content_type() != "application/json" or not 0 < size <= assistant.MAX_BODY:
                return self.json_response(413, {"error": "任务包需为 JSON，大小不超过 17 MB。"})
            job = assistant.create(json.loads(self.rfile.read(size)))
            return self.json_response(201, job)
        except ValueError as exc:
            return self.json_response(400, {"error": str(exc)[:350]})
        except OSError:
            return self.json_response(500, {"error": "无法写入本机协作目录，请检查磁盘空间和文件夹权限。"})

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_head(self):
        if self.headers.get("Host") != f"{HOST}:{PORT}" or urlsplit(self.path).path not in PUBLIC:
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("X-Muse-Canvas", "1")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

def existing():
    try:
        with contextlib.closing(http.client.HTTPConnection(HOST, PORT, timeout=2)) as conn:
            conn.request("HEAD", "/")
            result = conn.getresponse()
            return result.status == 200 and result.getheader("X-Muse-Canvas") == "1"
    except OSError:
        return False

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    try:
        server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError:
        if existing():
            if not args.no_browser:
                webbrowser.open(URL)
            return
        raise SystemExit(f"Port {PORT} is already in use. Close the other local service and retry.")
    with server:
        print(f"Muse Canvas is available at {URL}", flush=True)
        if not args.no_browser:
            webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()

