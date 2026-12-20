#!/bin/sh
# Yaori Launcher (Linux), v0.8.19.112: the backup Akane Chat starts (Settings, Backup): stops the Characters and Akane
# Chat, copies the Yaori folder, starts them again (backup.js). Same as backup.cmd on Windows.
cd "$(dirname "$0")" || exit 1

if [ -z "${NODE_EXE:-}" ]; then
    NODE_EXE=$(command -v node 2>/dev/null || true)
fi
if [ -z "$NODE_EXE" ]; then
    echo "ERROR: Node.js was not found." >&2
    echo "Install Node.js, or set NODE_EXE to its full path, for example: NODE_EXE=/usr/local/bin/node ./backup.sh" >&2
    exit 1
fi
export NODE_EXE

"$NODE_EXE" --import "./src/console-log.ts" backup.js "$@"
exit $?
