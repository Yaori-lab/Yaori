#!/bin/sh
# Yaori Launcher (Linux): asks every running Yaori program to finish its work and stop (graceful shutdown).
# Same as stop-all.cmd on Windows. Nothing is killed; it waits until each one has stopped.
cd "$(dirname "$0")" || exit 1

if [ -z "${NODE_EXE:-}" ]; then
    NODE_EXE=$(command -v node 2>/dev/null || true)
fi
if [ -z "$NODE_EXE" ]; then
    echo "ERROR: Node.js was not found." >&2
    echo "Install Node.js, or set NODE_EXE to its full path, for example: NODE_EXE=/usr/local/bin/node ./stop-all.sh" >&2
    exit 1
fi
export NODE_EXE

"$NODE_EXE" --import "./src/console-log.ts" launcher.js --shutdown "$@"
exit $?
