#!/bin/sh
# Yaori Launcher (Linux): starts Akane Chat and every Character (and the screens set in config/settings.json autoStart).
# Same as start-all.cmd on Windows. Each component runs its own start.sh in the background; see launcher/data/log.
cd "$(dirname "$0")" || exit 1
YAORI_ROOT=..
. ./node.sh

# T255: with no Node.js Yaori can run on (none, or one older than 22.18), or with the one inside the folder older than
# node-runtime.txt, node-install.sh offers to put that version inside the folder (servers/local/node); it is used from then on.
if ! find_node || ! "$NODE_EXE" node-version.js --runnable; then
    sh ./node-install.sh || exit 1
    NODE_EXE=
    need_node || exit 1
elif ! [ -x "$(pinned_node)" ]; then
    case "$NODE_EXE" in
        "$(node_inside_dir)"/*) sh ./node-install.sh && NODE_EXE= && find_node ;; # refused: the one inside goes on
    esac
fi

# v0.8.13.64: Node.js 26.13 or later (v0.8.15.130); v0.8.15.131: an older one is warned about and asked about, only one older than 22.18 stops.
"$NODE_EXE" node-version.js || exit 1

"$NODE_EXE" --import "./src/console-log.ts" launcher.js "$@"
exit $?
