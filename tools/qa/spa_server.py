"""Static server with SPA fallback (unknown extension-less paths serve index.html), like Vercel rewrites / Cloudflare Pages. Usage: spa_server.py DIR PORT"""
import http.server, os, sys
root = sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=root, **k)
    def send_head(s):
        path = s.path.split('?')[0]
        if not os.path.exists(os.path.join(root, path.lstrip('/'))) and '.' not in os.path.basename(path):
            s.path = '/index.html'  # SPA fallback like Vercel rewrites / Cloudflare Pages
        return super().send_head()
    def log_message(s, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[2])), H).serve_forever()
