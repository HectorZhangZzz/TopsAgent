#!/bin/sh
# This directory belongs to one HTTPS browser session and is supplied by the gateway.
set -eu
dir=${1:?missing private session directory}
control=$dir/ssh
account_file=$dir/account
umask 077
# The lock serializes initial sign-in across simultaneous tabs, not running shells.
exec 9>"$dir/sign-in.lock"
flock -x 9
if test -s "$account_file" && /usr/bin/ssh -F /dev/null -S "$control" -O check 127.0.0.1 >/dev/null 2>&1; then
    account=$(cat "$account_file")
else
    printf 'login [root]: '
    IFS= read -r account || exit 1
    account=${account:-root}
    case "$account" in
        ''|-*|*[!a-zA-Z0-9_.-]*) printf 'Invalid username\r\n'; exit 1 ;;
    esac
    # Only ssh reads the password from the PTY. Do not pass the lock to the master.
    /usr/bin/ssh -F /dev/null -MNf -S "$control" -e none \
      -o ControlPersist=30m -o ConnectTimeout=10 \
      -o UserKnownHostsFile=/usr/local/lib/tops-terminal/known_hosts \
      -o GlobalKnownHostsFile=/dev/null -o StrictHostKeyChecking=yes \
      -o ClearAllForwardings=yes -o ForwardAgent=no -o ForwardX11=no \
      -o IdentityAgent=none -o PubkeyAuthentication=no -o PreferredAuthentications=password \
      -o NumberOfPasswordPrompts=3 -l "$account" 127.0.0.1 9>&-
    printf '%s\n' "$account" > "$account_file"
fi
flock -u 9
exec 9>&-
# Use only the authenticated master. A missing socket cannot start a fallback login.
exec /usr/bin/ssh -F /dev/null -tt -S "$control" -e none -o BatchMode=yes \
  -o ProxyCommand=/bin/false -o ClearAllForwardings=yes -o ForwardAgent=no \
  -o ForwardX11=no -o IdentityAgent=none -l "$account" 127.0.0.1
