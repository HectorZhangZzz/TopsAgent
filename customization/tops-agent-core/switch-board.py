"""Select a verified release. A failed health check restores the previous service and launcher."""
import fcntl, hashlib, json, os, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from datetime import datetime

root=Path('/opt/tops-agent')
new=root/'releases/20261124-core'
old=root/'releases/20261110-01'
backup=root/'backups/20261124-core'
service=Path('/etc/systemd/system/dsh-web.service')
legacy=Path('/opt/em20-dsh/bin/dsh')
alias=Path('/usr/local/bin/tops-agent')
current=root/'current'
base='http://192.168.11.1:3080'
def run(*cmd,**kwargs):
    return subprocess.run(cmd,check=True,**kwargs)
def install(path,data,mode):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(data)
    os.chmod(f.name,mode)
    os.replace(f.name,path)
def link(target,path):
    temporary=path.with_name('.'+path.name+'.next')
    assert not os.path.lexists(temporary)
    os.symlink(target,temporary)
    os.replace(temporary,path)
def digest(data): return hashlib.sha256(data).hexdigest()
def hash_file(path): return digest(path.read_bytes())
def ready(require_core):
    deadline=time.monotonic()+160
    while time.monotonic()<deadline:
        try:
            with urlopen(base+'/',timeout=3) as res: html=res.read()
            if b'<title>Tops Agent</title>' in html and (b'@tops/board-plugins' in html)==require_core: return
        except OSError: pass
        time.sleep(1)
    raise RuntimeError('Service did not pass the Tops Agent startup check')
def rollback():
    assert hash_file(backup/'dsh-web.service')==expected_service and hash_file(backup/'dsh')==expected_legacy
    run('systemctl','stop','dsh-web')
    install(service,(backup/'dsh-web.service').read_bytes(),0o644)
    install(legacy,(backup/'dsh').read_bytes(),0o755)
    link('releases/'+old.name,current)
    if alias.is_symlink() and os.readlink(alias)==str(current/'bin/tops-agent'):
        alias.unlink()
    run('systemctl','daemon-reload')
    run('systemctl','start','dsh-web')
    ready(False)

expected_service='a7ca07bcc16ff86b604288cffe307efd9855ec33a2dd8dd40df7108e160f7a8a'
expected_legacy='8872c6016cd0083d4d2fe0e0ac5ab1bb769f3e0222346e1bbb36b82802897864'
lock=(backup/'release.lock').open('a')
fcntl.flock(lock,fcntl.LOCK_EX | fcntl.LOCK_NB)
if sys.argv[1:] in (['rollback'],['check-rollback']):
    assert hash_file(backup/'dsh-web.service')==expected_service and hash_file(backup/'dsh')==expected_legacy
    assert current.resolve()==new and str(new/'bin/tops-agent') in service.read_text()
    if sys.argv[1]=='rollback': rollback()
    else: print('Previous service and launcher hashes verified')
    sys.exit()

assert sys.argv[1:]==['deploy'] and current.resolve()==old and not os.path.lexists(alias)
assert hash_file(service)==expected_service and hash_file(legacy)==expected_legacy
assert all(json.loads((new/'qa/roundtrip.json').read_text())['checks'].values())
for target,data,mode in [(backup/'dsh-web.service',service.read_bytes(),0o644),(backup/'dsh',legacy.read_bytes(),0o755)]:
    if target.exists(): assert target.read_bytes()==data
    else: install(target,data,mode)
unit=service.read_text()
before=str(old/'tops-test-access.patch.yml'); after=str(new/'tops-test-access.patch.yml')
assert unit.count(before)==1 and unit.count('ExecStart=/opt/em20-dsh/bin/dsh ')==1
unit=unit.replace(before,after).replace('ExecStart=/opt/em20-dsh/bin/dsh ','ExecStart='+str(new/'bin/tops-agent')+' ')
pre_pid=int(run('systemctl','show','dsh-web','-p','MainPID','--value',capture_output=True).stdout)
started=time.monotonic()
try:
    run('systemctl','stop','dsh-web')
    run(sys.executable,new/'qa/preservation.py','before',backup/'data-hashes.json')
    install(service,unit.encode(),0o644)
    install(legacy,(new/'src/legacy-entry.sh').read_bytes(),0o755)
    link('releases/'+new.name,current)
    link(str(current/'bin/tops-agent'),alias)
    run('systemctl','daemon-reload')
    run('systemctl','start','dsh-web')
    ready(True)
    with (new/'production.json').open('w') as out:
        run(sys.executable,new/'qa/production.py',base,stdout=out)
    with (new/'preservation.json').open('w') as out:
        run(sys.executable,new/'qa/preservation.py','after',backup/'data-hashes.json',stdout=out)
except BaseException:
    rollback()
    raise
post_pid=int(run('systemctl','show','dsh-web','-p','MainPID','--value',capture_output=True).stdout)
info={'previousPid':pre_pid,'pid':post_pid,'release':new.name,'verifiedAt':datetime.now().astimezone().isoformat(),
      'switchAndVerifySeconds':round(time.monotonic()-started,1),'omittedPackages':len(json.loads((new/'omitted.json').read_text()))}
(new/'deployment.json').write_text(json.dumps(info,indent=2)+'\n')
print(json.dumps(info))
