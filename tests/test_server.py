"""Check the public local entry points with a fresh server on an ephemeral port."""
import http.client
import json
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import serve


class LocalService(unittest.TestCase):
    def test_canvas_and_assistant_status(self):
        with ThreadingHTTPServer((serve.HOST, 0), serve.Handler) as server:
            port = server.server_port
            origin = f"http://{serve.HOST}:{port}"
            with patch.object(serve, "PORT", port), patch.object(serve, "URL", origin + "/"):
                worker = threading.Thread(target=server.serve_forever, daemon=True)
                worker.start()
                try:
                    for path in serve.PUBLIC:
                        with self.subTest(path=path):
                            conn = http.client.HTTPConnection(serve.HOST, port, timeout=5)
                            conn.request("GET", path)
                            response = conn.getresponse()
                            self.assertEqual(response.status, 200)
                            self.assertTrue(response.read())
                            conn.close()
                    conn = http.client.HTTPConnection(serve.HOST, port, timeout=5)
                    conn.request("GET", "/assistant/status", headers={"X-Muse-Assistant": "1"})
                    response = conn.getresponse()
                    self.assertEqual(response.status, 200)
                    self.assertGreaterEqual(json.loads(response.read())["version"], 2)
                    conn.close()
                finally:
                    server.shutdown()
                    worker.join()
