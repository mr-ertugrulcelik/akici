"""Regression checks for navigation, data safety and first-run UX.

    python tools/qa/regress.py [BASE_URL]      (default http://127.0.0.1:8765/)

Needs Playwright with system Chrome. Prints one line per check and exits 1 if any check fails.
"""
import json, re, sys, urllib.request
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/'
fails = []


def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{info}]' if info else ''))
    if not ok: fails.append(name)


def seed(words=40, onboarded=True, extra=''):
    return """(()=>{if(sessionStorage.__seeded)return;sessionStorage.__seeded=1;
const t=new Date(),f=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'),d=f(t);
const words={};for(let i=1;i<=%d;i++)words[i]={b:i%%6,due:d,s:3,r:2,w:1,l:d};
const st={v:1,profile:{name:'Ayşe',level:'A2',goalXp:50,newPerDay:10,onboarded:%s,setupDone:true,created:d},words,streak:{n:3,last:d,best:5,freeze:1}};%s
localStorage.setItem('akici:v1',JSON.stringify(st));})()""" % (words, 'true' if onboarded else 'false', extra)


with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome')
    def ctx(init=None, w=390, h=844):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
        if init: c.add_init_script(init)
        p = c.new_page(); p.errs = []
        p.on('pageerror', lambda e: p.errs.append(str(e)))
        p.on('console', lambda m: m.type == 'error' and p.errs.append(m.text))
        return c, p
    hsh = lambda p: p.evaluate('location.hash')

    # --- static HTML seen by crawlers / link previews
    html = urllib.request.urlopen(BASE).read().decode()
    body = re.sub(r'<script.*?</script>', '', html.split('<body>')[1], flags=re.S)
    text = ' '.join(re.sub(r'<[^>]+>', ' ', body).split())
    check('crawler text has no tab labels / loading text', 'Bugün Kelimeler' not in text and 'yükleniyor' not in text, text[:90])
    for tag in ['og:title', 'og:description', 'og:image', 'twitter:card', 'rel="canonical"']:
        check(f'meta {tag}', tag in html)

    # --- onboarding finished -> back must not reopen onboarding
    c, p = ctx()
    p.goto(BASE); p.wait_for_selector('.onb')
    p.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('akici:v1')||'null')}""")
    c.close()
    c, p = ctx(seed())
    p.goto(BASE + '#/onboarding'); p.wait_for_timeout(900)
    check('onboarded user on #/onboarding is sent home', hsh(p) == '#/home' and p.locator('.hero').count() == 1, hsh(p))
    check('tab bar built by JS', p.locator('#tabbar a').count() == 4)

    # --- lesson: quit -> back must not restart it
    p.goto(BASE + '#/home'); p.wait_for_selector('.hero'); p.click('.hero .btn'); p.wait_for_selector('.session-top'); p.wait_for_timeout(400)
    p.click('[data-quit]'); p.wait_for_timeout(300); p.click('[data-end]'); p.wait_for_timeout(700)
    p.go_back(); p.wait_for_timeout(900)
    check('back after quitting a lesson does not restart it', p.locator('.session-top').count() == 0, hsh(p))

    # --- grammar practice: quit -> back must not restart it
    p.goto(BASE + '#/unit/1'); p.wait_for_selector('.gblock'); p.goto(BASE + '#/practice/1'); p.wait_for_selector('.stage .q-title')
    p.click('[data-quit]'); p.wait_for_timeout(300); p.click('[data-end]'); p.wait_for_timeout(700)
    p.go_back(); p.wait_for_timeout(900)
    check('back after quitting grammar practice does not restart it', p.locator('.stage .q-title').count() == 0, hsh(p))

    # --- backup nudge on home (40 words, never exported)
    p.goto(BASE + '#/home'); p.wait_for_selector('.hero'); p.wait_for_timeout(300)
    check('backup nudge shown', p.locator('#bkNudge').count() == 1)
    p.click('[data-snooze]'); p.wait_for_timeout(200); p.reload(); p.wait_for_selector('.hero'); p.wait_for_timeout(300)
    check('backup nudge snoozed', p.locator('#bkNudge').count() == 0)
    p.goto(BASE + '#/profile'); p.wait_for_selector('#bkInfo')
    check('profile shows backup status', 'yedek' in p.locator('#bkInfo').inner_text().lower())
    errs = p.errs; c.close()
    check('no console errors (nav/backup)', not errs, '; '.join(errs)[:200])

    # --- corrupted storage with a backup -> restored
    bak = seed(12).replace("localStorage.setItem('akici:v1',JSON.stringify(st));", "localStorage.setItem('akici:v1:bak',JSON.stringify({at:'2026-01-01',data:st}));localStorage.setItem('akici:v1','{broken');")
    c, p = ctx(bak)
    p.goto(BASE); p.wait_for_timeout(1500)
    st = json.loads(p.evaluate("localStorage.getItem('akici:v1')"))
    check('corrupted data restored from daily backup', len(st.get('words', {})) == 12 and p.locator('.hero').count() == 1, f"{len(st.get('words', {}))} words")
    check('corrupted raw data parked, not lost', p.evaluate("localStorage.getItem('akici:v1:corrupt')") == '{broken')
    check('recovery toast shown', 'yedekten' in (p.locator('#toast').inner_text() or ''))
    c.close()

    # --- corrupted storage without backup -> onboarding, raw kept
    c, p = ctx("localStorage.setItem('akici:v1','{broken')")
    p.goto(BASE); p.wait_for_timeout(1500)
    check('corrupted without backup keeps raw copy', p.evaluate("localStorage.getItem('akici:v1:corrupt')") == '{broken')
    c.close()
    b.close()

print(f'\n{len(fails)} failed' if fails else '\nall passed')
sys.exit(1 if fails else 0)
