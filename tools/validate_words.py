"""Validate a generated words chunk against its base chunk. Usage: python3 validate_words.py data/words/w1.json tools/chunks/chunk1.json"""
import json, sys, re
out, base = json.load(open(sys.argv[1], encoding='utf-8')), json.load(open(sys.argv[2], encoding='utf-8'))
CATS = set("people family body health food home clothes nature animals weather places city travel transport work school technology media sport hobbies art music time numbers colours feelings character communication money shopping society law science business actions describing function abstract".split())
errs = []
bid = {b['id']: b for b in base}
oid = {o.get('id'): o for o in out}
missing = [b['id'] for b in base if b['id'] not in oid]
if missing: errs.append(f"missing ids: {missing[:30]}{'...' if len(missing)>30 else ''} ({len(missing)})")
for o in out:
    i = o.get('id'); b = bid.get(i)
    if not b: errs.append(f"unknown id {i}"); continue
    for k in ('w','lvl','pos'):
        if o.get(k) != b.get(k): errs.append(f"{i}: field {k} changed ({o.get(k)!r} vs {b.get(k)!r})")
    for k in ('tr','ipa','ex','exTr','e','cat'):
        if not isinstance(o.get(k), str) or not o[k].strip(): errs.append(f"{i} {b['w']}: empty/missing {k}")
    if o.get('cat') and o['cat'] not in CATS: errs.append(f"{i} {b['w']}: bad cat {o['cat']}")
    ex = (o.get('ex') or '').lower()
    stems = [s.strip() for s in re.split(r",", b['w'].lower())]
    ok = any(s[:max(3, len(s)-2)] in ex for s in stems) or any(s in ex for s in stems)
    if not ok and len(b['w']) > 2: errs.append(f"{i} {b['w']}: example doesn't seem to contain the word: {o.get('ex')!r}")
    if len((o.get('ex') or '').split()) > 18: errs.append(f"{i} {b['w']}: example too long")
    if o.get('ipa') and not o['ipa'].startswith('/'): errs.append(f"{i} {b['w']}: ipa should be /.../")
print(f"{len(out)} entries checked, {len(errs)} problems")
for e in errs[:200]: print(' -', e)
sys.exit(1 if errs else 0)
