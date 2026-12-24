"""Validate grammar unit files. Usage: python3 validate_grammar.py data/grammar/g1.json 1 40"""
import json, sys
units = json.load(open(sys.argv[1], encoding='utf-8')); lo, hi = int(sys.argv[2]), int(sys.argv[3])
toc = {u[1]: u for u in json.load(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), 'grammar_toc.json')))}
errs = []
ids = [u.get('id') for u in units]
if ids != list(range(lo, hi+1)): errs.append(f"ids must be exactly {lo}..{hi} in order; got {ids[:5]}...")
TYPES = {'mcq','fill','order','fix'}
for u in units:
    i = u.get('id')
    for k in ('id','section','title','trTitle','level','summary','whyHard','blocks','mistakes','exercises'):
        if k not in u: errs.append(f"unit {i}: missing {k}")
    if i in toc and u.get('title') != toc[i][2]: errs.append(f"unit {i}: title must be {toc[i][2]!r}")
    if u.get('level') not in ('A1','A2','B1'): errs.append(f"unit {i}: level must be A1/A2/B1")
    bl = u.get('blocks', [])
    if len(bl) < 2: errs.append(f"unit {i}: need >=2 blocks")
    nex = sum(len(b.get('examples', [])) for b in bl)
    if nex < 6: errs.append(f"unit {i}: need >=6 examples total, have {nex}")
    for b in bl:
        if not b.get('h') or not b.get('text'): errs.append(f"unit {i}: block needs h and text")
        for e in b.get('examples', []):
            if not e.get('en') or not e.get('tr'): errs.append(f"unit {i}: example needs en+tr")
        if 'table' in b and not (isinstance(b['table'], list) and all(isinstance(r, list) for r in b['table'])): errs.append(f"unit {i}: table must be list of rows")
    if len(u.get('mistakes', [])) < 2: errs.append(f"unit {i}: need >=2 mistakes")
    for m in u.get('mistakes', []):
        if not (m.get('wrong') and m.get('right') and m.get('note')): errs.append(f"unit {i}: mistake needs wrong/right/note")
    ex = u.get('exercises', [])
    if len(ex) < 10: errs.append(f"unit {i}: need >=10 exercises, have {len(ex)}")
    types = {e.get('type') for e in ex}
    if len(types & TYPES) < 3: errs.append(f"unit {i}: use at least 3 exercise types")
    for n, e in enumerate(ex):
        t = e.get('type')
        if t not in TYPES: errs.append(f"unit {i} ex{n}: bad type {t}"); continue
        if not e.get('explain'): errs.append(f"unit {i} ex{n}: missing explain")
        if t == 'mcq':
            o = e.get('options', [])
            if not e.get('q') or len(o) < 3 or not isinstance(e.get('answer'), int) or not (0 <= e['answer'] < len(o)): errs.append(f"unit {i} ex{n}: mcq needs q, >=3 options, int answer index")
            if len(set(o)) != len(o): errs.append(f"unit {i} ex{n}: duplicate options")
        if t == 'fill':
            if '___' not in (e.get('q') or ''): errs.append(f"unit {i} ex{n}: fill q needs ___")
            if not isinstance(e.get('answer'), list) or not e['answer']: errs.append(f"unit {i} ex{n}: fill answer must be non-empty list of accepted strings")
        if t == 'order':
            w = e.get('words', []); a = e.get('answer', '')
            if not w or not a: errs.append(f"unit {i} ex{n}: order needs words+answer")
            elif sorted(x.lower().strip('.,?!') for x in w) != sorted(x.lower().strip('.,?!') for x in a.split()): errs.append(f"unit {i} ex{n}: order words don't match answer: {a!r}")
        if t == 'fix':
            if not e.get('q') or not e.get('answer') or e.get('q') == e.get('answer'): errs.append(f"unit {i} ex{n}: fix needs wrong q and different answer")
print(f"{len(units)} units checked, {len(errs)} problems")
for e in errs[:200]: print(' -', e)
sys.exit(1 if errs else 0)
