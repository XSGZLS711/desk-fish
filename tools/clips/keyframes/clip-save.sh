#!/bin/sh
# 把剪贴板里的图片存成 PNG（ChatGPT 里「复制图片」后用）。用法：clip-save.sh <out.png>
set -e
out=$1
osascript -e "set png to (the clipboard as «class PNGf»)" -e "set f to open for access (POSIX file \"$PWD/$out\") with write permission" -e "set eof f to 0" -e "write png to f" -e "close access f"
python3 -c "from PIL import Image; im=Image.open('$out'); print('存好了：', '$out', im.size, im.mode)"
