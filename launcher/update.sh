#!/bin/sh
# Yaori Launcher (Linux), v0.8.19.225: the update Akane Chat starts (the update icon of the menu, and [Yaori update] of the
# first-run Settings page): update.js. What to update comes in YAORI_UPDATE_DOWNLOAD / YAORI_UPDATE_TARGET (and
# YAORI_UPDATE_BACK). Same as update.cmd on Windows.
cd "$(dirname "$0")" || exit 1

if [ -z "${NODE_EXE:-}" ]; then
    NODE_EXE=$(command -v node 2>/dev/null || true)
fi
if [ -z "$NODE_EXE" ]; then
    echo "ERROR: Node.js was not found." >&2
    exit 1
fi
export NODE_EXE

"$NODE_EXE" --import "./src/console-log.ts" update.js "$@"
exit $?
