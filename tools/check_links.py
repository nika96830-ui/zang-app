#!/usr/bin/env python3
"""Check local Markdown links in the current Git working tree, not URLs."""
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urlsplit

root = Path(__file__).resolve().parents[1]
paths = subprocess.check_output(
    ['git', 'ls-files', '-c', '-o', '--exclude-standard', '-z'], cwd=root
).decode().split('\0')
broken = []
count = 0
for path in sorted(set(paths)):
    f = root / path
    if f.suffix.lower() != '.md' or not f.is_file():
        continue
    source = re.sub(r'(?ms)^\s*(?:```|~~~).*?^\s*(?:```|~~~)[^\n]*', '', f.read_text())
    for raw in re.findall(r'(?<!\!)\[[^\]\n]+\]\(([^)\n]+)\)', source):
        target = raw.strip().split(' "')[0].strip('<>')
        if not target or target.startswith('#'):
            continue
        uri = urlsplit(target)
        if uri.scheme or uri.netloc:
            continue
        count += 1
        dest = (f.parent / unquote(uri.path)).resolve()
        if not dest.exists() or not dest.is_relative_to(root):
            broken.append(f'{path}: {target}')
for item in broken:
    print('BROKEN', item)
print(f'Checked {count} local Markdown links; {len(broken)} broken.')
raise SystemExit(bool(broken))
