#!/bin/bash
# starts the daemon detached from this call and waits until it is ready or fails
cd /c/Dev/SwipeAndPlay-unity; for i in $(seq 1 ${LIMIT:-110}); do grep -q READY daemon/out.txt 2>/dev/null && { cat daemon/out.txt; exit 0; }; [ $i -gt 6 ] && grep -qE "error CS|Aborting batchmode" daemon/editor.log 2>/dev/null && { sleep 1; break; }; sleep 1; done; grep -E "error CS|Aborting" daemon/editor.log | sort -u | cut -c1-260 | head -40
