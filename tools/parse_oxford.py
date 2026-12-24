"""Parse Oxford 3000 text (pypdf extraction) into words.json grouped by headword."""
import re, json, sys
src, out = sys.argv[1], sys.argv[2]
lines = [l.replace("\xa0"," ").strip() for l in open(src, encoding="utf-8")]
POS = r"(indefinite article|definite article|infinitive marker|auxiliary v\.|modal v\.|exclam\./n\.|exclam\.|det\./pron\./adv\.|det\./number|number/det\.|det\./pron\.|det\./adj\.|adj\./pron\.|adj\./adv\.|conj\./prep\.|conj\./adv\.|prep\./adv\.|adv\./prep\.|adv\./pron\.|pron\./det\.|det\.|number|n\.|v\.|adj\.|adv\.|prep\.|conj\.|pron\.)"
entry = re.compile(r"^(?P<word>[A-Za-z][A-Za-z’',\-\. ]*?[A-Za-z\.]?)(?P<sup>[12])?(?: \((?P<gloss>[^)]*)\))?\s+(?P<pos>" + POS + r"(?:,\s*" + POS + r")*)\s*,?$")
level = None
items = []
pending = None
for l in lines:
    if not l or l.startswith('©') or l.startswith('The Oxford 3000') : continue
    if re.fullmatch(r"(A1|A2|B1|B2)", l): level = l; continue
    if level is None: continue
    # continuation lines
    if pending and re.fullmatch(POS + r"(?:,\s*" + POS + r")*", l):
        pending['pos'] += ', ' + l; continue
    m = entry.match(l)
    if not m:
        # entry whose POS wrapped to next line, e.g. "second1 (next after the first) det./"
        m2 = re.match(r"^(?P<word>[A-Za-z][A-Za-z’'\- ]*?)(?P<sup>[12])?(?: \((?P<gloss>[^)]*)\))?\s+(?P<pos>.*[,/])\s*$", l)
        if m2:
            pending = dict(w=m2['word'].strip(), gloss=m2['gloss'], pos=m2['pos'].rstrip(',/ '), lvl=level); items.append(pending); continue
        print('UNPARSED', level, repr(l), file=sys.stderr); continue
    pending = dict(w=m['word'].strip(), gloss=m['gloss'], pos=m['pos'], lvl=level)
    items.append(pending)

LV = {'A1':1,'A2':2,'B1':3,'B2':4}
heads = {}
for it in items:
    w = it['w'].replace('’',"'")
    key = (w.lower(), it['gloss'] or '')
    pos = [p.strip() for p in re.split(r",\s*", it['pos']) if p.strip()]
    h = heads.setdefault(key, dict(w=w, gloss=it['gloss'], lvl=it['lvl'], pos=[]))
    if LV[it['lvl']] < LV[h['lvl']]: h['lvl'] = it['lvl']
    for p in pos:
        if p not in h['pos']: h['pos'].append(p)
res = list(heads.values())
for i, h in enumerate(res):
    h['id'] = i + 1
    if not h['gloss']: del h['gloss']
json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
from collections import Counter
print(len(items), 'entries;', len(res), 'headwords;', Counter(h['lvl'] for h in res))
