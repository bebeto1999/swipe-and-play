#!/bin/bash
# sends lines to the daemon and waits for DONE, an error, or the time limit ($LIMIT seconds)
D=/c/Dev/SwipeAndPlay-unity/daemon; n=$(wc -l < $D/out.txt); { printf '%s\n' "$@"; echo done; } > $D/cmd.tmp; mv $D/cmd.tmp $D/cmd.txt
end=$((SECONDS+${LIMIT:-100})); until tail -n +$((n+1)) $D/out.txt | grep -q '^DONE\|^BYE'; do sleep .3; [ $SECONDS -gt $end ] && { echo "(still running)"; break; }; done; tail -n +$((n+1)) $D/out.txt | cut -c1-300 | grep -vE "^UnityEngine.StackTrace|^$" | awk '!s[$0]++' | head -${LINES_MAX:-40}
