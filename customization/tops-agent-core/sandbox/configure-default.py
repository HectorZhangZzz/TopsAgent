"""Migrate the board's existing permission default with an atomic, backed-up edit."""
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

path = Path('/opt/em20-dsh/home/profiles/web/cordis.patch.yml')
text = path.read_text()
backup = path.with_name(path.name + '.before-sandbox-20261202')
target_default = 'workspace-write'
if sys.argv[1:] == ['--restore']:
    original = backup.read_text()
    original_blocks = re.split(r'(?m)(?=^- id: )', original)
    original_block = next(b for b in original_blocks if b.startswith('- id: permission\n'))
    target_default = re.search(r'(?m)^    defaultPreset: (danger-full-access|workspace-write)$', original_block)[1]
elif sys.argv[1:]:
    raise SystemExit('Expected --restore or no arguments')
blocks = re.split(r'(?m)(?=^- id: )', text)
matches = [i for i, block in enumerate(blocks) if block.startswith('- id: permission\n')]
if len(matches) != 1:
    raise RuntimeError('Expected one permission service in the board profile')
index = matches[0]
block, count = re.subn(r'(?m)^    defaultPreset: (?:danger-full-access|workspace-write)$',
                      '    defaultPreset: ' + target_default, blocks[index])
if count != 1:
    raise RuntimeError('Unexpected permission configuration; inspect before migrating')
blocks[index] = block
updated = ''.join(blocks)
if updated != text:
    if not backup.exists():
        shutil.copy2(path, backup)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        handle.write(updated.encode())
    os.chmod(handle.name, path.stat().st_mode & 0o777)
    os.replace(handle.name, path)
