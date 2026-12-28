"""End-to-end smoke test with system Chrome. Usage: python smoke.py [base_url] [out_dir]"""
import sys, os, json, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/'
OUT = sys.argv[2] if len(sys.argv) > 2 else __import__('tempfile').gettempdir() + '/akici-shots'
os.makedirs(OUT, exist_ok=True)
errors, timings = [], {}

def shot(p, name): p.screenshot(path=f'{OUT}/{name}.png', full_page=False)

def answer_any(p, n=60):
    """Drive a session: click first option / type answer / build sentence, then continue."""
    for _ in range(n):
        p.wait_for_timeout(250)
        if p.locator('.result').count(): return True
        nxt = p.locator('.footer-bar [data-next]')
        if nxt.count(): nxt.first.click(); continue
        c = p.locator('.footer-bar [data-c]')
        if c.count(): c.first.click(); continue
        opt = p.locator('.opt:not([disabled])')
        if opt.count(): opt.first.click(); continue
        inp = p.locator('#ans:not([disabled])')
        if inp.count():
            inp.fill('test'); p.locator('.footer-bar [data-act]').click(); continue
        chips = p.locator('.bank .chip:not(.used)')
        if chips.count():
            while chips.count(): chips.first.click()
            p.locator('.footer-bar [data-act]').click(); continue
    return False

with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', headless=True)
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='tr-TR', is_mobile=True, has_touch=True)
    p = ctx.new_page()
    p.on('console', lambda m: m.type in ('error', 'warning') and errors.append(f'[{m.type}] {m.text}'))
    p.on('pageerror', lambda e: errors.append(f'[pageerror] {e}'))
    t0 = time.time(); p.goto(BASE); p.wait_for_selector('.onb'); timings['first_screen_ms'] = int((time.time() - t0) * 1000)
    shot(p, '01-welcome')
    p.click('[data-start]'); p.wait_for_selector('[data-level]'); shot(p, '01b-level')
    p.click('[data-level="A2"]'); p.click('[data-next]'); p.wait_for_selector('.flash'); p.wait_for_timeout(700); shot(p, '02-first-lesson')
    ok = answer_any(p, 120); p.wait_for_timeout(500); shot(p, '03-first-result'); timings['lesson_finished'] = ok
    p.click('[data-home]'); p.wait_for_selector('[data-goal]'); shot(p, '05-setup-goal')
    p.click('[data-goal="50"]'); p.click('[data-next]'); shot(p, '06-setup-reminder'); p.click('[data-finish]')
    p.wait_for_selector('.hero'); p.wait_for_timeout(800); shot(p, '07-home')
    p.click('.hero .btn'); p.wait_for_selector('.session-top'); p.wait_for_timeout(700); shot(p, '08-daily')
    answer_any(p, 120); p.wait_for_timeout(500); shot(p, '08b-result')
    p.goto(BASE + '#/words'); p.wait_for_selector('.wrow'); p.wait_for_timeout(600); shot(p, '09-words')
    p.fill('#q', 'kitap'); p.wait_for_timeout(400); shot(p, '10-search')
    p.click('.wrow'); p.wait_for_selector('.flash'); p.wait_for_timeout(500); shot(p, '11-word')
    p.goto(BASE + '#/words'); p.click('[data-f="cat"]'); p.wait_for_timeout(300); shot(p, '12-cats')
    t0 = time.time(); p.goto(BASE + '#/grammar'); p.wait_for_selector('.unit-tile'); timings['grammar_list_ms'] = int((time.time() - t0) * 1000); shot(p, '13-grammar')
    p.goto(BASE + '#/unit/1'); p.wait_for_selector('.gblock'); shot(p, '14-unit')
    p.goto(BASE + '#/practice/1'); p.wait_for_selector('.stage .q-title'); shot(p, '15-practice')
    ok = answer_any(p, 80); shot(p, '16-practice-result'); timings['practice_finished'] = ok
    p.goto(BASE + '#/profile'); p.wait_for_selector('.avatar'); shot(p, '17-profile')
    p.emulate_media(color_scheme='dark'); p.evaluate("localStorage.setItem('x','1')")
    p.goto(BASE + '#/home'); p.wait_for_selector('.hero'); p.wait_for_timeout(400)
    st = p.evaluate("JSON.parse(localStorage.getItem('akici:v1'))")
    print(json.dumps({'xp': st['xp'], 'streak': st['streak'], 'words': len(st['words']), 'grammar': st['grammar']}, ensure_ascii=False))
    b.close()
print('timings', timings)
print('errors', len(errors)); [print(' ', e) for e in errors[:40]]
