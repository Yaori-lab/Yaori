#!/bin/sh
# Checks whether the installed Yaori folder can be updated from this release, changing nothing (Linux; same as plan.cmd):
#   ./plan.sh /path/to/Yaori
if [ "$#" -eq 0 ] || [ -z "$1" ]; then
    echo "Usage: plan.sh /path/to/Yaori" >&2
    exit 2
fi
if [ "$#" -gt 1 ]; then
    echo "ERROR: Only the deployment folder path is accepted." >&2
    exit 2
fi
here=$(cd "$(dirname "$0")" && pwd) || exit 1
YAORI_ROOT=$here/..
. "$YAORI_ROOT/launcher/node.sh"
# A fresh release has no Node.js inside it: the one inside the folder being updated comes before the release's own lookup.
[ -n "${NODE_EXE:-}" ] || NODE_EXE=$(YAORI_ROOT=$1; portable_node 2>/dev/null) || NODE_EXE=
need_node || exit 1
"$NODE_EXE" "$here/deploy.js" --dry-run "$1"
exit $?
