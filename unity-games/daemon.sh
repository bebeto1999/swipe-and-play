#!/bin/bash
# start the editor daemon; send commands with: ./do.sh "refresh" "shot game=..." 
cd /c/Dev/SwipeAndPlay-unity; mkdir -p daemon; rm -f daemon/*; : > daemon/out.txt
exec "/c/Program Files/Unity/Hub/Editor/6000.7.1f1/Editor/Unity.exe" -batchmode -projectPath 'C:\Dev\SwipeAndPlay-unity' -logFile 'C:\Dev\SwipeAndPlay-unity\daemon\editor.log' -executeMethod Sap.Daemon.Start "$@"
