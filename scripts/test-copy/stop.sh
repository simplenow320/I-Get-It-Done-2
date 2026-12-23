#!/usr/bin/env bash
set -uo pipefail
HERE="$(cd "$(dirname "$0")/../.." && pwd)"
[ -f "$HERE/testcopy.pid" ] && { kill "$(cat "$HERE/testcopy.pid")" 2>/dev/null && echo "App stopped."; rm -f "$HERE/testcopy.pid"; }
[ -f "$HERE/scripts/test-copy/.db.pid" ] && { kill "$(cat "$HERE/scripts/test-copy/.db.pid")" 2>/dev/null && echo "Local database stopped."; rm -f "$HERE/scripts/test-copy/.db.pid"; }
echo "Done."
