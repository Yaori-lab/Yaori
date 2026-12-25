#!/bin/sh
# Heaven's Door (Linux). Same as start.cmd on Windows; the launcher (start-all.sh) runs it with /bin/sh.
cd "$(dirname "$0")" || exit 1

YAORI_ROOT=../..
. "$YAORI_ROOT/launcher/node.sh"
need_node || exit 1

if [ ! -f ".env" ]; then cp ".env.example" ".env" || exit 1; fi

# Opens the page in the desktop browser when there is one (not with YAORI_NO_BROWSER, or without a display).
open_browser() {
    [ -n "$1" ] || return 0
    [ -z "${YAORI_NO_BROWSER:-}" ] || return 0
    if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$1" >/dev/null 2>&1 &
    elif [ "$(uname -s)" = Darwin ]; then # T267: macOS opens it with open (no DISPLAY there)
        open "$1" >/dev/null 2>&1 &
    else
        echo "Open $1 in your browser."
    fi
}

open_browser "$("$NODE_EXE" "src/print-heavens-door-url.ts" 2>/dev/null)"
exec "$NODE_EXE" --import "./src/console-log.ts" --env-file=".env" "src/server.ts"
