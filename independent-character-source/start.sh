#!/bin/sh
# Independent Character (Linux). Same as start.cmd on Windows; the launcher (start-all.sh) runs it with /bin/sh.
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
