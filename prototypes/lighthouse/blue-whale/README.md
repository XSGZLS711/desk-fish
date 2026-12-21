# 蓝鲸试作

这份增量尝试用一只经过减面的蓝鲸替换手工鲸。当前只保留建模脚本与运行时代码的 [差异](changes.patch)。私有 Tripo 原件及其精简网格和渲染成果保留在原工作副本。软墩贴合、按压回弹、整屋导出与独立复核仍待完成。

在有权使用原件的隔离副本中，将对应 GLB 放在 `blue-whale/original.glb`。脚本会校验原件，减出的 `blue-whale/knit-source.npz` 为本地中间数据。下面的命令均从隔离的灯塔原型根目录执行。先让 `DESK_SOURCE` 指向仓库根目录，确保 Blender 与角色输入可用。

```sh
export STUDIO_TMP="$(mktemp -d)"
patch -p1 < blue-whale/changes.patch
sh blue-whale/model.sh decimate
node studio/make.mjs --zones plush --porthole
node build.mjs --out="$STUDIO_TMP/蓝鲸预览.html"
```

此流程会替换隔离副本的 `studio/models/plush.glb` 和对应校验元数据，并生成供后续验收的本地预览。保留原手工鲸分区，或删除隔离副本，即可恢复手工鲸。试作原件、派生几何、纹理和打包后的蓝鲸预览都应留在获准使用的私有环境。
