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

    # --- first run: welcome -> first lesson -> setup -> home, history stays clean
    c, p = ctx()
    p.goto(BASE); p.wait_for_selector('.onb.welcome')
    check('welcome shows a real word card', p.locator('.demo-card').count() == 1)
    p.click('[data-start]'); p.wait_for_selector('.session-top', timeout=15000)
    check('"Hemen başla" opens the first lesson', hsh(p).startswith('#/learn/new'), hsh(p))
    for _ in range(80):  # same driver as smoke.py: continue / first option / type / build
        p.wait_for_timeout(250)
        if p.locator('.result').count(): break
        if p.locator('.footer-bar [data-next]').count(): p.locator('.footer-bar [data-next]').first.click(); continue
        if p.locator('.footer-bar [data-c]').count(): p.locator('.footer-bar [data-c]').first.click(); continue
        if p.locator('.opt:not([disabled])').count(): p.locator('.opt:not([disabled])').first.click(); continue
        if p.locator('#ans:not([disabled])').count(): p.fill('#ans', 'test'); p.locator('.footer-bar [data-act]').click(); continue
        chips = p.locator('.bank .chip:not(.used)')
        if chips.count():
            while chips.count(): chips.first.click()
            p.locator('.footer-bar [data-act]').click(); continue
    check('first lesson reaches results', p.locator('.result').count() == 1)
    check('results lead to setup', 'Planını oluştur' in p.locator('.footer-bar').inner_text())
    p.click('[data-home]'); p.wait_for_selector('.dots-step')
    check('setup has 3 steps and a skip', p.locator('.dots-step i').count() == 3 and p.locator('[data-skip]').count() == 1)
    p.click('[data-level="B1"]'); p.click('[data-next]'); p.click('[data-goal="100"]'); p.click('[data-next]'); p.wait_for_selector('#rt')
    p.click('[data-finish]'); p.wait_for_selector('.hero')
    stj = json.loads(p.evaluate("localStorage.getItem('akici:v1')"))['profile']
    check('setup saved level/goal', stj['level'] == 'B1' and stj['goalXp'] == 100 and stj['setupDone'] is True, str(stj)[:80])
    check('no setup card after setup', p.locator('.setup-card').count() == 0)
    p.go_back(); p.wait_for_timeout(900)
    check('back from home after first run does not reopen welcome/setup/lesson', p.locator('.onb, .session-top').count() == 0, hsh(p) or p.url)
    errs = p.errs; c.close()
    check('no console errors (first run)', not errs, '; '.join(errs)[:200])

    # --- skip setup from home card
    c, p = ctx(seed(3).replace("setupDone:true", "setupDone:false"))
    p.goto(BASE + '#/home'); p.wait_for_selector('.hero')
    check('setup card shown until setup is done', p.locator('.setup-card').count() == 1)
    p.click('.setup-card'); p.wait_for_selector('[data-skip]'); p.click('[data-skip]'); p.wait_for_selector('.hero')
    check('skipping setup hides the card', p.locator('.setup-card').count() == 0)
    c.close()

    # --- old profiles (no setupDone field) are treated as set up
    c, p = ctx(seed(3).replace(",setupDone:true", ""))
    p.goto(BASE + '#/home'); p.wait_for_selector('.hero')
    check('existing users never see the setup card', p.locator('.setup-card').count() == 0)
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

    # --- Phase 3: reload mid-lesson keeps answers, bad routes, multi-tab sync, keyboard meta
    check('viewport resizes content for the keyboard (Android)', 'interactive-widget=resizes-content' in html)
    c, p = ctx(seed(0))
    p.goto(BASE + '#/learn/new'); p.wait_for_selector('.flash')
    for _ in range(12):  # through the 5 intro cards and a few exercises
        p.wait_for_timeout(200)
        if p.locator('.footer-bar [data-next]').count(): p.locator('.footer-bar [data-next]').first.click(); continue
        if p.locator('.footer-bar [data-c]').count(): p.locator('.footer-bar [data-c]').first.click(); continue
        if p.locator('.opt:not([disabled])').count(): p.locator('.opt:not([disabled])').first.click(); continue
        if p.locator('#ans:not([disabled])').count(): p.fill('#ans', 'test'); p.locator('.footer-bar [data-act]').click(); continue
    before = json.loads(p.evaluate("localStorage.getItem('akici:v1')"))
    p.reload(); p.wait_for_timeout(1200)
    after = json.loads(p.evaluate("localStorage.getItem('akici:v1')"))
    seen = sum(1 for w in after['words'].values() if w.get('s', 0) > 0)
    check('reload mid-lesson saves the answers given so far', seen > 0 and after['streak']['n'] >= 1, f'{seen} graded words')
    for r, want in [('#/learn/cat/zzz', 'Konu bulunamadı'), ('#/learn/word/999999', 'Kelime bulunamadı'), ('#/learn/level/C9', 'Seviye bulunamadı')]:
        p.goto(BASE + r); p.wait_for_timeout(700)
        check(f'bad lesson link {r}', want in p.locator('#app').inner_text())
    p.goto(BASE + '#/word/999999'); p.wait_for_timeout(700)
    check('missing word page has a back button', p.locator('[data-back]').count() >= 1)
    p.goto(BASE + '#/words?st=bogus'); p.wait_for_selector('.status-seg button'); p.wait_for_timeout(300)
    check('unknown words filter falls back to "Tümü"', p.locator('.status-seg button.on').get_attribute('data-st') == 'all')
    # two tabs: a change in one shows up in the other
    p.goto(BASE + '#/home'); p.wait_for_selector('.hero')
    p2 = c.new_page(); p2.errs = []; p2.on('pageerror', lambda e: p2.errs.append(str(e))); p2.goto(BASE + '#/profile'); p2.wait_for_selector('#pname')
    p2.fill('#pname', 'Zeynep'); p2.locator('#pname').blur(); p2.wait_for_timeout(600)
    check('other tab picks up changes (name on home)', 'Zeynep' in p.locator('.greet').inner_text(), p.locator('.greet').inner_text())
    errs = p.errs + p2.errs; c.close()
    check('no console errors (phase 3)', not errs, '; '.join(errs)[:200])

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
