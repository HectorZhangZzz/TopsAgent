"""Omit retired packages from the new runtime. The source installation stays available for rollback."""
import json, re, sys
from pathlib import Path

root=Path(__file__).resolve().parent
release=root.parent
assert release==Path('/opt/tops-agent/releases/20261124-core')
assert Path('/opt/tops-agent/current').resolve()!=release, 'Prune only an inactive release'
modules=release/'app/node_modules'
previous=Path('/opt/em20-dsh/app/node_modules')
pruned=Path('/opt/tops-agent/backups/20261124-core/omitted')
paths=set((root/'profile/quarantine-packages.txt').read_text().splitlines())
for name in ('plugin-packages.txt','profile/quarantine-web-extras.txt','backend/removed.txt'):
    if (root/name).is_file():
        paths.update((root/name).read_text().splitlines())
paths={p.strip() for p in paths if p.strip() and not p.startswith('#')}
for package in sorted(paths):
    assert re.fullmatch(r'@deepseek-ai/dsh-[a-z0-9-]+',package),package
    source=modules/package
    target=pruned/package
    assert (previous/package/'package.json').is_file(),package
    if target.is_dir() and not source.exists(): continue
    assert source.is_dir() and not source.is_symlink() and not target.exists(),package
    target.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    source.rename(target)
(release/'omitted.json').write_text(json.dumps(sorted(paths),indent=2)+'\n')
print('Omitted packages in Web runtime:',len(paths))
