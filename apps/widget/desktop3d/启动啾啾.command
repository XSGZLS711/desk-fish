#!/bin/zsh
# 在访达中双击启动。已打开时让现有窗口回应一次。
set -eu
here="${0:A:h}"
exec /usr/bin/open -gn -a "$here/../node_modules/electron/dist/Electron.app" --args "$here/main.mjs"
