#!/bin/bash
# go.sh <order>...: like do.sh, but waits until exactly these orders are finished (up to LIMIT seconds) and shows only their lines
cd /c/Dev/SwipeAndPlay-unity; id=END$RANDOM$RANDOM; while [ -f daemon/cmd.txt ]; do sleep .5; done
printf '%s\n' "$@" "say $id" > daemon/tmp.txt; from=$(($(wc -l < daemon/out.txt) + 1)); mv daemon/tmp.txt daemon/cmd.txt
for i in $(seq 1 $((${LIMIT:-280} * 2))); do grep -q "$id\|DONE failed" <(tail -n +$from daemon/out.txt) && break; sleep .5; done; tail -n +$from daemon/out.txt | grep -v "$id" | cut -c1-${W:-300} | head -${LINES_MAX:-60}
