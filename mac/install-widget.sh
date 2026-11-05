#!/usr/bin/env bash
# 把啾啾挂件打包成 .app、装进 ~/Applications、设为登录自启（launchd）。
#
#   bash mac/install-widget.sh            # 打包 + 安装
#   bash mac/install-widget.sh --no-dist  # 跳过打包，装 apps/widget/dist/ 里已有的 .app
#
# 可重复运行：每次都停掉在跑的挂件、整个替换 .app 和 plist、再重新拉起。
# 旧的仓库模式服务（com.lucian.desk-fish.widget，直接跑 node_modules 里的 Electron）会被停掉，
# 它的 plist 改名成 .plist.disabled 留在 ~/Library/LaunchAgents/，想回去就改回来再 bootstrap。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WIDGET="$ROOT/apps/widget"
APP_NAME="啾啾"
LABEL_NEW="com.lucian.desk-fish.widget.app"
LABEL_OLD="com.lucian.desk-fish.widget"
AGENTS="$HOME/Library/LaunchAgents"
PLIST_SRC="$ROOT/mac/launchd/$LABEL_NEW.plist"
PLIST_DST="$AGENTS/$LABEL_NEW.plist"
APP_DST="$HOME/Applications/$APP_NAME.app"
LOG_DIR="$HOME/.desk-fish/logs"
DOMAIN="gui/$(id -u)"
DO_DIST=1

for arg in "$@"; do
  case "$arg" in
    --no-dist) DO_DIST=0 ;;
    -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "不认识的参数：$arg（只支持 --no-dist）" >&2; exit 2 ;;
  esac
done

[[ "$(uname -s)" == "Darwin" ]] || { echo "这个脚本只能在 macOS 上跑" >&2; exit 1; }
command -v node >/dev/null || { echo "找不到 node，请先装 Node 22+" >&2; exit 1; }

case "$(uname -m)" in
  arm64) ARCH=arm64 ;;
  x86_64) ARCH=x64 ;;
  *) echo "不认识的架构：$(uname -m)" >&2; exit 1 ;;
esac
APP_SRC="$WIDGET/dist/$APP_NAME-darwin-$ARCH/$APP_NAME.app"

loaded() { launchctl print "$DOMAIN/$1" >/dev/null 2>&1; }

# 1. 打包
if (( DO_DIST )); then
  if [[ ! -d "$WIDGET/node_modules/@electron/packager" || ! -d "$WIDGET/node_modules/electron" ]]; then
    echo "==> 先装依赖（Electron 和 @electron/packager）"
    (cd "$WIDGET" && npm install --no-audit --no-fund)
  fi
  echo "==> 打包 $APP_NAME.app（$ARCH）"
  (cd "$WIDGET" && npm run dist -- "--arch=$ARCH")
fi
[[ -d "$APP_SRC" ]] || { echo "没找到打好的包：$APP_SRC（先跑 npm run dist）" >&2; exit 1; }

# 2. 停掉在跑的挂件（launchd 的两个服务，以及手动点开的）
if loaded "$LABEL_OLD"; then
  echo "==> 停掉旧的仓库模式服务 $LABEL_OLD"
  launchctl bootout "$DOMAIN/$LABEL_OLD" || true
fi
if [[ -f "$AGENTS/$LABEL_OLD.plist" ]]; then
  mv -f "$AGENTS/$LABEL_OLD.plist" "$AGENTS/$LABEL_OLD.plist.disabled"
  echo "    旧 plist 已改名为 $LABEL_OLD.plist.disabled（不再开机启动）"
fi
if loaded "$LABEL_NEW"; then
  echo "==> 停掉正在跑的 $LABEL_NEW"
  launchctl bootout "$DOMAIN/$LABEL_NEW" || true
fi
if pgrep -x "$APP_NAME" >/dev/null 2>&1; then
  echo "==> 请手动打开的那只啾啾退出"
  pkill -x "$APP_NAME" || true
  sleep 1
fi

# 3. 装 .app
echo "==> 安装到 $APP_DST"
mkdir -p "$HOME/Applications"
rm -rf "$APP_DST"
ditto "$APP_SRC" "$APP_DST"
xattr -dr com.apple.quarantine "$APP_DST" 2>/dev/null || true

# 4. 装 plist（仓库里写的是 /Users/lucian，按当前用户的 HOME 替换）
echo "==> 安装 $PLIST_DST"
mkdir -p "$AGENTS" "$LOG_DIR"
sed "s|/Users/lucian|$HOME|g" "$PLIST_SRC" > "$PLIST_DST"
plutil -lint -s "$PLIST_DST"

# 5. 拉起
echo "==> 登录自启：launchctl bootstrap $DOMAIN"
launchctl bootstrap "$DOMAIN" "$PLIST_DST"
sleep 2
if loaded "$LABEL_NEW"; then
  echo "完成：啾啾已在菜单栏（托盘小鲸鱼），以后登录自动启动。"
else
  echo "plist 已装但服务没起来，看看日志：$LOG_DIR/widget.log" >&2
  exit 1
fi
echo "    看状态：launchctl list | grep desk-fish"
echo "    看日志：tail -f $LOG_DIR/widget.log"
echo "    卸载：  bash mac/uninstall-widget.sh"
