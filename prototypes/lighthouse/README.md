# 啾啾的灯塔画室

这是桌面挂件的独立房间原型。当前版本用手工建模的蓝色鲸鱼布偶，可在窗边读书、作画、上床睡觉，或走到软墩旁摸鲸。房间在浏览器里独立运行，示例活动在关闭页面后结束。

## 离线游玩

从仓库根目录用 Node.js 22 或更新版本生成单页，再用支持 WebGL 的新版浏览器打开。构建用公开仓的 Three.js 和私有仓的模型、贴图及动作数据。请先在新检出副本按[素材说明](../../docs/ASSETS.md)还原。只有公开代码时可运行说明中的逻辑测试，无法生成完整单页。

```sh
node tools/assets.mjs verify
node prototypes/lighthouse/build.mjs
```

打开输出的 `prototypes/lighthouse/灯塔画室.html`。生成页约 77.4 MiB，内嵌 88 个本地模块和全部模型，仅供获准的本地使用，不要提交或外传。使用 `--out=/path/to/preview.html` 可输出到其他目录。

- `2` 窗边读书，`3` 摸布偶，`4` 画画，`5` 上床睡觉。再按一次结束对应活动，也可以直接点选别处。
- 点地板走动，点啾啾打招呼。拖动绕看，滚轮缩放。`I` 切换室内与岛外，`1` 俯看，`0` 复位，空格暂停。
- 控件可切换夕照、月夜与雨天。玩法面板列出了走姿、陈设和点灯互动。

## 源码和本地验证

`main.mjs` 是浏览器入口。`activity/`、`motion/`、`art/` 和 `portrait/` 分别负责活动、动作、美术和角色局部造型。还原后的 `studio/models/` 保留页面所用的九组导出模型与 SHA-256 摘要，角色使用还原后的 `docs/blender/tripo/standing/jiujiu-h35.glb`。需要使用其他检出目录时可设置 `DESK_SOURCE`，可用 `DESK_ACTOR` 和 `STUDIO_EYES` 指定同哈希的角色和眼部 GLB（三维模型包）。

从仓库根目录核对外部输入，再运行原型自己的离线测试。测试需要支持 `node:module` 中 `registerHooks` 的 Node.js，已用 Node.js 25 验证。相机测试的历史对照只携带相机和布局的代码。Three.js 几何测试使用本地模型，纹理解码及画布由测试替身提供。几何报告写到临时目录。

```sh
shasum -a 256 -c prototypes/lighthouse/desk-inputs.sha256
(cd prototypes/lighthouse && sh evidence/check.sh)
```

从相同输入重建的单页与布偶动作版逐字节一致，SHA-256 为 `29d3848c01ff5987b87469b479c9ed62e42b2a37077281a36e19c4b703236828`。桌面集成、设备同步和长时间运行未在本原型中验证。

## Blender 建模

`studio/make.mjs` 调用 Blender 5.2 的离线后台脚本。下例重建一个分区，把输出留在临时目录。

```sh
studio_output="$(mktemp -d)"
node prototypes/lighthouse/studio/make.mjs --zones plush --out "$studio_output"
```

`BLENDER_BIN` 可指定 Blender 路径。macOS 后台入口需要能识别 Metal 设备。完整离线网页使用已导出的模型，常规构建无需运行 Blender。早期 Blender 整屋母本和完整采样缓存保留在原工作副本。当前源码保留分区建模与原生动作录制程序，整屋历史动画需要当时的采样、对照和复验材料。

[蓝鲸试作](blue-whale/README.md)保存未完成的程序增量。仓库默认构建使用这里的手工布偶。

角色原型「溟月」出自 @上善无形，女仆鲸鱼娘设计出自 @ZipZipPipe。角色衍生美术沿用 CC BY-NC-SA 4.0。生成页包含 Three.js 的 MIT 许可。 [角色来源](https://github.com/PC2005-cloud/dsh-pet#许可) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
