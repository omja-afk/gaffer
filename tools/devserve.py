"""Static server for local development.

Two things plain `python3 -m http.server` gets wrong for this project:

  * It is single threaded, so one stalled connection (a browser that keeps a
    request open while it loads a 5 MB JSON file) blocks every other request.
  * It answers conditional requests with 304, so an edited module looks unchanged
    in the browser while you are testing.

This one threads, and strips the conditional headers so every response is fresh.
Production is GitHub Pages, which does neither of these things -- see the
DATA_VERSION cache-buster in src/core/data.js for the deployed equivalent.
"""
import functools
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8777


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def send_head(self):
        # Drop the conditional headers so SimpleHTTPRequestHandler never 304s.
        for key in ('If-Modified-Since', 'If-None-Match'):
            if key in self.headers:
                del self.headers[key]
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        super().end_headers()

    def log_message(self, fmt, *args):
        msg = fmt % args
        if '" 2' not in msg:          # only log non-2xx
            sys.stderr.write(f'{msg}\n')


ThreadingHTTPServer.allow_reuse_address = True
with ThreadingHTTPServer(('127.0.0.1', PORT),
                         functools.partial(Handler, directory=ROOT)) as httpd:
    print(f'serving {ROOT} on http://127.0.0.1:{PORT}', flush=True)
    httpd.serve_forever()
