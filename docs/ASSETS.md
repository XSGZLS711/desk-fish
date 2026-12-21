# 素材与本地还原

[项目记忆](PROJECT_MEMORY.md) · [角色与署名](ART_DIRECTION.md) · [清单](../assets.manifest.json) · [离线工具](../tools/assets.mjs)

| 保存位置 | 内容 |
| --- | --- |
| 公开代码仓 | 程序、测试、说明、旧版已公开素材及清单。每项记录相对路径、字节数和 SHA-256 摘要。 |
| 私有仓 `desk-fish-assets` | 与代码仓同路径的运行模型、贴图、骨骼、样屋数据、部分 Blender 工程及回放。历史文档中的相关图片和视频链接需在还原后的本地查看。 |
| 仅本地 | Tripo 下载原件、大型站姿母本、旧试验模型、历史源码压缩包、整屋原件及在制新鲸。即使恢复私库也不包含这些文件。 |

## 仅有公开代码

在仓库根目录使用 Node.js 22 以上和 Git，无需下载素材。第一条只检查清单格式、路径及 Git 忽略状态。下面的测试子集覆盖还原、桌面活动判定和样屋逻辑。

```sh
node tools/assets.mjs check
npm run check
node --test tests/assets.test.mjs apps/widget/test/desktop3d-routine.test.mjs prototypes/lighthouse/activity.test.mjs prototypes/lighthouse/lantern-state.test.mjs prototypes/lighthouse/navigation.test.mjs
```

缺少私有素材时，三维预览、挂件打包、样屋构建和几何检查无法完整运行。`npm test` 会在读取站姿等资源时失败。原有 CI 若只检出公开仓并运行全套测试，也会遇到这个问题。保留完整测试并如实记录失败，禁止用空文件或跳过断言代替验证。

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

工具离线运行。先检查清单所列的所有源文件和本地冲突，再逐个创建缺失文件。相同文件保留，遇到不同内容、链接、非法路径或 Git 未忽略的目标会拒绝还原。写入中断可能留下已创建的文件，先核查再重试，必要时换新副本。恢复后按[样屋说明](../prototypes/lighthouse/README.md)构建。Electron 桌面预览还需要挂件自己的依赖。

## 更新与回退

在受控副本中运行 `node tools/assets.mjs manifest ../desk-fish-assets`，将标准输出另存到临时目录，审查差异后再更新清单。只纳入获准的资源，清单路径本身会公开。新增路径要同时核对工具允许范围和 `.gitignore`。禁止强制添加私有素材或把内嵌模型的网页传到公开仓。记录两仓匹配版本，回退时在新目录检出旧版本组合并重跑校验。摘要验证内容一致性，来源与使用权限另行核对。
