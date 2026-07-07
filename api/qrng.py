"""Vercel Python serverless function: GET /api/qrng?n=<bytes>.

Proxies a TRUE / quantum random number service so the Synchronicity Detector's
"Quantum" entropy mode draws physically-generated randomness (thermal/quantum
noise) instead of the device CSPRNG. The API key stays server-side, never in the
browser.

Configure ONE of these env vars on the deployment:
  RANDOM_ORG_KEY  — a random.org API key (https://api.random.org)  [tried first]
  ANU_QRNG_KEY    — an ANU Quantum RNG key (api.quantumnumbers.anu.edu.au)

With neither set (or on any upstream failure) this returns a JSON error and the
app transparently falls back to the local CSPRNG, telling the user it did so.
Returns: {"data": [<int 0-255>, ...], "source": "random.org"|"anu-qrng"}.

Self-contained (stdlib only — no pip install, fast cold start).
"""
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import json
import os
import urllib.request

MAX_BYTES = 4096
TIMEOUT = 12


def from_random_org(key, n):
    body = json.dumps({
        "jsonrpc": "2.0",
        "method": "generateIntegers",
        "params": {"apiKey": key, "n": n, "min": 0, "max": 255, "replacement": True},
        "id": 1,
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://api.random.org/json-rpc/4/invoke", data=body,
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        out = json.loads(r.read().decode("utf-8"))
    if "error" in out:
        raise RuntimeError(out["error"].get("message", "random.org error"))
    return out["result"]["random"]["data"]


def from_anu(key, n):
    # ANU returns at most 1024 values per call; chunk if needed.
    data = []
    remaining = n
    while remaining > 0:
        take = min(1024, remaining)
        url = f"https://api.quantumnumbers.anu.edu.au/?length={take}&type=uint8"
        req = urllib.request.Request(url, headers={"x-api-key": key})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            out = json.loads(r.read().decode("utf-8"))
        if not out.get("success"):
            raise RuntimeError("anu-qrng error")
        data.extend(out["data"])
        remaining -= take
    return data


class handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        try:
            n = int(q.get("n", ["256"])[0])
        except ValueError:
            n = 256
        n = max(1, min(MAX_BYTES, n))

        ro = os.environ.get("RANDOM_ORG_KEY")
        anu = os.environ.get("ANU_QRNG_KEY")
        if not ro and not anu:
            self._json(503, {"error": "No quantum source configured (set RANDOM_ORG_KEY or ANU_QRNG_KEY)."})
            return

        # Prefer random.org, fall back to ANU, then give up (client uses local).
        last = None
        for name, fn, key in (("random.org", from_random_org, ro), ("anu-qrng", from_anu, anu)):
            if not key:
                continue
            try:
                data = fn(key, n)
                self._json(200, {"data": data, "source": name})
                return
            except Exception as e:  # noqa: BLE001 — any upstream issue → try next / fall back
                last = f"{name}: {e}"
        self._json(502, {"error": f"Quantum source unavailable ({last})."})
