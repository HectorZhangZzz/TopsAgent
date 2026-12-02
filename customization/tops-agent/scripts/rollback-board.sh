#!/usr/bin/env bash
# Run on the EM20-DK. Restore application resources and service, keeping all current user data.
set -Eeuo pipefail
umask 077
RELEASE=/opt/tops-agent/releases/20261110-01
BACKUP=/opt/tops-agent/backups/20261110-01-production
NODE_MODULES=/opt/em20-dsh/app/node_modules
SERVICE=/etc/systemd/system/dsh-web.service

if [ "$EUID" -ne 0 ]; then
  printf 'Run this release-specific rollback as root on the EM20-DK.\n' >&2
  exit 1
fi
if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != --check-only ]; }; then
  printf 'Usage: rollback-board.sh [--check-only]\n' >&2
  exit 2
fi

restore_resources() {
  python3 - "$1" "$RELEASE" "$BACKUP" "$NODE_MODULES" "$SERVICE" <<'PY'
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile

mode, release_name, backup_name, node_modules_name, service_name = sys.argv[1:]
release = Path(release_name).resolve(strict=True)
backup = Path(backup_name).resolve(strict=True)
originals = (backup / 'originals').resolve(strict=True)
root = Path(node_modules_name).resolve(strict=True)
service = Path(service_name)
if service.is_symlink():
    raise SystemExit('The current service file is a symlink; refusing an unreviewed service target')

digest = lambda data: hashlib.sha256(data).hexdigest()
manifest = json.loads((originals / 'manifest.json').read_text())
release_manifest = json.loads((release / 'overrides' / 'manifest.json').read_text())
if manifest != release_manifest:
    raise SystemExit('Backup and release manifests differ; refusing rollback')
if manifest.get('schemaVersion') != 1 or manifest.get('upstreamVersion') != '0.2.2-rc.1':
    raise SystemExit('Unsupported backup manifest version')
entries = manifest.get('overrides')
if not isinstance(entries, list) or len(entries) != 9:
    raise SystemExit('This rollback requires all nine original resource backups')

expected = {
    '@deepseek-ai/dsh-client-ui-layout/lib/client.js',
    '@deepseek-ai/dsh-client-ui-conversation/lib/client.js',
    '@deepseek-ai/dsh-client-ui-sidebar/lib/client.js',
    '@deepseek-ai/dsh-client-ui-settings-models/lib/client.js',
    '@deepseek-ai/dsh-client-ui-agent-preset/lib/client.js',
    '@deepseek-ai/dsh-client-ui-plugin-manager/lib/client.js',
    '@deepseek-ai/dsh-client-ui-trajectory/lib/client.js',
    '@deepseek-ai/dsh-client-ui-theme/lib/client.js',
    '@deepseek-ai/dsh-web-frontend/dist/assets/index-BgUyXZcc.js',
}
if {entry.get('path') for entry in entries} != expected:
    raise SystemExit('Backup manifest resource paths do not match this release')

resources = []
counts = {'original': 0, 'patched': 0}
for entry in entries:
    relative = Path(entry['path'])
    if relative.is_absolute() or '..' in relative.parts:
        raise SystemExit('Unsafe backup path')
    if not all(isinstance(entry.get(key), str) and re.fullmatch(r'[0-9a-f]{64}', entry[key])
               for key in ['beforeSha256', 'afterSha256']):
        raise SystemExit('Invalid backup checksum fields')
    original = (originals / relative).resolve(strict=True)
    target = (root / relative).resolve(strict=True)
    if originals not in original.parents or root not in target.parents:
        raise SystemExit('A resource path escapes its expected directory')
    content = original.read_bytes()
    if digest(content) != entry['beforeSha256']:
        raise SystemExit('Original backup checksum mismatch: ' + str(relative))
    current = target.read_bytes()
    current_hash = digest(current)
    if current_hash not in {entry['beforeSha256'], entry['afterSha256']}:
        raise SystemExit('Current resource is neither original nor this release: ' + str(relative))
    counts['original' if current_hash == entry['beforeSha256'] else 'patched'] += 1
    resources.append({'target': target, 'content': content, 'current': current,
                      'mode': stat.S_IMODE(original.stat().st_mode),
                      'current_mode': stat.S_IMODE(target.stat().st_mode),
                      'uid': target.stat().st_uid, 'gid': target.stat().st_gid})

original_service = (backup / 'dsh-web.service').read_bytes()
expected_service_sha = '839039ae6f9a68ca0bb6d06fc9715a6c9c49b2314e158108fb450b1f0a500f20'
if digest(original_service) != expected_service_sha:
    raise SystemExit('Original service backup checksum mismatch')
old_patch = b'--patch /opt/em20-dsh/web-migration/scripts/web-riscv.patch.yml'
new_patch = ('--patch ' + str(release) + '/tops.patch.yml').encode()
old_description = b'Description=DeepSeek Harness Web on EM20-DK'
new_description = b'Description=Tops Agent Web on EM20-DK'
if original_service.count(old_patch) != 1 or original_service.count(old_description) != 1:
    raise SystemExit('Original service backup anchors differ from this release')
patched_service = original_service.replace(old_patch, new_patch).replace(old_description, new_description)
current_service = service.read_bytes()
if digest(current_service) not in {digest(original_service), digest(patched_service)}:
    raise SystemExit('Current service has unknown changes; refusing rollback')
resources.append({'target': service, 'content': original_service, 'current': current_service,
                  'mode': stat.S_IMODE((backup / 'dsh-web.service').stat().st_mode),
                  'current_mode': stat.S_IMODE(service.stat().st_mode),
                  'uid': service.stat().st_uid, 'gid': service.stat().st_gid})

if mode == 'check':
    print(json.dumps({'verifiedOriginalBackups': len(entries), 'currentResources': counts,
                      'serviceBackupSha256': expected_service_sha}))
    raise SystemExit(0)
if mode != 'restore':
    raise SystemExit('Unknown rollback mode')

def stage(resource, data, permissions):
    descriptor, temporary = tempfile.mkstemp(prefix='.tops-rollback-', dir=resource['target'].parent)
    try:
        with os.fdopen(descriptor, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary, permissions)
        os.chown(temporary, resource['uid'], resource['gid'])
        return temporary
    except BaseException:
        if os.path.exists(temporary):
            os.unlink(temporary)
        raise

staged = []
committed = []
try:
    # Prepare every replacement before changing any installed resource.
    for resource in resources:
        staged.append((resource, stage(resource, resource['content'], resource['mode'])))
    for resource, _ in staged:
        if resource['target'].read_bytes() != resource['current']:
            raise RuntimeError('A resource changed after verification: ' + str(resource['target']))
    for resource, temporary in staged:
        os.replace(temporary, resource['target'])
        committed.append(resource)
    for resource in resources:
        if digest(resource['target'].read_bytes()) != digest(resource['content']):
            raise RuntimeError('Restored resource verification failed: ' + str(resource['target']))
except BaseException:
    failures = []
    for resource in reversed(committed):
        try:
            temporary = stage(resource, resource['current'], resource['current_mode'])
            os.replace(temporary, resource['target'])
        except BaseException:
            failures.append(str(resource['target']))
    if failures:
        print('Could not recover these pre-rollback resources: ' + ', '.join(failures), file=sys.stderr)
    raise
finally:
    for _, temporary in staged:
        if os.path.exists(temporary):
            os.unlink(temporary)
print(json.dumps({'restoredOriginalResources': len(entries), 'serviceRestored': True,
                  'homeAndWorkspaceRestored': False}))
PY
}

# All nine original hashes, current hashes, and the saved service are checked before stopping.
restore_resources check
if [ "${1-}" = --check-only ]; then
  exit 0
fi

rollback_failed() {
  local status=$?
  trap - ERR
  printf 'Rollback did not finish. Inspect dsh-web.service before restarting; current home and sessions were not restored from a snapshot.\n' >&2
  exit "$status"
}
trap rollback_failed ERR
systemctl stop dsh-web.service
# Re-check after stopping, then replace the nine resources and service with atomic renames.
restore_resources restore
systemctl daemon-reload
systemctl start dsh-web.service

READY=0
DEADLINE=$((SECONDS + 40))
while [ "$SECONDS" -lt "$DEADLINE" ]; do
  STATUS=$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 1 --max-time 1 http://192.168.111.105:3080/ || true)
  if [ "$STATUS" = 401 ]; then
    READY=1
    break
  fi
  sleep 1
done
if [ "$READY" != 1 ]; then
  printf 'Original resources were restored, but authenticated Web readiness was not confirmed within 40 seconds.\n' >&2
  exit 1
fi
systemctl is-active --quiet dsh-web.service
trap - ERR
printf 'Rollback complete: restored nine original resources and dsh-web.service; anonymous Web status is 401. Current home, model configuration, workspace, and sessions are retained.\n'
