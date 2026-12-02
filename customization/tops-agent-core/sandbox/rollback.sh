#!/bin/sh
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
python3 "$source_dir/configure-default.py" --restore
rm -f /etc/systemd/system/dsh-web.service.d/50-sandbox.conf
systemctl daemon-reload
systemctl restart dsh-web.service
