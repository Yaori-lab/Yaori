#!/bin/sh
# Yaori Launcher (Linux): starts Akane Chat and every Character (and the screens set in config/settings.json autoStart).
# Same as start-all.cmd on Windows. Each component runs its own start.sh in the background; see launcher/data/log.
cd "$(dirname "$0")" || exit 1
YAORI_ROOT=..
. ./node.sh

# T255: whether there is a Node.js Yaori can run on (none, or one older than 22.18: node-install.sh puts one inside).
if find_node && "$NODE_EXE" node-version.js --runnable; then yaori_node_needed=; else yaori_node_needed=node; fi

# T305: before anything is started, this device's and this user's consent to Yaori's LICENSE (license.sh); with no Node.js to
# run on, the license of the Node.js to be downloaded is in the same question, and node-install.sh does not ask again
# (only when it was asked now: exit 3).
sh ./license.sh $yaori_node_needed
case $? in
    0) ;;
    3) [ -n "$yaori_node_needed" ] && YAORI_NODE_AGREED=1 && export YAORI_NODE_AGREED ;;
    *) exit 1 ;;
esac
YAORI_LICENSE_CHECKED=1; export YAORI_LICENSE_CHECKED # launcher.js does not check it again (one check a start)

# T255: with no such Node.js, or with the one inside the folder older than node-runtime.txt, node-install.sh offers to put that
# version inside the folder (servers/local/node); it is used from then on.
# T266: so does a Node.js of this PC older than node-version.js recommends; refused, Yaori goes on with it (warned, not asked again).
if [ -n "$yaori_node_needed" ]; then
    sh ./node-install.sh || exit 1
    NODE_EXE=
    need_node || exit 1
elif [ "$NODE_EXE" != "$(pinned_node)" ]; then
    case "$NODE_EXE" in
        "$(node_inside_dir)"/*) older=inside ;;
        *) "$NODE_EXE" node-version.js --usable && older= || older=pc ;;
    esac
    # the newer one is inside already, and NODE_EXE names an older one: said, not downloaded again
    if [ "$older" = pc ] && [ -x "$(pinned_node)" ]; then
        echo "NODE_EXE ($NODE_EXE) is older than Yaori recommends. Node.js $(node_runtime_version) is inside this Yaori folder: unset NODE_EXE to run on it."
        older= && YAORI_NODE_KEPT=1 && export YAORI_NODE_KEPT
    fi
    if [ -n "$older" ]; then
        if sh ./node-install.sh "$older" "$("$NODE_EXE" --version)"; then NODE_EXE= && find_node; else YAORI_NODE_KEPT=1 && export YAORI_NODE_KEPT; fi
    fi
fi

# v0.8.13.64: Node.js 26.13 or later (v0.8.15.130); v0.8.15.131: an older one is warned about and asked about, only one older than 22.18 stops.
"$NODE_EXE" node-version.js || exit 1

# T266: once Yaori started on the Node.js of node-runtime.txt inside the folder, node-settled.js removes the other versions there
# when its chat answers on it (A58-01, A582-01: not before, so a Node.js Yaori does not run on loses none; not on --dry-run).
"$NODE_EXE" --import "./src/console-log.ts" launcher.js "$@"
yaori_exit=$?
case " $* " in
    *" --dry-run "*) ;;
    *) [ "$yaori_exit" = 0 ] && [ "$NODE_EXE" = "$(pinned_node)" ] && "$NODE_EXE" node-settled.js ;;
esac
exit $yaori_exit
