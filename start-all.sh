#!/bin/sh
# Starts Yaori (Linux). Same as start-all.cmd on Windows.
exec sh "$(dirname "$0")/launcher/start-all.sh" "$@"
