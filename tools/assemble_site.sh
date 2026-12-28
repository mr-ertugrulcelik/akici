#!/bin/sh
# Copy the files the site serves into _site/ (run tools/build_data.py first). Used by every host's build.
set -e
cd "$(dirname "$0")/.."
rm -rf _site && mkdir _site
cp -R index.html favicon.ico manifest.webmanifest sw.js og-image.jpg robots.txt sitemap.xml css js icons fonts _site/
for f in 404.html _headers; do [ -f "$f" ] && cp "$f" _site/; done  # 404.html only exists in hash mode
mkdir _site/data && cp data/words.json data/grammar.json _site/data/
touch _site/.nojekyll
echo "assembled _site ($(find _site -type f | wc -l | tr -d ' ') files)"
