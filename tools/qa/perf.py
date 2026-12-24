"""Performance / responsiveness + offline check for Akıcı (system Chrome via Playwright + CDP).

Emulates a mid-range Android phone: 4x CPU slowdown + "Slow 4G" (1.6 Mbps down / 750 kbps up / 150 ms RTT).

Usage:
  python tools/qa/perf.py                 # starts its own static server (gzip on, like Netlify/Vercel/GH Pages)
  python tools/qa/perf.py --raw           # own server without gzip (like `python -m http.server`)
  python tools/qa/perf.py --url http://127.0.0.1:8765/   # measure an existing server
  python tools/qa/perf.py --no-throttle   # no CPU / network emulation
  python tools/qa/perf.py --json out.json # also write metrics as JSON

Prints: time to first meaningful screen (first + repeat visit), route switch times (cold + warm), exercise input
latency (tap -> feedback footer painted), long tasks, JS heap, bytes transferred, and an offline-mode check.
"""
import argparse, gzip, hashlib, json, os, sys, threading, time, email.utils
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ap = argparse.ArgumentParser()
ap.add_argument('--url'); ap.add_argument('--raw', action='store_true'); ap.add_argument('--no-throttle', action='store_true')
ap.add_argument('--json'); ap.add_argument('--cpu', type=float, default=4); ap.add_argument('--log', action='store_true')
args = ap.parse_args()

# ---------------------------------------------------------------- static server (optional gzip, byte accounting)
SENT = {}  # path -> bytes on the wire
LOCK = threading.Lock()
GZ_TYPES = ('.html', '.js', '.css', '.json', '.svg', '.webmanifest', '.txt')
GZ_CACHE = {}


class Handler(SimpleHTTPRequestHandler):
    gzip_on = True
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'public, max-age=0, must-revalidate')  # what Netlify/Vercel send for HTML/JS
        super().end_headers()
    def do_GET(self):
        if args.log: print('  GET', self.path, '(conditional)' if self.headers.get('If-None-Match') else '', flush=True)
        path = self.translate_path(self.path)
        if os.path.isdir(path): path = os.path.join(path, 'index.html')
        if not os.path.isfile(path):
            self.send_error(404); return
        st = os.stat(path)
        etag = '"%x-%x"' % (st.st_mtime_ns, st.st_size)
        if self.headers.get('If-None-Match') == etag:
            self.send_response(304); self.send_header('ETag', etag); self.end_headers(); self._count(0); return
        with open(path, 'rb') as f: body = f.read()
        enc = None
        if self.gzip_on and path.endswith(GZ_TYPES) and 'gzip' in (self.headers.get('Accept-Encoding') or ''):
            key = (path, st.st_mtime_ns)
            if key not in GZ_CACHE: GZ_CACHE[key] = gzip.compress(body, 6)
            body, enc = GZ_CACHE[key], 'gzip'
        self.send_response(200)
        self.send_header('Content-Type', self.guess_type(path) if not path.endswith('.webmanifest') else 'application/manifest+json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('ETag', etag)
        self.send_header('Last-Modified', email.utils.formatdate(st.st_mtime, usegmt=True))
        if enc: self.send_header('Content-Encoding', enc); self.send_header('Vary', 'Accept-Encoding')
        self.end_headers()
        self.wfile.write(body); self._count(len(body))
    def _count(self, n):
        p = self.path.split('?')[0]
        with LOCK: SENT[p] = SENT.get(p, 0) + n + 200  # ~200 B headers


server = None
if args.url:
    BASE = args.url if args.url.endswith('/') else args.url + '/'
else:
    Handler.gzip_on = not args.raw
    server = ThreadingHTTPServer(('127.0.0.1', 0), lambda *a, **k: Handler(*a, directory=ROOT, **k))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    BASE = f'http://127.0.0.1:{server.server_address[1]}/'


def sent_total(reset=False):
    with LOCK:
        t = sum(SENT.values())
        if reset: SENT.clear()
    return t


# ---------------------------------------------------------------- in-page instrumentation
INIT = r"""
(() => {
  const P = window.__perf = { lt: [], ev: [], marks: {}, fcp: 0, lcp: 0 };
  const po = (type, fn, extra = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch (e) {} };
  po('longtask', (e) => P.lt.push([Math.round(e.startTime), Math.round(e.duration)]));
  po('event', (e) => { if (e.interactionId) P.ev.push([e.name, Math.round(e.duration)]); }, { durationThreshold: 16 });
  po('paint', (e) => { if (e.name === 'first-contentful-paint') P.fcp = Math.round(e.startTime); });
  po('largest-contentful-paint', (e) => { P.lcp = Math.round(e.startTime); });
  const WANT = { onb: '.onb', home: '.hero' };
  const check = () => { for (const k in WANT) if (!P.marks[k] && document.querySelector(WANT[k])) {
    const t = performance.now(); P.marks[k + '_dom'] = Math.round(t);
    requestAnimationFrame(() => setTimeout(() => { P.marks[k] = Math.round(performance.now()); }, 0)); } };
  new MutationObserver(check).observe(document, { childList: true, subtree: true });
  // input latency: pointerdown -> feedback footer inserted -> next frame
  addEventListener('pointerdown', () => { P.tap = performance.now(); }, true);
  new MutationObserver(() => { const f = document.querySelector('.footer-bar.good, .footer-bar.bad');
    if (f && P.tap && !f.__m) { f.__m = 1; const t0 = P.tap; P.tap = 0;
      requestAnimationFrame(() => setTimeout(() => { (P.fb = P.fb || []).push(Math.round(performance.now() - t0)); }, 0)); } })
    .observe(document, { childList: true, subtree: true });
  // auto-dismiss Audio: speechSynthesis is noisy in headless
})();
"""

NAV_JS = r"""
async ([hash, sel]) => {
  document.querySelectorAll('#app .screen').forEach((s) => s.dataset.old = '1');
  const t0 = performance.now();
  location.hash = hash;
  const q = () => document.querySelector('#app .screen:not([data-old]) ' + sel);
  await new Promise((res, rej) => {
    if (q()) return res();
    const mo = new MutationObserver(() => { if (q()) { mo.disconnect(); res(); } });
    mo.observe(document.getElementById('app'), { childList: true, subtree: true });
    setTimeout(() => rej(new Error('timeout ' + hash)), 20000);
  });
  const dom = performance.now() - t0;
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  return [Math.round(dom), Math.round(performance.now() - t0)];
}
"""


def throttle(page):
    cdp = page.context.new_cdp_session(page)
    cdp.send('Performance.enable')
    cdp.send('Network.enable')
    if not args.no_throttle:
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': args.cpu})
        cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
                 'downloadThroughput': 1.6e6 / 8, 'uploadThroughput': 750e3 / 8})
    net = {'bytes': 0, 'reqs': 0, 'sw': 0}
    def fin(e): net['bytes'] += e.get('encodedDataLength', 0); net['reqs'] += 1
    def resp(e):
        if e['response'].get('fromServiceWorker'): net['sw'] += 1
    cdp.on('Network.loadingFinished', fin)
    cdp.on('Network.responseReceived', resp)
    return cdp, net


def heap_mb(cdp):
    m = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    return round(m.get('JSHeapUsedSize', 0) / 1048576, 1)


def perf(page): return page.evaluate('window.__perf')


def wait_mark(page, key, timeout=60000):
    page.wait_for_function(f'window.__perf && window.__perf.marks.{key}', timeout=timeout)
    return perf(page)


def wait_sw(page):
    page.wait_for_function("!!navigator.serviceWorker.controller", timeout=45000)
    # wait until install's precache downloads are done (cache has entries)
    page.wait_for_timeout(300)


def lt_summary(lt, since=0):
    xs = [d for s, d in lt if s >= since]
    return {'count': len(xs), 'total_ms': sum(xs), 'max_ms': max(xs) if xs else 0}


R = {'base': BASE, 'gzip': (not args.raw) if not args.url else 'external', 'throttle': not args.no_throttle}


def new_ctx(b, state=None):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='tr-TR', is_mobile=True, has_touch=True)
    ctx.add_init_script(INIT)
    if state:
        ctx.add_init_script("if (!localStorage.getItem('akici:v1')) localStorage.setItem('akici:v1', %s);" % json.dumps(state))
    return ctx


errors = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', headless=True, args=['--enable-precise-memory-info'])

    # ---- setup: onboarded state (unthrottled)
    ctx = new_ctx(b); p = ctx.new_page()
    p.goto(BASE); p.wait_for_selector('.onb')
    p.click('[data-next]'); p.fill('#nm', 'Perf'); p.click('[data-next]'); p.click('[data-level="A2"]'); p.click('[data-next]')
    p.click('[data-goal="50"]'); p.click('[data-next]'); p.click('[data-finish]'); p.wait_for_selector('.hero')
    STATE = p.evaluate("localStorage.getItem('akici:v1')")
    WORD_ID = p.evaluate("fetch('data/words.json').then(r => r.json()).then(w => w[40].id)")
    ctx.close(); sent_total(reset=True)

    # ---- 1. new user: first visit (cold) + repeat visit
    ctx = new_ctx(b); p = ctx.new_page()
    p.on('console', lambda m: m.type == 'error' and errors.append(m.text)); p.on('pageerror', lambda e: errors.append(str(e)))
    cdp, net = throttle(p)
    t0 = time.time(); p.goto(BASE); d = wait_mark(p, 'onb'); wall = time.time() - t0
    R['first_visit'] = {'fcp_ms': d['fcp'], 'onboarding_painted_ms': d['marks']['onb'], 'lcp_ms': d['lcp'], 'longtasks': lt_summary(d['lt']),
                        'page_bytes_at_paint': net['bytes']}
    wait_sw(p); p.wait_for_load_state('networkidle'); p.wait_for_timeout(1500)
    R['first_visit'].update(heap_mb=heap_mb(cdp), page_bytes=net['bytes'], page_requests=net['reqs'])
    if server: R['first_visit']['server_bytes_incl_sw'] = sent_total(reset=True)
    net.update(bytes=0, reqs=0, sw=0)
    p.reload(); d = wait_mark(p, 'onb')
    R['repeat_visit'] = {'fcp_ms': d['fcp'], 'onboarding_painted_ms': d['marks']['onb'], 'longtasks': lt_summary(d['lt']),
                         'page_bytes': net['bytes'], 'from_sw': net['sw']}
    p.wait_for_timeout(1500)
    if server: R['repeat_visit']['server_bytes'] = sent_total(reset=True)
    ctx.close()

    # ---- 2. returning (onboarded) user: cold load (no SW yet) then repeat with SW
    ctx = new_ctx(b, STATE); p = ctx.new_page()
    p.on('console', lambda m: m.type == 'error' and errors.append(m.text)); p.on('pageerror', lambda e: errors.append(str(e)))
    cdp, net = throttle(p)
    p.goto(BASE + '#/home'); d = wait_mark(p, 'home')
    R['home_cold'] = {'fcp_ms': d['fcp'], 'home_painted_ms': d['marks']['home'], 'longtasks': lt_summary(d['lt']), 'page_bytes': net['bytes']}
    wait_sw(p); p.wait_for_load_state('networkidle'); p.wait_for_timeout(1500); sent_total(reset=True)
    net.update(bytes=0, reqs=0, sw=0)
    p.reload(); d = wait_mark(p, 'home')
    R['home_repeat'] = {'fcp_ms': d['fcp'], 'home_painted_ms': d['marks']['home'], 'longtasks': lt_summary(d['lt']), 'page_bytes': net['bytes'], 'from_sw': net['sw']}
    p.wait_for_timeout(1500)

    # ---- 3. route switches (cold = first time in this page load, warm = second time)
    routes = [('#/words', '.wrow'), (f'#/word/{WORD_ID}', '.flash'), ('#/grammar', '.unit-tile'), ('#/unit/1', '.gblock'),
              ('#/home', '.hero'), ('#/profile', '.avatar'), ('#/learn/daily', '.stage')]
    R['routes'] = {}
    for rnd in ('cold', 'warm'):
        for h, sel in routes:
            lt0 = p.evaluate('performance.now()')
            dom, paint = p.evaluate(NAV_JS, [h, sel])
            lt = lt_summary(perf(p)['lt'], lt0)
            R['routes'].setdefault(h.split('/')[1], {})[rnd] = {'paint_ms': paint, 'dom_ms': dom, 'longest_task_ms': lt['max_ms']}
            p.wait_for_timeout(400)

    # ---- 4. exercise input latency (tap option -> feedback footer painted)
    p.evaluate(NAV_JS, ['#/home', '.hero']); p.evaluate(NAV_JS, ['#/learn/new', '.stage'])
    taps = 0
    for _ in range(80):
        if taps >= 5: break
        p.wait_for_timeout(250)
        opt = p.locator('.stage .opt:not([disabled])')
        nxt = p.locator('.footer-bar [data-next], .footer-bar [data-c]')
        if opt.count() and not p.locator('.footer-bar.good, .footer-bar.bad').count():
            opt.first.click(); taps += 1; p.wait_for_timeout(400); continue
        if nxt.count(): nxt.first.click(); continue
        act = p.locator('.footer-bar [data-act]:not([disabled])')
        inp = p.locator('#ans:not([disabled])')
        if inp.count(): inp.fill('x'); p.locator('.footer-bar [data-act]').click(); continue
        chips = p.locator('.bank .chip:not(.used)')
        if chips.count():
            while chips.count(): chips.first.click()
            p.locator('.footer-bar [data-act]').click(); continue
        if act.count(): act.first.click()
    d = perf(p)
    fb = d.get('fb') or []
    clicks = [x[1] for x in d['ev'] if x[0] in ('click', 'pointerup', 'pointerdown')]
    R['input'] = {'tap_to_feedback_ms': fb, 'event_timing_max_ms': max(clicks) if clicks else None}
    R['heap_after_routes_mb'] = heap_mb(cdp)
    R['longtasks_session_total'] = lt_summary(d['lt'])

    # ---- 5. offline: SW must serve everything
    off = {}
    n_err = len(errors)
    cdp.send('Network.emulateNetworkConditions', {'offline': True, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})
    ctx.set_offline(True)
    if server: server.shutdown(); server.server_close(); server = None  # really gone: connection refused
    try:
        p.evaluate("history.replaceState(null, '', '#/home')"); p.reload(); p.wait_for_selector('.hero', timeout=15000); off['reload_home'] = True
        for h, sel in [('#/words', '.wrow'), (f'#/word/{WORD_ID}', '.flash'), ('#/grammar', '.unit-tile'), ('#/unit/7', '.gblock'),
                       ('#/practice/2', '.stage .q-title'), ('#/profile', '.avatar'), ('#/learn/new', '.stage .flash, .stage .opt')]:
            try: p.evaluate(NAV_JS, [h, sel]); off[h] = True
            except Exception as e: off[h] = 'FAIL ' + str(e)[:80]
        # Navigating to a fresh URL (deep link) offline
        p2 = ctx.new_page(); p2.goto(BASE + '?utm=x#/grammar'); p2.wait_for_selector('.unit-tile', timeout=15000); off['deep_link_new_tab'] = True
    except Exception as e:
        off['error'] = str(e)[:200]
        try: off['page_text'] = p.inner_text('#app')[:200]
        except Exception: pass
    ctx.set_offline(False)
    R['offline'] = off
    # Uncached Twemoji images legitimately fail offline (native emoji fallback); report them separately.
    R['offline_console'] = errors[n_err:]; del errors[n_err:]
    ctx.close()
    b.close()

if server: server.shutdown()
R['console_errors'] = errors


# ---------------------------------------------------------------- report
def kb(n): return f'{n / 1024:.0f} KB'
fv, rv, hc, hr = R['first_visit'], R['repeat_visit'], R['home_cold'], R['home_repeat']
print(f"\nAkıcı perf — {BASE}  gzip={R['gzip']}  throttle={'4x CPU + Slow 4G' if R['throttle'] else 'off'}")
print('-' * 72)
print(f"First visit (cold)      FCP {fv['fcp_ms']:>5} ms  onboarding painted {fv['onboarding_painted_ms']:>5} ms  LCP {fv['lcp_ms']} ms")
print(f"                        page {kb(fv['page_bytes'])} in {fv['page_requests']} req ({kb(fv['page_bytes_at_paint'])} before paint), total incl. SW precache {kb(fv.get('server_bytes_incl_sw', 0))}  heap {fv['heap_mb']} MB")
print(f"                        long tasks {fv['longtasks']}")
print(f"Repeat visit            FCP {rv['fcp_ms']:>5} ms  onboarding painted {rv['onboarding_painted_ms']:>5} ms  from SW {rv['from_sw']}  network {kb(rv.get('server_bytes', 0))}")
print(f"Returning user, cold    FCP {hc['fcp_ms']:>5} ms  home painted {hc['home_painted_ms']:>5} ms  long tasks {hc['longtasks']}")
print(f"Returning user, repeat  FCP {hr['fcp_ms']:>5} ms  home painted {hr['home_painted_ms']:>5} ms  long tasks {hr['longtasks']}")
print('Route switch (hash -> painted)   cold / warm   (longest task cold/warm)')
for k, v in R['routes'].items():
    print(f"  {k:<10} {v['cold']['paint_ms']:>6} / {v['warm']['paint_ms']:<6} ms   ({v['cold']['longest_task_ms']} / {v['warm']['longest_task_ms']} ms)")
print(f"Exercise tap -> feedback painted: {R['input']['tap_to_feedback_ms']} ms (Event Timing max {R['input']['event_timing_max_ms']} ms)")
print(f"JS heap after routes: {R['heap_after_routes_mb']} MB   long tasks whole session: {R['longtasks_session_total']}")
print(f"Offline: {json.dumps(R['offline'], ensure_ascii=False)}")
print(f"Offline-phase console messages (image fallbacks expected): {len(R['offline_console'])}")
print(f"Console errors: {len(errors)}"); [print('  ', e) for e in errors[:20]]
sizes = []
for f in ['data/words.json', 'data/grammar.json', 'data/grammar-index.json']:
    fp = os.path.join(ROOT, f)
    if os.path.exists(fp):
        raw = open(fp, 'rb').read(); sizes.append(f"{f} {kb(len(raw))} (gzip {kb(len(gzip.compress(raw, 6)))})")
print('Data files: ' + '; '.join(sizes))
import subprocess
chk = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'build_data.py'), '--check'], capture_output=True, text=True)
print('sw.js / data build: ' + (chk.stdout.strip() or chk.stderr.strip()))
if args.json: json.dump(R, open(args.json, 'w'), indent=1, ensure_ascii=False)
ok_off = bool(R['offline']) and all(v is True for v in R['offline'].values())
sys.exit(0 if ok_off and not errors else 1)
