#!/bin/sh
# Heaven's Door (Linux). Same as start.cmd on Windows; the launcher (start-all.sh) runs it with /bin/sh.
cd "$(dirname "$0")" || exit 1

if [ -z "${NODE_EXE:-}" ]; then
    NODE_EXE=$(command -v node 2>/dev/null || true)
fi
if [ -z "$NODE_EXE" ]; then
    echo "ERROR: Node.js was not found." >&2
    echo "Install Node.js, or set NODE_EXE to its full path before calling start.sh, for example:" >&2
    echo "    NODE_EXE=/usr/local/bin/node ./start.sh" >&2
    exit 1
fi

if [ ! -f ".env" ]; then cp ".env.example" ".env" || exit 1; fi

# Opens the page in the desktop browser when there is one (not with YAORI_NO_BROWSER, or without a display).
open_browser() {
    [ -n "$1" ] || return 0
    [ -z "${YAORI_NO_BROWSER:-}" ] || return 0
    if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$1" >/dev/null 2>&1 &
    else
        echo "Open $1 in your browser."
    fi
}

open_browser "$("$NODE_EXE" "src/print-heavens-door-url.ts" 2>/dev/null)"
exec "$NODE_EXE" --import "./src/console-log.ts" --env-file=".env" "src/server.ts"
