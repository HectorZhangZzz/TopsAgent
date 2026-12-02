#!/bin/sh
# Keep named, non-Web development profiles working with their original dependencies.
case "${1:-}" in
  plugin) echo '请在 Tops Agent 的插件页上传 TopsFuture 官方插件（.topsagent）。' >&2; exit 1 ;;
  --profile)
    if [ "${2:-}" != web ]; then exec /opt/tops-agent/backups/20261124-core/dsh "$@"; fi ;;
  --profile=web|web) ;;
  --profile=*|headless|acp|sdk) exec /opt/tops-agent/backups/20261124-core/dsh "$@" ;;
esac
exec /opt/tops-agent/releases/20261124-core/bin/tops-agent "$@"
