#!/bin/sh
# Independent Character (Linux). Same as start.cmd on Windows; the launcher (start-all.sh) runs it with /bin/sh.
cd "$(dirname "$0")" || exit 1

YAORI_ROOT=../..
[ -f "$YAORI_ROOT/launcher/node.sh" ] || YAORI_ROOT=.. # the template itself (independent-character-source)
. "$YAORI_ROOT/launcher/node.sh"
need_node || exit 1

# API keys are entered from Akane Chat's menu (API keys); this folder's .env is written when the Character is created.
if [ ! -f ".env" ]; then
    echo "ERROR: .env was not found in this Character folder." >&2
    echo "Create Characters with Gold Experience: \"+ Add\" under Characters in Akane Chat, or \"+ Create\" in Heaven's Door." >&2
    exit 1
fi

if [ ! -f "src/independent-character-entry.ts" ]; then
    echo "ERROR: The Character program entrypoint was not found: src/independent-character-entry.ts" >&2
    echo "Verify that the src directory is present." >&2
    exit 1
fi

exec "$NODE_EXE" --import "./src/console-timestamp.ts" --env-file=".env" "src/independent-character-entry.ts"
