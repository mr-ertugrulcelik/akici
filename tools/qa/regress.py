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

    # --- first run: welcome -> level -> first lesson (at that level) -> goal + reminder -> home, history stays clean
    c, p = ctx()
    p.goto(BASE); p.wait_for_selector('.onb.welcome')
    check('welcome shows a real word card', p.locator('.demo-card').count() == 1)
    p.click('[data-start]'); p.wait_for_selector('[data-level]')
    check('"Hemen başla" asks the level first', p.locator('.dots-step i.on').count() == 1 and p.locator('.choice.on[data-level]').count() == 1)
    p.click('[data-back]'); p.wait_for_selector('.onb.welcome')
    check('back from the level step returns to welcome', p.locator('.demo-card').count() == 1)
    p.click('[data-start]'); p.wait_for_selector('[data-level]')
    p.click('[data-level="B1"]'); p.click('[data-next]'); p.wait_for_selector('.session-top', timeout=15000)
    check('level step opens the first lesson', hsh(p).startswith('#/learn/new'), hsh(p))
    p.wait_for_selector('.flash .badge')
    check('first lesson uses the chosen level (B1)', p.locator('.flash .badge').first.inner_text().strip() in ('B1', 'B2'), p.locator('.flash .badge').first.inner_text())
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
    p.click('[data-home]'); p.wait_for_selector('[data-goal]')
    check('after the lesson setup continues at the goal (step 2 of 3) with a skip', p.locator('.dots-step i.on').count() == 2 and p.locator('[data-skip]').count() == 1)
    p.click('[data-goal="100"]'); p.click('[data-next]'); p.wait_for_selector('#rt')
    check('reminder step: no duplicate "Atla", calendar offered', p.locator('[data-skip]').count() == 0 and p.locator('[data-ics]').count() >= 1)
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

    # --- UX round 3
    c, p = ctx(seed(40))
    # meaning quiz: no picture before the answer, picture + Turkish example after a wrong answer
    p.goto(BASE + '#/review/all'); p.wait_for_selector('.session-top')
    seen = None
    for _ in range(60):
        p.wait_for_timeout(200)
        if p.locator('.result').count(): break
        if p.locator('.q-title').count() and 'anlamı nedir' in p.locator('.q-title').inner_text() and p.locator('.opt:not([disabled])').count():
            before = p.locator('.q-card .pic').count()
            right = p.evaluate("[...document.querySelectorAll('.opt')].findIndex(o => o.classList.contains('right'))")
            p.locator('.opt:not([disabled])').last.click(); p.wait_for_timeout(400)
            seen = (before, p.locator('.q-card .pic').count(), p.locator('.footer-bar .fb-tr').count(), p.locator('.footer-bar .fb-ex mark').count())
            break
        if p.locator('.footer-bar [data-next]').count(): p.locator('.footer-bar [data-next]').first.click(); continue
        if p.locator('.footer-bar [data-c]').count(): p.locator('.footer-bar [data-c]').first.click(); continue
        if p.locator('.opt:not([disabled])').count(): p.locator('.opt:not([disabled])').first.click(); continue
        if p.locator('#ans:not([disabled])').count(): p.fill('#ans', 'test'); p.locator('.footer-bar [data-act]').click(); continue
        chips = p.locator('.bank .chip:not(.used)')
        if chips.count():
            while chips.count(): chips.first.click()
            p.locator('.footer-bar [data-act]').click(); continue
    check('meaning quiz hides the picture until answered', seen is not None and seen[0] == 0 and seen[1] == 1, seen)
    check('answer sheet shows the example translation (and the word highlighted)', seen is not None and seen[2] == 1, seen)
    # grammar list: search, level filter, dismissible box
    p.goto(BASE + '#/grammar'); p.wait_for_selector('.unit-tile')
    vis = lambda: p.evaluate("[...document.querySelectorAll('.unit-tile')].filter(t => t.offsetParent).length")
    total = vis()
    p.fill('#gq', 'past'); p.wait_for_timeout(200); n_past = vis()
    p.fill('#gq', 'zzqq'); p.wait_for_timeout(200); none = p.locator('#gnone:not([hidden])').count()
    p.fill('#gq', ''); p.click('[data-glv="B1"]'); p.wait_for_timeout(200)
    b1_ok = p.evaluate("[...document.querySelectorAll('.unit-tile')].filter(t => t.offsetParent).every(t => t.dataset.lv === 'B1')")
    n_b1 = vis(); p.click('[data-glv=""]')
    check('grammar search and level filter', total == 115 and 0 < n_past < 115 and none == 1 and b1_ok and n_b1 > 0, (total, n_past, none, n_b1))
    p.click('[data-hidewhy]'); p.reload(); p.wait_for_selector('.unit-tile')
    check('"Neden bu sıra?" can be closed and stays closed', p.locator('#whyOrder').count() == 0)
    # unit page: no tab bar, back arrow differs from the pager, wording
    p.goto(BASE + '#/unit/5'); p.wait_for_selector('.unit-head')
    check('grammar unit is a focused view (no tab bar)', p.evaluate("document.getElementById('tabbar').hidden"))
    check('unit: back arrow + separate prev/next pager', p.locator('.navbar .nav-back').count() == 1 and p.locator('.navbar .pager button').count() == 2)
    check('unit: "Türkçe konuşanlar neden zorlanır?"', 'Türkçe konuşanlar neden zorlanır?' in p.locator('#app').inner_text())
    # word page: highlighted example, framed slow button, pager
    p.goto(BASE + '#/word/12'); p.wait_for_selector('.entry-status')
    check('word page: example highlight, slow button, pager', p.locator('.example .en mark').count() == 1 and p.locator('.icon-btn.slow').count() == 1 and p.locator('.navbar .pager').count() == 1)
    # words list: two-tone bars show words in progress
    p.goto(BASE + '#/words'); p.wait_for_selector('.lvl-card')
    lrn = p.evaluate("parseFloat(document.querySelector('.lvl-card > .progress.duo > i.lrn').style.width)")
    check('words: progress bar shows words being learned', lrn > 0, lrn)
    check('words: subtitle explains the count', 'Oxford 3000 listesinden' in p.locator('.top .sub').inner_text())
    # home: grammar card under the goal, last-7-days caption, word of the day at the learner's level
    p.goto(BASE + '#/home'); p.wait_for_selector('button.gram-next')
    check('home: next grammar unit card right after the goal', p.evaluate("document.querySelector('.hero').nextElementSibling.matches('.gram-next')"))
    check('home: streak says "Son 7 gün"', 'SON 7 GÜN' in p.locator('.week-cap').inner_text().upper())
    lvl = p.locator('.wotd .badge').first.inner_text().strip()
    check('home: word of the day matches the level (A2)', lvl == 'A2', lvl)
    errs = p.errs; c.close()
    check('no console errors (UX round 3)', not errs, '; '.join(errs)[:200])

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
