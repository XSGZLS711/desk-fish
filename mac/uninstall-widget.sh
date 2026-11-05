#!/usr/bin/env bash
# 卸载登录自启的啾啾挂件：停服务、删 plist、删 ~/Applications/啾啾.app。install-widget.sh 的反向操作，可重复运行。
# 不动 ~/.desk-fish/（钥匙、窗口位置、日志），也不动仓库里的 dist/。
set -euo pipefail

APP_NAME="啾啾"
LABEL_NEW="com.lucian.desk-fish.widget.app"
LABEL_OLD="com.lucian.desk-fish.widget"
AGENTS="$HOME/Library/LaunchAgents"
PLIST_DST="$AGENTS/$LABEL_NEW.plist"
APP_DST="$HOME/Applications/$APP_NAME.app"
DOMAIN="gui/$(id -u)"

[[ "$(uname -s)" == "Darwin" ]] || { echo "这个脚本只能在 macOS 上跑" >&2; exit 1; }

loaded() { launchctl print "$DOMAIN/$1" >/dev/null 2>&1; }

if loaded "$LABEL_NEW"; then
  echo "==> 停掉 $LABEL_NEW"
  launchctl bootout "$DOMAIN/$LABEL_NEW" || true
else
  echo "==> $LABEL_NEW 没在跑"
fi

if [[ -f "$PLIST_DST" ]]; then
  rm -f "$PLIST_DST"
  echo "==> 已删 $PLIST_DST"
else
  echo "==> 没有 $PLIST_DST，跳过"
fi

if [[ -d "$APP_DST" ]]; then
  rm -rf "$APP_DST"
  echo "==> 已删 $APP_DST"
else
  echo "==> 没有 $APP_DST，跳过"
fi

if [[ -f "$AGENTS/$LABEL_OLD.plist.disabled" ]]; then
  echo "提示：旧的仓库模式服务还留着（$AGENTS/$LABEL_OLD.plist.disabled）。想恢复它："
  echo "    mv \"$AGENTS/$LABEL_OLD.plist.disabled\" \"$AGENTS/$LABEL_OLD.plist\" && launchctl bootstrap $DOMAIN \"$AGENTS/$LABEL_OLD.plist\""
fi
echo "完成：啾啾不再登录自启。"
