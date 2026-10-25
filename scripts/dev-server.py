#!/usr/bin/env python3
"""Serve the built checkout locally without caching development modules."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class DevelopmentHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8092)
    parser.add_argument('--bind', default='127.0.0.1')
    options = parser.parse_args()
    handler = partial(DevelopmentHandler, directory=str(Path(__file__).resolve().parent.parent))
    with ThreadingHTTPServer((options.bind, options.port), handler) as server:
        print(f'Serving development checkout at http://{options.bind}:{server.server_address[1]}/', flush=True)
        server.serve_forever()
