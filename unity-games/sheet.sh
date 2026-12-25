#!/bin/bash
# one picture from a run's frames: sheet.sh <out> [columns]
F=/c/Dev/SwipeAndPlay/.claude/worktrees/unity-games-2db37a/node_modules/ffmpeg-static/ffmpeg.exe; cd /c/Dev/SwipeAndPlay-unity/Shots/$1 && n=$(ls f*.png | wc -l); c=${2:-4}; [ $n -lt $c ] && c=$n; r=$(( (n+c-1)/c )); "$F" -y -loglevel error -i f%05d.png -vf "scale=${3:-400}:-1:flags=lanczos,tile=${c}x${r}:padding=4" -frames:v 1 ../$1.png && echo "$n frames"
