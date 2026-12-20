#!/bin/sh
# Akane Chat (Linux). Same as start.cmd on Windows; the launcher (start-all.sh) runs it with /bin/sh.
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

# Tokens of the Characters registered in Akane Chat (written by Akane Chat as set "NAME=value" lines; also read by
# start.cmd on Windows). Only well-formed lines are taken, and nothing is printed.
SECRETS_FILE="config/independent-character-secrets.cmd"
if [ -f "$SECRETS_FILE" ]; then
    CR=$(printf '\r')
    while IFS= read -r line || [ -n "$line" ]; do
        line=${line%"$CR"}
        case $line in
            'set "'*=*'"') ;;
            *) continue ;;
        esac
        pair=${line#set \"}
        pair=${pair%\"}
        name=${pair%%=*}
        case $name in
            ""|[0-9]*|*[!A-Za-z0-9_]*) continue ;;
        esac
        export "$name=${pair#*=}"
    done < "$SECRETS_FILE"
    unset line pair name CR
fi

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

open_browser "$("$NODE_EXE" "src/print-chat-url.ts" 2>/dev/null)"
exec "$NODE_EXE" --import "./src/console-timestamp.ts" "src/server.ts"
