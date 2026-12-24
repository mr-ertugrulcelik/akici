"""Build step for content + service worker. Run after ANY change (data, JS, CSS, HTML) and before every deploy:

    python3 tools/build_data.py           # rebuild data/words.json, data/grammar.json, stamp sw.js
    python3 tools/build_data.py --check   # exit 1 if data or sw.js are out of date (CI / pre-deploy)

1. Merges data/words/w*.json -> data/words.json and data/grammar/g*.json -> data/grammar.json (minified).
2. Regenerates the PRECACHE list in sw.js from the files that actually exist (a 404 in cache.addAll() would break
   the service-worker install) and sets VERSION to a content hash of all of them, so every deploy that changes
   anything reaches installed users.
"""
import glob, hashlib, json, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
check = '--check' in sys.argv
stale = []


def write(rel, text):
    path = os.path.join(root, rel)
    old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
    if old == text: return
    if check: stale.append(rel); return
    with open(path, 'w', encoding='utf-8') as f: f.write(text)


# ---- 1. data
words = []
def sources(folder, prefix):  # only wN.json / gN.json, numeric order (ignores backups like w3_old.json)
    fs = [p for p in glob.glob(f'{root}/data/{folder}/*.json') if re.fullmatch(prefix + r'\d+\.json', os.path.basename(p))]
    return sorted(fs, key=lambda p: int(re.sub(r'\D', '', os.path.basename(p))))


for f in sources('words', 'w'):
    words += json.load(open(f, encoding='utf-8'))
words.sort(key=lambda w: w['id'])
assert len({w['id'] for w in words}) == len(words), 'duplicate word ids'
write('data/words.json', json.dumps(words, ensure_ascii=False, separators=(',', ':')))

units = []
for f in sources('grammar', 'g'):
    units += json.load(open(f, encoding='utf-8'))
units.sort(key=lambda u: u['id'])
assert len({u['id'] for u in units}) == len(units), 'duplicate grammar unit ids'
write('data/grammar.json', json.dumps(units, ensure_ascii=False, separators=(',', ':')))

# ---- 2. service worker precache + version
def rel(p): return os.path.relpath(p, root).replace(os.sep, '/')

files = ['index.html', 'manifest.webmanifest']
files += sorted(rel(p) for p in glob.glob(f'{root}/css/*.css'))
files += sorted(rel(p) for p in glob.glob(f'{root}/fonts/*.css') + glob.glob(f'{root}/fonts/*.woff2'))  # self-hosted fonts
files += sorted(rel(p) for p in glob.glob(f'{root}/js/*.js'))
files += sorted(rel(p) for p in glob.glob(f'{root}/js/views/*.js'))
files += ['data/grammar.json', 'data/words.json']
# icons: only those the running app uses (favicon, apple-touch, notification icon). The large manifest-only install
# icons (512 px, maskable) are fetched by the browser when installing; precaching them would cost ~170 KB per visitor.
sw_src = re.sub(r'// <generated>.*?// </generated>', '', open(os.path.join(root, 'sw.js'), encoding='utf-8').read(), flags=re.S)
refs = sw_src + ''.join(open(p, encoding='utf-8').read() for p in [os.path.join(root, 'index.html')] + glob.glob(f'{root}/js/**/*.js', recursive=True))
files += sorted(rel(p) for p in glob.glob(f'{root}/icons/*') if rel(p) in refs)
missing = [f for f in files if not os.path.isfile(os.path.join(root, f))]
assert not missing, f'precache files missing: {missing}'

h = hashlib.sha256()
for f in files:
    h.update(f.encode()); h.update(b'\0')
    data_bytes = open(os.path.join(root, f), 'rb').read() if not f.startswith('data/') else None
    if data_bytes is None:  # data files: hash what we are about to write (works in --check mode too)
        data_bytes = json.dumps(words if f.endswith('words.json') else units, ensure_ascii=False, separators=(',', ':')).encode()
    h.update(data_bytes); h.update(b'\0')
version = 'akici-' + h.hexdigest()[:10]


def chunk(items, n):
    for i in range(0, len(items), n): yield items[i:i + n]


groups = [['./'] + [f for f in files if '/' not in f], [f for f in files if f.startswith('css/')], [f for f in files if f.startswith('fonts/')],
          [f for f in files if f.startswith('js/') and '/views/' not in f], [f for f in files if f.startswith('js/views/')],
          [f for f in files if f.startswith('data/')], [f for f in files if f.startswith('icons/')]]
lines = []
for g in groups:
    for c in chunk(g, 7): lines.append('  ' + ', '.join(f"'{x}'" for x in c) + ',')
block = f"// <generated>\nconst VERSION = '{version}';\nconst PRECACHE = [\n" + '\n'.join(lines) + "\n];\n// </generated>"
sw = open(os.path.join(root, 'sw.js'), encoding='utf-8').read()
assert '// <generated>' in sw and '// </generated>' in sw, 'sw.js is missing the // <generated> markers'
write('sw.js', re.sub(r'// <generated>.*?// </generated>', lambda m: block, sw, flags=re.S))

if check:
    if stale: print('OUT OF DATE:', ', '.join(stale), '-> run python3 tools/build_data.py'); sys.exit(1)
    print(f'up to date ({version})')
else:
    print(f'words: {len(words)}  grammar units: {len(units)}  sw: {version} ({len(files) + 1} precached)')
