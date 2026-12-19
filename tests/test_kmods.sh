#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-only
# x28-kmods' unfinished-load count across shutdowns (#674); no modules, misc or device involved.
set -e
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
init="$(dirname "$0")/../package/x28-kmods/files/x28-kmods.init"
. "$init"
grep -q '^STOP=' "$init" || { echo "no STOP: shutdown never calls stop()"; exit 1; }
MARK=$dir/loading LOADED=$dir/loaded
echo 2 > "$MARK"; stop
[ "$(cat "$MARK")" = 2 ] || { echo "a shutdown before every insmod returned must keep the count"; exit 1; }
: > "$LOADED"; stop
[ ! -e "$MARK" ] || { echo "a clean shutdown after the load must clear the count"; exit 1; }
stop  # nothing to clear
grep -B1 'echo $((fails + 1)) > "$MARK"' "$init" | grep -q 'rm -f "$LOADED"' || { echo "a new attempt must drop an earlier LOADED"; exit 1; }
echo "PASS: x28-kmods keeps the count for unfinished loads and clears it on a clean shutdown"
