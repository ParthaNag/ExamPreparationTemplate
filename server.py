"""
Exam Prep Template — local HTTP server
Serves static files plus a configuration-driven questions API.

Usage:
    python server.py           # runs on http://localhost:8080
    python server.py 9000      # custom port

API endpoints:
    GET /api/config            → config.json (exam/domain/scenario configuration)
    GET /api/flashcards        → flashcards.json
    GET /api/banks             → list of available question banks (from config.json)
    GET /api/questions?bank=X  → questions for bank X from questions.json
"""

import http.server
import json
import os
import sys
import urllib.parse
from pathlib import Path

BASE_DIR = Path(__file__).parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080

MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js':   'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css':  'text/css; charset=utf-8',
    '.ico':  'image/x-icon',
    '.png':  'image/png',
    '.jpg':  'image/jpeg',
}

CONFIG_FILE     = BASE_DIR / 'config.json'
QUESTIONS_FILE  = BASE_DIR / 'questions.json'
FLASHCARDS_FILE = BASE_DIR / 'flashcards.json'


def load_json(path, label):
    if not path.exists():
        raise FileNotFoundError(f'{path.name} not found')
    return json.loads(path.read_text('utf-8'))


class ExamPrepHandler(http.server.BaseHTTPRequestHandler):

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path   = parsed.path
        query  = urllib.parse.parse_qs(parsed.query)

        if path == '/api/config':
            self._serve_config()

        elif path == '/api/flashcards':
            self._serve_flashcards()

        elif path == '/api/banks':
            self._serve_banks()

        elif path == '/api/questions':
            bank = query.get('bank', ['primary'])[0]
            self._serve_questions(bank)

        else:
            self._serve_static(path)

    # ── API handlers ──────────────────────────────────────────────────────────

    def _serve_config(self):
        try:
            cfg = load_json(CONFIG_FILE, 'config')
            self._send_json(cfg)
        except FileNotFoundError as e:
            self._send_error(404, str(e))

    def _serve_flashcards(self):
        try:
            cards = load_json(FLASHCARDS_FILE, 'flashcards')
            self._send_json(cards)
        except FileNotFoundError:
            self._send_json([])   # graceful — app works without flashcards

    def _serve_banks(self):
        try:
            cfg = load_json(CONFIG_FILE, 'config')
            banks = cfg.get('banks', [])
            # Augment with actual question counts from questions.json
            try:
                questions = load_json(QUESTIONS_FILE, 'questions')
                for b in banks:
                    b['count'] = len(questions.get(b['id'], []))
            except Exception:
                pass
            self._send_json(banks)
        except FileNotFoundError as e:
            self._send_error(404, str(e))

    def _serve_questions(self, bank):
        try:
            all_questions = load_json(QUESTIONS_FILE, 'questions')
        except FileNotFoundError as e:
            self._send_error(404, str(e))
            return

        if bank not in all_questions:
            self._send_error(400, f'Unknown bank: {bank}. Available: {list(all_questions.keys())}')
            return

        self._send_json(all_questions[bank])

    # ── Static file handler ───────────────────────────────────────────────────

    def _serve_static(self, path):
        if path == '/' or path == '':
            filepath = BASE_DIR / 'index.html'
        else:
            rel = path.lstrip('/')
            if '..' in rel:
                self._send_error(403, 'Forbidden')
                return
            filepath = BASE_DIR / rel

        if not filepath.exists() or not filepath.is_file():
            self._send_error(404, f'Not found: {path}')
            return

        suffix = filepath.suffix.lower()
        mime   = MIME.get(suffix, 'application/octet-stream')
        body   = filepath.read_bytes()

        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self._add_cors()
        self.end_headers()
        self.wfile.write(body)

    # ── Response helpers ──────────────────────────────────────────────────────

    def _send_json(self, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._add_cors()
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, code, msg):
        body = json.dumps({'error': msg}).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._add_cors()
        self.end_headers()
        self.wfile.write(body)

    def _add_cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')

    def log_message(self, fmt, *args):
        code = args[1] if len(args) > 1 else ''
        if code != '200':
            super().log_message(fmt, *args)


if __name__ == '__main__':
    server = http.server.HTTPServer(('localhost', PORT), ExamPrepHandler)
    print(f'Exam Prep server running at http://localhost:{PORT}')
    print(f'Subject config: {CONFIG_FILE}')
    print('Press Ctrl+C to stop.')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nServer stopped.')
