#!/usr/bin/env bash
# Run on the EM20-DK. Original home/workspace and the RISC-V runtime stay in place.
set -Eeuo pipefail
umask 077
RELEASE=/opt/tops-agent/releases/20261110-01
BACKUP=/opt/tops-agent/backups/20261110-01-production
SERVICE=/etc/systemd/system/dsh-web.service
mkdir -p "$BACKUP"
python3 "$RELEASE/apply-overrides.py" --node-modules /opt/em20-dsh/app/node_modules \
  --overrides "$RELEASE/overrides" --backup "$BACKUP/originals" --check-only
test -f "$BACKUP/dsh-web.service" || cp "$SERVICE" "$BACKUP/dsh-web.service"
PID_BEFORE=$(systemctl show dsh-web --property=MainPID --value)

restore_service() {
  local status=$?
  trap - ERR
  systemctl stop dsh-web || true
  python3 - "$BACKUP" <<'PY'
from pathlib import Path
import json, shutil
import sys
backup=Path(sys.argv[1])/'originals'
manifest=backup/'manifest.json'
if manifest.exists():
 for item in json.loads(manifest.read_text())['overrides']:
  original=backup/item['path']
  if original.exists():shutil.copy2(original,Path('/opt/em20-dsh/app/node_modules')/item['path'])
PY
  cp "$BACKUP/dsh-web.service" "$SERVICE"
  systemctl daemon-reload
  systemctl start dsh-web || true
  printf 'Deployment failed; restored the original application and service.\n' >&2
  exit "$status"
}
trap restore_service ERR
systemctl stop dsh-web
test -f "$BACKUP/home-before.tgz" || tar -czf "$BACKUP/home-before.tgz" -C /opt/em20-dsh home
python3 "$RELEASE/apply-overrides.py" --node-modules /opt/em20-dsh/app/node_modules \
  --overrides "$RELEASE/overrides" --backup "$BACKUP/originals"
python3 - "$SERVICE" "$RELEASE" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1]); release=sys.argv[2]
s=p.read_text()
old='--patch /opt/em20-dsh/web-migration/scripts/web-riscv.patch.yml'
new='--patch '+release+'/tops.patch.yml'
if s.count(old)==1:s=s.replace(old,new)
elif s.count(new)!=1:raise SystemExit('The service patch argument changed')
s=s.replace('Description=DeepSeek Harness Web on EM20-DK','Description=Tops Agent Web on EM20-DK')
p.write_text(s)
PY
systemctl daemon-reload
systemctl start dsh-web
READY=0
for attempt in $(seq 1 40); do
  STATUS=$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 1 http://192.168.111.105:3080/ || true)
  if [ "$STATUS" = 401 ]; then READY=1; break; fi
  sleep 1
done
test "$READY" = 1
systemctl is-active --quiet dsh-web
ln -sfn releases/20261110-01 /opt/tops-agent/current
PID_AFTER=$(systemctl show dsh-web --property=MainPID --value)
python3 - "$BACKUP" "$PID_BEFORE" "$PID_AFTER" <<'PY'
from datetime import datetime
from pathlib import Path
import json,sys
r={'release':'20261110-01','productVersion':'0.1.0','upstreamVersion':'0.2.2-rc.1',
 'completedAt':datetime.now().astimezone().isoformat(),'pidBefore':int(sys.argv[2]),'pidAfter':int(sys.argv[3]),
 'service':'dsh-web.service','home':'/opt/em20-dsh/home','workspace':'/opt/em20-dsh/workspace',
 'anonymousRootStatus':401,'backup':sys.argv[1]}
Path(sys.argv[1],'deployment.json').write_text(json.dumps(r,indent=2)+'\n')
print(json.dumps(r))
PY
trap - ERR
