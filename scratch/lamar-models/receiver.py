"""Dev-only: saves captures the harness POSTs (a JPEG data URL) under scratch/lamar-models/captures/. 127.0.0.1 only."""
import base64, re, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
OUT = Path(__file__).resolve().parent / "captures"; OUT.mkdir(exist_ok=True)
class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS"); self.send_header("Access-Control-Allow-Headers", "Content-Type")
    def do_OPTIONS(self): self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        name = re.sub(r"[^a-z0-9_.-]", "", self.path.split("name=")[-1].lower())[:80] or "x"
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode("ascii", "ignore")
        data = base64.b64decode(body.split(",", 1)[-1])
        (OUT / f"{name}.jpg").write_bytes(data)
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(f"{name}.jpg {len(data)}".encode())
    def log_message(self, *a): pass
HTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8796), H).serve_forever()
