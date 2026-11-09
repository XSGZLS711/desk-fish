#!/bin/sh
# 把一张 PNG 放上 macOS 剪贴板（之后在 ChatGPT 输入框 ⌘V 就能当附件贴进去）。用法：clip-png.sh <png>
set -e
f=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
osascript -e "set the clipboard to (read (POSIX file \"$f\") as «class PNGf»)"
echo "已放上剪贴板：$f"
