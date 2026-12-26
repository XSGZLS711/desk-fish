# 素材与本地还原

[项目记忆](PROJECT_MEMORY.md) · [角色与署名](ART_DIRECTION.md) · [清单](../assets.manifest.json) · [离线工具](../tools/assets.mjs)

| 保存位置 | 内容 |
| --- | --- |
| 公开代码仓 | 程序、测试、说明、旧版已公开素材及清单。每项记录相对路径、字节数和 SHA-256 摘要。 |
| 私有仓 `desk-fish-assets` | 与代码仓同路径的运行模型、贴图、骨骼、样屋数据、部分 Blender 工程及回放。历史文档中的相关图片和视频链接需在还原后的本地查看。 |
| 仅本地 | Tripo 下载原件（含蓝鲸原件和减面网格）、大型站姿母本、旧试验模型、历史源码压缩包及整屋原件。即使恢复私库也不包含这些文件。 |

## 仅有公开代码

在仓库根目录使用 Node.js 22 以上和 Git，无需下载素材。第一条只检查清单格式、路径及 Git 忽略状态。`test:public` 跑全部不需要私有素材的测试，CI 用的也是它。

```sh
node tools/assets.mjs check
npm run check
npm run test:public
```

需要私有素材的测试逐条登记在 [private-assets.json](../tests/private-assets.json)，没登记的都会跑，登记的名字过期会报错。灯塔画室的测试只有 `activity/`、`motion/` 等不读模型的在公开范围，见 [test-public.mjs](../tools/test-public.mjs)。新测试要读私有模型时才往里加，不要拿它跳过别的失败。

缺少私有素材时，三维预览、样屋构建和几何检查无法运行，挂件[打不了包](widget.md#打包)，从源码跑起来也只有一句说明，`npm test` 会在读取站姿等资源时失败。公开测试通过不等于完整验收：合并前要在还原过素材的电脑上跑 `npm test`，把结果写进 PR。禁止用空文件或放宽断言代替验证。

## 有私库权限

将匹配版本的两个仓库分别检出到同级目录。**只在新的代码仓副本中还原**。部分旧图在归档时清理了元数据，原工作区与归档的字节可能不同。不要覆盖本地原件。使用真实目录，操作期间避免其他进程改动文件。

```sh
# 在新检出的 desk-fish 根目录运行
node tools/assets.mjs check
node tools/assets.mjs verify ../desk-fish-assets
node tools/assets.mjs restore ../desk-fish-assets
node tools/assets.mjs verify
git status --short
npm run check
npm test
```

**软墩上的鲸鱼**：2026-12-22 起清单里的 `prototypes/lighthouse/studio/models/plush.glb` 和 `plush.json` 是蓝鲸版，哈希以 `90dfaf4d`、`822ec9e5` 开头。如果私有仓里还是手工鲸，`verify` 和 `restore` 会报这两个文件对不上。把蓝鲸版的两个文件按同样的路径放进私有仓就好，不要改清单去迁就旧文件。

**啾啾的手**：2026-12-22 起清单里的 `docs/blender/tripo/standing/jiujiu-h35.glb` 换了两条手臂和手，哈希以 `7f7b2278` 开头，旧手的是 `36e6a640`。新模型由[装手臂的脚本](blender/tripo/hands/README.md#重做模型)从旧模型和只在本机的站姿原件生成。代码和模型要一起换，新代码配旧模型时三维版打不开。

**灯塔画室的头发**：`prototypes/lighthouse/studio/models/hair.glb` 和 `hair.json` 由[做头发的脚本](../prototypes/lighthouse/portrait/hair/build/README.md)生成，画室缺了它们打不开。2026-12-26 起换成和桌面挂件同一头的长发，哈希以 `7c69d196`、`3caaf516` 开头，原来半扎的那一版是 `ecf360ff`、`c1590c01`。代码和模型要一起换，新代码配旧模型时画室打不开。`verify` 或 `restore` 报这两个文件缺或对不上，是私有仓的副本太旧，先拉到最新的 main。

工具离线运行。先检查清单所列的所有源文件和本地冲突，再逐个创建缺失文件。相同文件保留，遇到不同内容、链接、非法路径或 Git 未忽略的目标会拒绝还原。写入中断可能留下已创建的文件，先核查再重试，必要时换新副本。恢复后按[样屋说明](../prototypes/lighthouse/README.md)构建。Electron 桌面预览还需要挂件自己的依赖。

## 更新与回退

在受控副本中运行 `node tools/assets.mjs manifest ../desk-fish-assets`，将标准输出另存到临时目录，审查差异后再更新清单。只纳入获准的资源，清单路径本身会公开。旧 2D 房间的 27 项骨骼贴图（`apps/widget/assets/room2/rigs/`）和旧立体小屋的 `apps/widget/room3d/scene/room.glb` 已从清单移除。私有仓里还留着它们，不影响还原，但下次生成清单前要先在私有仓删掉，否则工具会拒绝。画室原来另做的眼睛和刘海（`prototypes/lighthouse/studio/models/` 里的 `eyes.glb`、`fringe.glb` 和同名的 `.json`）2026-12-26 也从清单移除，同样要先在私有仓删掉，不然会又被列进来。新增路径要同时核对工具允许范围和 `.gitignore`。禁止强制添加私有素材或把内嵌模型的网页传到公开仓。记录两仓匹配版本，回退时在新目录检出旧版本组合并重跑校验。摘要验证内容一致性，来源与使用权限另行核对。
