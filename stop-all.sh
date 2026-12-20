#!/bin/sh
# Stops Yaori safely (Linux). Same as stop-all.cmd on Windows.
exec sh "$(dirname "$0")/launcher/stop-all.sh" "$@"
