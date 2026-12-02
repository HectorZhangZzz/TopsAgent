"""Build in a private copy of the tested board runtime. Inputs to hard links stay immutable."""
from pathlib import Path
import json, os, shutil, subprocess, sys, tempfile
root = Path(__file__).resolve().parent
release = root.parent
modules = release/'app/node_modules'
baseline = Path('/opt/em20-dsh/app/node_modules')
previous = Path('/opt/tops-agent/releases/20261110-01')
assert release == Path('/opt/tops-agent/releases/20261124-core')
assert Path('/opt/tops-agent/current').resolve() != release, 'Build in an inactive release'
assert not (release/'omitted.json').exists(), 'Start from an unpruned copy of the board baseline'
assert (modules/'@deepseek-ai/dsh/package.json').is_file()
def write(path,data,mode=0o644):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as handle:
        handle.write(data)
    os.chmod(handle.name,mode)
    os.replace(handle.name,path)

with tempfile.TemporaryDirectory(dir=release) as temp:
    subprocess.run([sys.executable,root/'mode/build.py','--modules',baseline,'--output',temp], check=True,stdout=subprocess.DEVNULL)
    subprocess.run([sys.executable,root/'backend/build.py',baseline,temp],check=True)
    sidebar = Path('@deepseek-ai/dsh-client-ui-sidebar-terminal/lib/client.js')
    subprocess.run([sys.executable, root/'terminal/build-client.py', baseline/sidebar, Path(temp)/sidebar], check=True)
    for replacement in Path(temp).rglob('*'):
        if replacement.is_file(): write(modules/replacement.relative_to(temp),replacement.read_bytes())
# Reset copy-only transformations on a repeat of this build.
for name in ['dsh-client-ui-model-selection','dsh-client-ui-chat','dsh-client-locale',
             'dsh-client-ui-sidebar-browser','dsh-client-ui-sidebar-documentpreview','dsh-client-ui-shortcuts','dsh-client-ui-settings-general','dsh-llm-deepseek','dsh-web-app']:
    relative=Path('@deepseek-ai')/name/('lib/index.js' if name in ('dsh-llm-deepseek','dsh-web-app') else 'lib/client.js')
    write(modules/relative,(baseline/relative).read_bytes())
subprocess.run([sys.executable,root/'brand.py',modules], check=True)
# Copy the approved test access package, and verify the *running* Connection bundle.
for name in ('tops-agent','test-access'):
    shutil.copytree(previous/name,release/name,dirs_exist_ok=True)
path=release/'test-access/lib/index.js'
original=path.read_text()
assert original.count('/opt/em20-dsh/app/node_modules/')==1
write(path,original.replace('/opt/em20-dsh/app/node_modules/',str(modules)+'/').encode())
for relative in ('package.json','official-releases.json','lib','settings'):
    src=root/'plugins'/relative
    dst=release/'plugins'/relative
    if src.is_dir(): shutil.copytree(src,dst,dirs_exist_ok=True)
    else: write(dst,src.read_bytes())
cli=Path('@deepseek-ai/dsh/lib/bin.js')
write(modules/cli,(baseline/cli).read_bytes())
subprocess.run([sys.executable,root/'plugins/disable-cli.py', modules/cli],check=True)
restore=release/'test-access/restore-auth-board.sh'
restore_script=restore.read_text()
assert restore_script.count(str(previous))==3
write(restore,restore_script.replace(str(previous),str(release)).encode(),0o755)
write(release/'tops-agent/scripts/rollback-board.sh',(root/'rollback.sh').read_bytes(),0o755)
for mode in ['test-access','authenticated']:
    filename='tops-'+mode+'.patch.yml'
    initial=(previous/filename).read_text().replace(str(previous)+'/',str(release)+'/')
    parts = [initial,(root/'mode/profile.patch.yml').read_text(),(root/'profile/peripherals.patch.yml').read_text(),
             (root/'product.patch.yml').read_text(),(root/'backend/profile.patch.yml').read_text(),(root/'plugins/overlay.yml.in').read_text().replace('RELEASE/',str(release)+'/')]
    write(release/filename,('\n'.join(parts)+'\n').encode())
write(release/'bin/tops-agent',(root/'launcher.py').read_bytes(),0o755)
shutil.copytree(root/'qa',release/'qa',dirs_exist_ok=True)
shutil.copytree(root/'sandbox',release/'sandbox',dirs_exist_ok=True)
