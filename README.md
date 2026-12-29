# desk-fish

把 DeepSeek Harness 里那条鱼（啾啾，dsh-bili-whale）接到桌面上来：一张脸、两只手。

**要接手开发**，先读 [AGENTS.md](AGENTS.md)（规矩和文档地图）和 [STATUS.md](STATUS.md)（现在到哪了、能领什么），别的按地图去找。

鱼只在 Windows 上跑，Mac 是桌子。整体怎么分工、为什么 Mac 必须经回环转发访问、各部件谁调谁，见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，那里也列了每个工具的文档。

![desk-fish 架构图：Mac 桌子经回环转发和 Tailscale 连到 Windows 鱼缸里的 DSH](docs/img/architecture-dark.png)

## 三维版与素材

- [桌边预览](apps/widget/desktop3d/README.md)、[房间](docs/jiujiu-room3d.md)和[灯塔样屋](prototypes/lighthouse/README.md)分别说明运行方式和验证范围。挂件的房间就是灯塔样屋，它也能在本地单独构建成一页网页。
- 角色原型「溟月」出自 @上善无形，女仆鲸鱼娘设计出自 @ZipZipPipe。基于 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet#许可) 的角色衍生美术，包括啾啾的三维模型及其渲染，沿用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 署名、非商业性使用和相同方式共享的约定。详见[站姿模型与调整记录](docs/blender/tripo/standing/README.md#素材与署名)、[道具来源](docs/blender/tripo/props/README.md)和 [Three.js 的 MIT 许可](apps/widget/spike3d/vendor/LICENSE-three.txt)。
- 啾啾手指弯曲的比例参考 [handy-work](https://www.npmjs.com/package/handy-work)（MIT，Ada Rose Cannon）。手的做法、出处和调手势的页面见[啾啾的手](docs/blender/tripo/hands/README.md)。
- 桌面上长发和裙摆的晃动，灯塔画室里长发的摆动，还有两边的刘海，都用 [three-vrm](https://github.com/pixiv/three-vrm) 的弹簧骨（[MIT 许可](apps/widget/spike3d/vendor/LICENSE-three-vrm.txt)）。
- 灯塔画室里磨平锯齿用 Three.js 自带的 SMAA，原作是 [iryoku/smaa](https://github.com/iryoku/smaa)（[MIT 许可](apps/widget/spike3d/vendor/LICENSE-smaa.txt)）。
- 灯塔画室里被子怎么拉、怎么落，是拿 Matthias Müller 的 [Ten Minute Physics](https://github.com/matthias-research/pages/tree/master/tenMinutePhysics) 布料解法事先算好的（[MIT 许可](prototypes/lighthouse/motion/studio/quilt/build/LICENSE)），[怎么重算](docs/jiujiu-room3d.md#改动作和陈设)。飘窗、床沿和画凳的垫子坐下去怎么塌、怎么弹，用的是同一套课里的高度场水面；她坐下时裙子怎么搭在腿上，用的是同一套课里的布。
- 她在灯塔画室里躺下、睡着、起床时头发怎么弯，也是事先算好的，细杆的拉伸和弯扭两条约束移植自 [PositionBasedDynamics](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics)（[MIT 许可](prototypes/lighthouse/portrait/hair/lying/build/LICENSE)），[怎么重算](prototypes/lighthouse/portrait/hair/lying/build/README.md)。
- 她在灯塔画室里睡着翻身时，胯、胸、头转动的先后和快慢量自卡内基梅隆大学的动作捕捉库（The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu/). The database was created with funding from NSF EIA-0196217.），BVH 文件由 Bruce Hahne 转换。
- 她身边的漫画符号里，星星、爱心、问号、音符和灯泡的外形来自 [Fluent Emoji](https://github.com/microsoft/fluentui-emoji)（[MIT](apps/widget/desktop3d/LICENSE-fluent-emoji.txt)，Microsoft），颜色和描边照经典原画重新上过。
- 她在桌面上怎么站、伸懒腰、打哈欠，在灯塔画室里看明信片、拉灯绳、按灯，这些动作是真人演的，取自微软 [Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) 的动作捕捉（[MIT](apps/widget/desktop3d/LICENSE-rocketbox.txt)），换算到她的身材上，有改动。垂手量自 TK256 的 [VRM Viewer](https://github.com/tk256ailab/vrm-viewer)（[MIT](apps/widget/desktop3d/LICENSE-vrm-viewer.txt)），叠手量自 not-elm 的 [Desktop Homunculus](https://github.com/not-elm/desktop_homunculus)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。
- 她在桌面上和灯塔画室里的表情、眼神也用了现成的做法：表情的配方和节奏取自 [TalkingHead](https://github.com/met4citizen/TalkingHead)（[MIT](apps/widget/desktop3d/LICENSE-talkinghead.txt)），眼珠隔多久跳一下取自 [AIRI](https://github.com/moeru-ai/airi)（[MIT](apps/widget/desktop3d/LICENSE-airi.txt)），转头怎么起步和收住取自 [pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)（[MIT](apps/widget/desktop3d/LICENSE-pixi-live2d-display.txt)）。
- 公开仓保留代码和资源清单，三维运行素材另存于私有仓 `desk-fish-assets`。原始下载仅保留在本地。请先看[素材还原与公开验证](docs/ASSETS.md)。

## 网络

鱼只在 Windows 上跑。Mac 上的 `~/.dsh`、`~/.bili-ai` 是旧副本，不要让 Mac 的鱼醒来。

- Tailscale：Mac `100.80.26.89`，Windows `lushan-laptop` `100.79.219.19`
- Windows DSH 端口固定 `57544`（`profiles/desktop/cordis.patch.yml` 的 `webserver` 条目），`tailscale serve --tcp=57544`
- Mac 浏览器打开 `http://127.0.0.1:57544` 即 Windows 的 DSH；cookie 30 天，token 每次 DSH 重启会变
- Mac 侧一律用 `127.0.0.1:57544`，不要直连 Tailscale 地址——DSH 的 cookie 绑定 Host、信任栅栏只放行回环，原因见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#3-为什么必须回环转发)

## 跑起来

要 Node.js 22 以上和 Git。公开检出可以直接跑这三条：

```sh
node tools/assets.mjs check
npm run check
npm run test:public
```

三维素材在私有仓，还原以后才能跑完整的 `npm test`、打开房间和打包挂件，见[素材说明](docs/ASSETS.md)。Windows 上装桥和鱼的工具看 [docs/windows-install.md](docs/windows-install.md)，Mac 上装挂件看 [docs/widget.md](docs/widget.md)，测试怎么分工看 [AGENTS.md](AGENTS.md)。
