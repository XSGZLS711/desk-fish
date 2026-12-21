#!/bin/sh
# 本机受限进程有时看不到 Metal 设备，Blender 会在进入 Python 之前退出。
# 只为这组离线资产脚本做启动检查。桌边预览和普通 Blender 窗口不经过这里。
set -eu
blender=${BLENDER_BIN:-/Applications/Blender.app/Contents/MacOS/Blender}
if [ "$(uname -s)" = Darwin ]; then
  cache="${TMPDIR:-$(getconf DARWIN_USER_TEMP_DIR)}/jiujiu-swift-cache"
  device="$(swift -module-cache-path "$cache" -e 'import Metal
    if let gpu = MTLCreateSystemDefaultDevice() { print(gpu.name) }')" || {
    echo "无法运行 Swift 检查，未启动 Blender。请在有开发工具的本机终端运行。" >&2
    exit 2
  }
  if [ -z "$device" ]; then
    echo "当前进程看不到默认 Metal 设备。已在启动 Blender 前停止，请换到能识别显卡的本机环境。" >&2
    exit 2
  fi
  printf 'Metal · %s\n' "$device"
fi
exec "$blender" --background --factory-startup --disable-autoexec --python-exit-code 2 --threads 4 "$@"
