#!/bin/bash
# w.sh <order>...: like do.sh with whole lines
D=/c/Dev/SwipeAndPlay-unity/daemon; n=$(wc -l < $D/out.txt); { printf '%s\n' "$@"; echo done; } > $D/cmd.tmp; mv $D/cmd.tmp $D/cmd.txt
end=$((SECONDS+${LIMIT:-280})); until tail -n +$((n+1)) $D/out.txt | grep -q '^DONE\|^BYE'; do sleep .3; [ $SECONDS -gt $end ] && { echo "(still running)"; break; }; done; tail -n +$((n+1)) $D/out.txt | grep -vE "^UnityEngine.StackTrace|^$" | cut -c1-${W:-2600}
