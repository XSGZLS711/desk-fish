# 啾啾的灯塔画室

这就是桌面挂件里的房间，点开啾啾就能进来，也能单独构建成一页网页。她可以在窗边读书、作画、上床睡觉，或走到软墩旁摸[蓝鲸布偶](blue-whale/README.md)。在挂件里她还会跟着真实的翻译、留言、看视频和作息走，去木架上拿平板和手机，见[小屋说明](../../docs/jiujiu-room3d.md)。单页没有这两样，木架也不摆出来。本页讲单页怎么构建、源码怎么分、怎么验证和建模。

## 离线游玩

从仓库根目录用 Node.js 22 或更新版本生成单页，再用支持 WebGL 的新版浏览器打开。构建用公开仓的 Three.js 和私有仓的模型、贴图及动作数据。请先在新检出副本按[素材说明](../../docs/ASSETS.md)还原。只有公开代码时可运行说明中的逻辑测试，无法生成完整单页。

```sh
node tools/assets.mjs verify
node prototypes/lighthouse/build.mjs
```

打开输出的 `prototypes/lighthouse/灯塔画室.html`。生成页约 82.4 MiB，内嵌 154 个本地模块和全部模型，仅供获准的本地使用，不要提交或外传。使用 `--out=/path/to/preview.html` 可输出到其他目录。

- `2` 窗边读书，`3` 摸布偶，`4` 画画，`5` 上床睡觉。再按一次结束对应活动，也可以直接点选别处。
- 点地板走动，点啾啾打招呼。拖动绕看，滚轮缩放。`I` 切换室内与岛外，`1` 俯看，`0` 复位，空格暂停。
- 控件可切换夕照、月夜与雨天。玩法面板列出了走姿、陈设和点灯互动。

## 源码和本地验证

`main.mjs` 是入口，单页和挂件都从它的 `start(assets, host)` 打开，挂件多传的 `host` 在文件开头有说明。`activity/`、`motion/`、`art/` 和 `portrait/` 分别负责活动、动作、美术和角色局部造型。手臂摆动的节奏取自 Quaternius 的 Universal Animation Library（CC0），见 `motion/gait.mjs`。看明信片、拉灯绳和按灯照微软 [Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) 的真人动作演（MIT），见 `motion/life/takes.mjs`。模块里的 `three` 和 `@desk/` 由构建脚本内嵌，在挂件里由房间页的 import map 指到挂件自带的文件，在命令行测试里由 `motion/alias.mjs` 解析。

还原后的 `studio/models/` 保留页面所用的八组导出模型与 SHA-256 摘要，另有菜地用的十三件 `garden-*`（见[灯塔岛的菜地](../../docs/garden.md)），角色使用还原后的 `docs/blender/tripo/standing/jiujiu-h35.glb`。需要使用其他检出目录时可设置 `DESK_SOURCE`，可用 `DESK_ACTOR` 指定同哈希的角色 GLB（三维模型包）。

从仓库根目录核对外部输入，再运行原型自己的离线测试。测试需要支持 `node:module` 中 `registerHooks` 的 Node.js，已用 Node.js 25 验证。相机测试的历史对照只携带相机和布局的代码。Three.js 几何测试使用本地模型，纹理解码及画布由测试替身提供。几何报告写到临时目录。仓库根目录的 `npm test` 也会跑这里所有的 `*.test.mjs`。

```sh
shasum -a 256 -c prototypes/lighthouse/desk-inputs.sha256
(cd prototypes/lighthouse && sh evidence/check.sh)
```

手势随时会调，所以 `apps/widget/hands/` 里的 `shapes.mjs` 和 `grips.mjs` 不在这份清单里。改手形看[啾啾的手](../../docs/blender/tripo/hands/README.md)。

`b534e58` 及以前的源码重建出来与布偶动作版逐字节一致，SHA-256 为 `29d3848c01ff5987b87469b479c9ed62e42b2a37077281a36e19c4b703236828`。之后换了蓝鲸、重做了走路和小跑的姿势，并接进挂件，生成页不再相同。

## 留着的旧版本

现在用的是**蓝鲸版**，用户在 2026-12-22 选定，软墩上是蓝色针织鲸鱼，源码就是主分支。Mac 上另留着几份旧版本的文件夹，按版本名和网页 SHA-256 的开头辨认。**用户要求留着，不要再删。**

| 版本 | 用途和怎么找回 |
| --- | --- |
| 转身版 | 早先走路手臂的参照。从源码重建过，自己的 Blender 工程已丢失。 |
| 生动版 · `709f0322` | 旧版回退基准。网页和 Blender 整屋母本仅保留在 Mac 本地。 |
| 布偶动作版 · `29d3848c` | 接入挂件以前的可玩基准，软墩上是手工鲸。要重建就检出 `b534e58`。页面标题仍写着「生动版」。 |

## Blender 建模

`studio/make.mjs` 调用 Blender 5.2 的离线后台脚本。下例重建一个分区，把输出留在临时目录。

```sh
studio_output="$(mktemp -d)"
node prototypes/lighthouse/studio/make.mjs --zones plush --out "$studio_output"
```

`BLENDER_BIN` 可指定 Blender 路径。macOS 后台入口需要能识别 Metal 设备。完整离线网页使用已导出的模型，常规构建无需运行 Blender。早期 Blender 整屋母本和完整采样缓存保留在原工作副本。当前源码保留分区建模与原生动作录制程序，整屋历史动画需要当时的采样、对照和复验材料。

软墩上的[蓝鲸布偶](blue-whale/README.md)从私有原件减面而来，重建 `plush` 分区前先看它的说明。

角色原型「溟月」出自 @上善无形，女仆鲸鱼娘设计出自 @ZipZipPipe。角色衍生美术沿用 CC BY-NC-SA 4.0。生成页包含 Three.js、three-vrm 和 Rocketbox 的 MIT 许可。 [角色来源](https://github.com/PC2005-cloud/dsh-pet#许可) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
