#!/bin/sh
# Yaori Launcher (Linux): asks every running Yaori program to finish its work and stop (graceful shutdown).
# Same as stop-all.cmd on Windows. Nothing is killed; it waits until each one has stopped.
cd "$(dirname "$0")" || exit 1

YAORI_ROOT=..
. "$YAORI_ROOT/launcher/node.sh"
need_node || exit 1

"$NODE_EXE" --import "./src/console-log.ts" launcher.js --shutdown "$@"
exit $?
