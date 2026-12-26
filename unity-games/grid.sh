#!/bin/bash
# grid.sh <picture> <columns> <width> <take>... : one row per take, from its saved frames
F=/c/Dev/SwipeAndPlay/.claude/worktrees/unity-games-2db37a/node_modules/ffmpeg-static/ffmpeg.exe; cd /c/Dev/SwipeAndPlay-unity/Shots; o=$1; c=$2; w=$3; shift 3; n=0; for t in "$@"; do $F -y -loglevel error -i $t/f%05d.png -vf "scale=$w:-1:flags=lanczos,tile=${c}x1:padding=3" -frames:v 1 r$n.png; a="$a -i r$n.png"; n=$((n+1)); done; [ $n -eq 1 ] && mv r0.png $o.png || $F -y -loglevel error $a -filter_complex vstack=$n $o.png; rm -f r?.png
