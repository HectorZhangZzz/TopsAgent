#!/bin/sh
set -eu
case "${1:-}" in
  --check-only) exec python3 /opt/tops-agent/releases/20261124-core/src/switch-board.py check-rollback ;;
  '') exec python3 /opt/tops-agent/releases/20261124-core/src/switch-board.py rollback ;;
  *) echo 'Usage: rollback-board.sh [--check-only]' >&2; exit 2 ;;
esac
