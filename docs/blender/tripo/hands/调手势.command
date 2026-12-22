#!/bin/zsh
# 在访达中双击，浏览器会打开调手势的页面。
set -eu
exec node "${0:A:h}/tuner/serve.mjs"
