#!/bin/sh
# Yaori Launcher (Linux): starts Akane Chat and every Character (and the screens set in config/settings.json autoStart).
# Same as start-all.cmd on Windows. Each component runs its own start.sh in the background; see launcher/data/log.
cd "$(dirname "$0")" || exit 1

if [ -z "${NODE_EXE:-}" ]; then
    NODE_EXE=$(command -v node 2>/dev/null || true)
fi
if [ -z "$NODE_EXE" ]; then
    echo "ERROR: Node.js was not found." >&2
    echo "Install Node.js, or set NODE_EXE to its full path, for example: NODE_EXE=/usr/local/bin/node ./start-all.sh" >&2
    exit 1
fi
export NODE_EXE
# v0.8.13.64: Node.js 26.13 or later (v0.8.15.130); v0.8.15.131: an older one is warned about and asked about, only one older than 22.18 stops.
"$NODE_EXE" node-version.js || exit 1

"$NODE_EXE" --import "./src/console-log.ts" launcher.js "$@"
exit $?
