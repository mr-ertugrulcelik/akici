"""Clean-URL (history) mode checks. Build and serve a history-mode copy first, e.g.:
    cp -R . /tmp/h && cd /tmp/h && python3 tools/set_router.py history --site http://127.0.0.1:8767/ \
      && python3 tools/build_data.py && sh tools/assemble_site.sh
    python3 tools/qa/spa_server.py /tmp/h/_site 8767 &      # serves index.html for unknown paths, like the hosts do
    python3 tools/qa/history.py http://127.0.0.1:8767/
"""
import sys, json, time, os
from playwright.sync_api import sync_playwright
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'regress.py')).read()
exec(src[src.index('def seed'):src.index('with sync_playwright')])
B=(sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8767/').rstrip('/') + '/'
ok=True
def check(n,c,d=''):
    global ok; ok&=bool(c); print(('PASS ' if c else 'FAIL ')+n+('' if c else '  ['+str(d)+']'))
for _ in range(40):
    try:
        import urllib.request; urllib.request.urlopen(B); break
    except Exception: time.sleep(0.25)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome')
    c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); c.add_init_script(seed(40))
    p=c.new_page(); errs=[]; p.on('pageerror',lambda e: errs.append(str(e))); p.on('console',lambda m: m.type=='error' and errs.append(m.text))
    p.goto(B+'word/12'); p.wait_for_selector('.entry-stats', timeout=10000)
    check('deep link /word/12 opens with styles', 'Jakarta' in p.evaluate('getComputedStyle(document.body).fontFamily'), p.url)
    check('tab bar links are clean URLs', p.locator('#tabbar a').first.get_attribute('href')=='/home', p.locator('#tabbar a').first.get_attribute('href'))
    p.goto(B+'home'); p.wait_for_selector('.hero')
    p.evaluate('window.__noReload = 1'); p.locator('#tabbar a[data-tab=grammar]').click(); p.wait_for_timeout(500)
    check('tab click navigates without reload', p.url==B+'grammar' and p.evaluate('window.__noReload') == 1, p.url)
    p.locator('#tabbar a[data-tab=home]').click(); p.wait_for_selector('.hero')
    p.locator('a.stat.link').first.click(); p.wait_for_timeout(500)
    check('home stat link -> /words?st=mastered', p.url==B+'words?st=mastered' and p.locator('.status-seg button.on').get_attribute('data-st')=='mastered', p.url)
    p.go_back(); p.wait_for_selector('.hero')
    check('browser back returns home', p.url==B+'home', p.url)
    p.goto(B+'#/word/5'); p.wait_for_timeout(800)
    check('old #/ link rewritten to clean URL', p.url==B+'word/5', p.url)
    p.goto(B+'learn/cat/zzz'); p.wait_for_timeout(800)
    check('bad lesson link message', 'Konu bulunamadı' in p.locator('#app').inner_text())
    p.goto(B+'nonsense/route'); p.wait_for_timeout(800)
    check('unknown route -> /home', p.url==B+'home', p.url)
    # in-app back after deep link: word page back button returns to words, not out of the app
    p2=c.new_page(); p2.goto(B+'word/7'); p2.wait_for_selector('[data-back], .navbar')
    p2.locator('.navbar [data-back], .navbar button').first.click(); p2.wait_for_timeout(600)
    check('back button after deep link stays in app', p2.url.startswith(B) and 'words' in p2.url, p2.url)
    # lesson exit replaces history entry
    p.goto(B+'home'); p.wait_for_selector('.hero'); p.goto(B+'learn/new'); p.wait_for_selector('.flash')
    check('lesson renders on clean URL', p.locator('.flash').count()>0)
    p.goto(B+'settings'); p.wait_for_timeout(800)
    check('settings route', p.locator('#settings').count()>0, p.url)
    # offline reload of a deep link served from the service worker
    p.goto(B+'home'); p.wait_for_selector('.hero'); p.wait_for_timeout(2500)
    p.evaluate("navigator.serviceWorker.ready"); c.set_offline(True)
    p.goto(B+'grammar'); p.wait_for_timeout(1500)
    check('offline deep link loads from cache', p.locator('#tabbar a.active').get_attribute('data-tab')=='grammar', p.url)
    c.set_offline(False)
    check('no console errors', not errs, '; '.join(errs)[:300])
print('all passed' if ok else 'FAILURES'); sys.exit(0 if ok else 1)
