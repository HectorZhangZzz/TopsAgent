#!/usr/bin/env bash
# Restore the existing Tops UI service with its original browser authentication.
set -Eeuo pipefail
umask 077
TOPS_BIND_ADDR=$(python3 - <<'PY'
from pathlib import Path
import shlex
lines=Path('/etc/systemd/system/dsh-web.service').read_text().splitlines()
command=next(line.split('=',1)[1] for line in lines if line.startswith('ExecStart='))
args=shlex.split(command);host=args[args.index('--host')+1]
assert host in ['192.168.11.1','192.168.111.105'],'Unexpected listener'
print(host)
PY
)
python3 - <<'PY'
from pathlib import Path
import subprocess
service=Path('/etc/systemd/system/dsh-web.service')
root=Path('/opt/tops-agent/releases/20261124-core')
assert (root/'tops-authenticated.patch.yml').is_file(),'Authenticated overlay is missing'
current=service.read_bytes()
test=b'--patch /opt/tops-agent/releases/20261124-core/tops-test-access.patch.yml'
authenticated=b'--patch /opt/tops-agent/releases/20261124-core/tops-authenticated.patch.yml'
assert current.count(test)+current.count(authenticated)==1,'Current service patch argument changed'
# Preserve the active listener, workspace and every unrelated service setting.
service.write_bytes(current.replace(test,authenticated))
subprocess.run(['systemctl','daemon-reload'],check=True)
subprocess.run(['systemctl','restart','dsh-web'],check=True)
print('Restored the authenticated Tops service configuration. Current user data is retained.')
PY
READY=0
for attempt in $(seq 1 90); do
  STATUS=$(curl -s --connect-timeout 1 --max-time 1 -o /dev/null -w '%{http_code}' "http://${TOPS_BIND_ADDR}:3080/" || true)
  if [ "$STATUS" = 401 ]; then READY=1; break; fi
  sleep 1
done
test "$READY" = 1
systemctl is-active --quiet dsh-web
printf 'Authentication restored; anonymous root is 401.\n'
