#!/bin/zsh -f
# 使用本机已有的 Electron 打开独立试演。每次启动使用一个临时目录。
emulate -LR zsh
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
project="${0:A:h}"
widget="$project/apps/widget"
electron="$widget/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
entry="$widget/scripts/preview-room.mjs"

fail() {
  print -ru2 -- "啾啾的小屋没有打开。$1"
  if [[ -t 0 ]]; then
    read -r '?按回车键结束。'
  fi
  exit 1
}

typeset -a room_flags
for arg in "$@"; do
  case "$arg" in
    --smoke|--shot=wide|--shot=side|--shot=close|--at=0) room_flags+=("$arg") ;;
    *) fail '请直接双击这个文件启动。' ;;
  esac
done

[[ -x "$electron" ]] || fail "找不到本地 Electron。请检查 $widget/node_modules。"
for resource in "$entry" "$widget/room/index.html" "$widget/room3d/scene/room.glb" "$project/docs/blender/tripo/standing/jiujiu-h35.glb"; do
  [[ -r "$resource" && -f "$resource" ]] || fail "找不到所需文件 $resource。"
done
cd "$widget" || fail '无法进入小屋所在的项目文件夹。'
work=$(/usr/bin/mktemp -d '/private/tmp/jiujiu-room-local.XXXXXXXX') || fail '无法创建临时文件夹，请检查磁盘空间。'
# 记录本次私有目录的设备号、目录编号、所有者和权限。退出时只认这一个。
[[ $work =~ '^/private/tmp/jiujiu-room-local[.][a-zA-Z0-9]{8}$' && -d "$work" && ! -L "$work" && -O "$work" ]] ||
  fail '无法确认临时文件夹的来源。'
work_id=$(/usr/bin/stat -f '%d:%i:%u:%Lp' "$work") || fail '无法读取临时文件夹信息。'
[[ $work_id == *":${EUID}:700" ]] || fail '临时文件夹权限不符合预期。'
readonly work work_id

clear_jiujiu_preview_cache() {
  # 先进入本次目录并再次核验身份。清理限定在该目录内，不跟随链接，不跨文件系统。
  [[ -d "$work" && ! -L "$work" && -O "$work" ]] || return 1
  (
    builtin cd -P -- "$work" || exit 1
    [[ "$PWD" == "$work" && "$(/usr/bin/stat -f '%d:%i:%u:%Lp' .)" == "$work_id" ]] || exit 1
    /usr/bin/find -P -x . -depth -mindepth 1 -delete
  ) || return 1
  [[ ! -L "$work" && "$(/usr/bin/stat -f '%d:%i:%u:%Lp' "$work")" == "$work_id" ]] || return 1
  /bin/rmdir "$work"
}

if ! /bin/mkdir -p "$work/home" "$work/tmp" "$work/dsh" "$work/desk"; then
  clear_jiujiu_preview_cache || print -ru2 -- '临时文件夹未能完全清理。'
  fail '无法准备临时文件夹。'
fi

print -r -- '正在启动啾啾的立体小屋，使用本机离线预览。'
print -r -- '按 1、2、3 切换全景、侧面、近景。上方可选自主生活或自由走动，底栏可试演画鲸鱼。'
print -r -- '请保留此终端窗口。关掉小屋即可结束试演。'

/usr/bin/env -i PATH="$PATH" LANG=en_US.UTF-8 HOME="$work/home" CFFIXED_USER_HOME="$work/home" \
  TMPDIR="$work/tmp" DSH_HOME="$work/dsh" DESK_FISH_HOME="$work/desk" DESK_FISH_DSH_URL='offline://mock/' \
  "$electron" "$entry" "${room_flags[@]}" --disable-background-networking --disable-component-update \
  --disable-gpu-shader-disk-cache --disable-http-cache --no-first-run '--host-resolver-rules=MAP * ~NOTFOUND'
code=$?

if clear_jiujiu_preview_cache; then
  if [[ " ${room_flags[*]} " == *' --smoke '* ]]; then
    print -r -- "已清理本次试演目录 $work"
  fi
else
  print -ru2 -- '本次试演已结束，临时文件夹未能完全清理。'
fi
(( code == 0 )) || fail "试演已退出，错误码 $code。请查看上方提示。"
