# 蓝鲸布偶

软墩上的蓝色针织鲸鱼。2026-12-22 起它是灯塔画室的现行版本，替换了原来的手工鲸。外形来自一次私有的 Tripo 生成，本地减面后在 Blender 里重新染色、分片、补上睁闭两套眼睛和绣线。

| 位置 | 内容 |
| --- | --- |
| [decimate.py](decimate.py)、[model.sh](model.sh)、[export.py](export.py) | 校验原件并减面，用减面网格导出 `plush` 分区 |
| [motion/studio/breaching.py](../motion/studio/breaching.py)、[plush.py](../motion/studio/plush.py) | 鲸鱼的染织和分片，软墩和两者的摆放 |
| [motion/studio/fleece.mjs](../motion/studio/fleece.mjs)、[index.mjs](../motion/studio/index.mjs) | 页面里的绒面，被手按下去和松手回弹 |
| `studio/models/plush.glb`、`plush.json` | 导出的运行模型和元数据，在私有素材仓。GLB 为 6,505,124 字节，SHA-256 以 `90dfaf4d` 开头 |

接入挂件时直接用了已经导出的模型，手掌接触、软墩受压和回弹的几何检查（`evidence/contact.mjs`、`evidence/pouf.mjs`）通过，摸鲸鱼的动作也在房间窗口里看过。没有重跑下面的重建流程。

## 重建

在有权使用原件的隔离副本中，将对应 GLB 放在 `blue-whale/original.glb`。脚本会校验原件，减出的 `blue-whale/knit-source.npz` 为本地中间数据，两者都已被 Git 忽略。下面的命令均从隔离的灯塔原型根目录执行。先让 `DESK_SOURCE` 指向仓库根目录，确保 Blender 与角色输入可用。

```sh
export STUDIO_TMP="$(mktemp -d)"
sh blue-whale/model.sh decimate
node studio/make.mjs --zones plush --porthole
node build.mjs --out="$STUDIO_TMP/蓝鲸预览.html"
```

此流程会替换隔离副本的 `studio/models/plush.glb` 和对应元数据。重建出来的哈希可能和清单不同，要换成新的就一起更新私有仓和 [assets.manifest.json](../../../assets.manifest.json)。想要手工鲸，检出 `b534e58` 和当时的私有素材。原件、派生几何、纹理和打包后的预览都应留在获准使用的私有环境。
