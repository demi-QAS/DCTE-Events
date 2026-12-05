#!/bin/sh
# Railway mounts the volume owned by root. Take ownership of the data folder, then run the app
# as the unprivileged "node" user. If dropping privileges isn't possible, say so and run anyway.
set -e
DATA="${GUIDE_DATA_DIR:-/data}"
mkdir -p "$DATA"
if [ "$(id -u)" = "0" ]; then
  chown -R node:node "$DATA"
  if command -v setpriv >/dev/null 2>&1; then
    exec setpriv --reuid=node --regid=node --init-groups "$@"
  fi
  echo "setpriv not found: running as root." >&2
fi
exec "$@"
