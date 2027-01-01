#!/bin/sh
# Yaori Launcher (Linux): starts Akane Chat and every Character (and the screens set in config/settings.json autoStart).
# Same as start-all.cmd on Windows. Each component runs its own start.sh in the background; see launcher/data/log.
cd "$(dirname "$0")" || exit 1
YAORI_ROOT=..
. ./node.sh

# T323: Yaori goes on with the Node.js it has, and with `keep` (the user chose that) start-all does not ask again.
go_on() {
    [ "${1:-}" = keep ] && "$NODE_EXE" node-runtime.js --keep
    yaori_node= YAORI_NODE_KEPT=1; export YAORI_NODE_KEPT
}

# T255: whether there is a Node.js Yaori can run on (none, or one older than 22.18: node-install.sh puts one inside).
# T323: one that is, but older than node-runtime.txt's: that version is put inside too, unless the user chose [Do not update
# Node.js] (here or in the update window); Yaori goes on with the one there then, and when it cannot be put inside
# (node-runtime.js --offer, its exit codes). yaori_node: node (needed), newer (offered) or empty.
yaori_node=
if find_node && "$NODE_EXE" node-version.js --runnable; then
    if [ "$NODE_EXE" != "$(pinned_node)" ]; then
        "$NODE_EXE" node-runtime.js --offer
        case $? in
            0) ;;
            10) yaori_node=newer ;;
            11) # the newer one is inside already, and NODE_EXE names an older one: said, not downloaded again
                echo "NODE_EXE ($NODE_EXE) is older than the Node.js this Yaori was tested on. Node.js $(node_runtime_version) is inside this Yaori folder: unset NODE_EXE to run on it."
                go_on ;;
            12) go_on ;;
            *) exit 1 ;;
        esac
    fi
else yaori_node=node; fi

# T305: before anything is started, this device's and this user's consent to Yaori's LICENSE (license.sh); with a Node.js to be
# downloaded, its license is in the same question, and node-install.sh does not ask again (only when it was asked now: exit 3;
# T323: 4, Yaori's agreed to and the newer Node.js not taken).
sh ./license.sh $yaori_node
case $? in
    0) ;;
    3) [ -n "$yaori_node" ] && YAORI_NODE_AGREED=1 && export YAORI_NODE_AGREED ;;
    4) go_on keep ;;
    *) exit 1 ;;
esac
YAORI_LICENSE_CHECKED=1; export YAORI_LICENSE_CHECKED # launcher.js does not check it again (one check a start)

# T255: node-install.sh puts the version of node-runtime.txt inside the folder (servers/local/node); it is used from then on.
# T323: a newer one that is not taken (3) is not offered again; one that could not be put inside (no network) is at the next start.
case "$yaori_node" in
    node)
        sh ./node-install.sh || exit 1
        NODE_EXE=
        need_node || exit 1 ;;
    newer)
        sh ./node-install.sh newer "$("$NODE_EXE" --version)"
        case $? in
            0) NODE_EXE= && find_node ;;
            3) go_on keep ;;
            *) go_on ;;
        esac ;;
esac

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
