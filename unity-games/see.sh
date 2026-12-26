#!/bin/bash
# see.sh <picture> <cols> <rows> <width>: the take of that name as one sheet
cd /c/Dev/SwipeAndPlay-unity/Shots; /c/Dev/SwipeAndPlay/.claude/worktrees/unity-games-2db37a/node_modules/ffmpeg-static/ffmpeg.exe -y -loglevel error -i $1/f%05d.png -vf "scale=$4:-1:flags=lanczos,tile=$2x$3:padding=3" -frames:v 1 $1.png
