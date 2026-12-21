#!/bin/sh
# 灯塔样屋自己的离线检查。使用已验证的项目输入，不安装包，不打开窗口。
set -eu
export PYTHONDONTWRITEBYTECODE=1
find . -name "*.mjs" -type f -print0 | xargs -0 -n 1 node --check
python3 -B - <<'PY'
from pathlib import Path
for p in Path('.').rglob('*.py'):compile(p.read_text(),str(p),'exec')
PY
for s in evidence/*.sh;do sh -n "$s";done
node --test --test-concurrency=1 activity.test.mjs navigation.test.mjs lantern-state.test.mjs activity/travel.test.mjs art/verify/assembly.test.mjs evidence/camera.test.mjs evidence/desk-camera.test.mjs evidence/whale-camera.test.mjs evidence/gait/*.test.mjs evidence/soft.test.mjs evidence/motion/run.test.mjs
check_dir="${STUDIO_CHECK_TMP:-$(mktemp -d "${TMPDIR:-/tmp}/lighthouse-check.XXXXXXXX")}"
mkdir -p "$check_dir"
node evidence/contact.mjs > "$check_dir/window-seat.txt"
node evidence/pouf.mjs > "$check_dir/pouf.txt"
node evidence/eyes-check.mjs > "$check_dir/eyes.json"
printf '几何报告 %s\n' "$check_dir"
