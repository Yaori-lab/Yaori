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
if [ -z "${NODE_EXE:-}" ]; then
    NODE_EXE=$(command -v node 2>/dev/null || true)
fi
if [ -z "$NODE_EXE" ]; then
    echo "ERROR: Node.js was not found. Install Node.js, or set NODE_EXE to its full path." >&2
    exit 1
fi
export NODE_EXE
"$NODE_EXE" "$here/deploy.js" --dry-run "$1"
exit $?
