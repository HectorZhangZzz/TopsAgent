"""Capture only hashes of the existing configuration and log prefixes; never report user messages."""
from pathlib import Path
from hashlib import sha256
import json, sys
home=Path('/opt/em20-dsh/home')
snap=Path(sys.argv[2])
if sys.argv[1]=='before':
    manifest={}
    for p in sorted(home.rglob('*')):
        if not p.is_file(): continue
        path=p.relative_to(home).as_posix()
        if not (path.startswith(('profiles/','sessions/')) or path in ('.credentials.yaml','cordis.patch.yml')): continue
        if path.startswith('sessions/') and not path.endswith(('.jsonl.zstd','.jsonl.zst','.jsonl')): continue
        raw=p.read_bytes()
        manifest[path]={'size':len(raw),'sha256':sha256(raw).hexdigest()}
    assert any(p.startswith('sessions/') for p in manifest), 'missing canonical logs'
    snap.write_text(json.dumps(manifest,indent=2))
else:
    counts={'config_unchanged':0,'historical_log_prefix_preserved':0}
    for path,item in json.loads(snap.read_text()).items():
        raw=(home/path).read_bytes()
        log=path.startswith('sessions/')
        actual=raw[:item['size']] if log else raw
        assert sha256(actual).hexdigest()==item['sha256'],path
        counts['historical_log_prefix_preserved' if log else 'config_unchanged']+=1
    print(json.dumps(counts))
