#!/bin/sh
set -eu
qa=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
for child in web model; do
 test -f "$qa/$child.pid" || continue
 pid=$(cat "$qa/$child.pid")
 test -r "/proc/$pid/cmdline" || continue
 args=$(tr '\000' ' ' < "/proc/$pid/cmdline")
 case "$args" in
   *"$qa/model.patch.yml"*"--port 3187 "*|*"$qa/model.py ") kill -TERM "$pid";;
   *) echo "Unexpected process for $child" >&2; exit 1;;
 esac
done
