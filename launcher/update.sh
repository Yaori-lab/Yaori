#!/bin/sh
# Yaori Launcher (Linux), v0.8.19.225: the update Akane Chat starts (the update icon of the menu, and [Yaori update] of the
# first-run Settings page): update.js. What to update comes in YAORI_UPDATE_DOWNLOAD / YAORI_UPDATE_TARGET / YAORI_UPDATE_NODE (and
# YAORI_UPDATE_BACK). Same as update.cmd on Windows.
cd "$(dirname "$0")" || exit 1

YAORI_ROOT=..
. "$YAORI_ROOT/launcher/node.sh"
need_node || exit 1

"$NODE_EXE" --import "./src/console-log.ts" update.js "$@"
exit $?
