#!/bin/sh
# Install the board-native backend consumed by the existing DSH sandbox provider.
set -eu
test "$(uname -m)" = riscv64
test "$(id -u)" = 0
DEBIAN_FRONTEND=noninteractive apt-get install --no-install-recommends -y bubblewrap=0.9.0-1build1
# Apply the same profile that DSH functionally probes before selecting this backend.
bwrap --ro-bind / / --dev /dev --unshare-pid --proc /proc --die-with-parent -- true
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
python3 "$source_dir/configure-default.py"
install -d -m 0755 /etc/systemd/system/dsh-web.service.d
install -m 0644 "$source_dir/50-sandbox.conf" /etc/systemd/system/dsh-web.service.d/50-sandbox.conf
systemctl daemon-reload
printf '%s\n' 'Bubblewrap and startup preflight are ready. Restart the validated TOPS Agent service to refresh backend selection.'
