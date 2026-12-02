#!/usr/bin/env python3
"""Install validated client artifacts atomically, retaining exact originals."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile

parser = argparse.ArgumentParser()
parser.add_argument('--node-modules', required=True)
parser.add_argument('--overrides', required=True)
parser.add_argument('--backup', required=True)
parser.add_argument('--check-only', action='store_true')
args = parser.parse_args()
root = Path(args.node_modules).resolve()
source = Path(args.overrides).resolve()
backup = Path(args.backup).resolve()
manifest = json.loads((source / 'manifest.json').read_text())
digest = lambda data: hashlib.sha256(data).hexdigest()
pending = []
for item in manifest['overrides']:
    relative = Path(item['path'])
    if relative.is_absolute() or '..' in relative.parts or relative.parts[0] != '@deepseek-ai':
        raise SystemExit('Unsafe override path')
    target = (root / relative).resolve()
    if root not in target.parents:
        raise SystemExit('Override target escapes node_modules')
    content = (source / relative).read_bytes()
    if digest(content) != item['afterSha256']:
        raise SystemExit('Generated artifact checksum mismatch: ' + str(relative))
    current = digest(target.read_bytes())
    if current == item['afterSha256']:
        continue
    if current != item['beforeSha256']:
        raise SystemExit('Installed upstream changed: ' + str(relative))
    pending.append((relative, target, content))

if args.check_only:
    print(json.dumps({'ready': len(pending), 'alreadyCurrent': len(manifest['overrides']) - len(pending)}))
    raise SystemExit(0)

backup.mkdir(parents=True, exist_ok=True, mode=0o700)
for relative, target, _ in pending:
    original = backup / relative
    original.parent.mkdir(parents=True, exist_ok=True)
    if original.exists() and original.read_bytes() != target.read_bytes():
        raise SystemExit('Existing backup differs: ' + str(relative))
    shutil.copy2(target, original)

applied = []
try:
    for relative, target, content in pending:
        fd, temp = tempfile.mkstemp(prefix='.tops-agent-', dir=target.parent)
        try:
            with os.fdopen(fd, 'wb') as stream:
                stream.write(content)
                stream.flush()
                os.fsync(stream.fileno())
            os.chmod(temp, target.stat().st_mode & 0o777)
            # Rename breaks preview hard links without changing production files.
            os.replace(temp, target)
            applied.append(relative)
        finally:
            if os.path.exists(temp):
                os.unlink(temp)
except BaseException:
    for relative in reversed(applied):
        shutil.copy2(backup / relative, root / relative)
    raise

(backup / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(json.dumps({'applied': len(applied), 'alreadyCurrent': len(manifest['overrides']) - len(applied)}))
