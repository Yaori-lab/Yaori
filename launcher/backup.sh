#!/bin/sh
# Yaori Launcher (Linux), v0.8.19.112: the backup Akane Chat starts (Settings, Backup): stops the Characters and Akane
# Chat, copies the Yaori folder, starts them again (backup.js). Same as backup.cmd on Windows.
cd "$(dirname "$0")" || exit 1

YAORI_ROOT=..
. "$YAORI_ROOT/launcher/node.sh"
need_node || exit 1

"$NODE_EXE" --import "./src/console-log.ts" backup.js "$@"
exit $?
