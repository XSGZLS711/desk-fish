# 啾啾 · 午后的一条视频

> 本页部分素材存放在私有仓库。请先按[资源说明](../../ASSETS.md)在本地还原，再打开关联文件。

[打开成图](jiujiu.png) · 打开 Blender 工程（仅本地） · [看左前方白模](jiujiu-clay.png) · [对照 2D 坐姿立绘](../../img/jiujiu-tablet-study.png)

啾啾看到一段有趣的视频，手指刚伸向屏幕，嘴角带着一点笑。这张以原立绘的视角为准，保留了眼睑压住虹膜的形状、远近眼宽度的差别，以及一只脚收回、另一只脚前探的坐姿。发箍两侧的灰蓝色鲸鳍就是她的耳朵。

## 打开工程

用 Blender 5.2.0 LTS 打开 jiujiu.blend（仅本地）。默认相机为「立绘视角 · 主相机」。按 F12 可以用 Cycles（光线追踪渲染器）重新出图。默认工作视图显示造型和基础材质，完整彩绘以渲染结果为准。另有「造型核对 · 左前方」相机，方便观察侧面的发束和手势。

模型按部位分组，含 185 个角色部件。头发、鳍耳、眼睑、裙子的几层褶边、手指和带切边的平板都能单独选取。主图为 1600 × 2000 像素。白模图由保存后的工程重新打开，改用左前方相机，把角色临时换为同一种浅色材料，并调整灯光与曝光后渲染。操作没有写回工程。

## 哪些细节来自绘画

[材质参考](material-study.png)是以[项目立绘](../../img/jiujiu-tablet-study.png)为输入，用 imagegen（图像生成工具）的参考图编辑模式生成的透明图。它保留了眼睛里的渐变、腮红、发丝亮带和蕾丝细纹，也是工程内嵌的正面彩绘来源。单独打开工程即可使用。

正面颜色通过 UV projection（将图像按指定视角贴到模型表面）分配到各部件，配合模型本身的材质和灯光。模型按这个构图制作，背面以基础色为主。大幅换角度时，正面图案会拉伸或离开原来的遮挡关系。详见 [Blender 手册的 Project from View（从视角投影）说明](https://docs.blender.org/manual/en/3.6/modeling/meshes/editing/uv.html#project-from-view)。这是静态肖像，尚未制作骨骼、转头或握持动画。没有替换挂件、房间或 B 站相关功能。

## 角色与制作参考

- 角色沿用项目中的[坐姿素材](../../../apps/widget/assets/sprites-anim/sit-4.png)和[看平板素材](../../../apps/widget/assets/sprites-v2/watch.png)。按 [PC2005-cloud/dsh-pet 的说明](https://github.com/PC2005-cloud/dsh-pet)，「大肥鱼」的原型「溟月」出自 @上善无形，女仆鲸鱼娘设计出自 @ZipZipPipe。这里的角色衍生美术按 [CC BY-NC-SA 4.0（署名、非商业性使用、相同方式共享）](https://creativecommons.org/licenses/by-nc-sa/4.0/) 提供。
- [Junya Christopher Motomura 在 GDC 的角色美术分享](https://media.gdcvault.com/gdc2015/presentations/Motomura_Junya_GuiltyGearXrd.pdf#page=21)讨论了如何控制面部明暗与线条，保留二维角色的神情。本次将眼睑、虹膜和刘海拆开，并用白模核对体积。

<details>
<summary>材质参考使用的完整提示词</summary>

```text
Use case: identity-preserve. Single 4:5 full-body, transparent-background, premium fine-sculpted 3D anime character material study. Turn the provided finished 2D chibi illustration into a breathtakingly refined, real dimensional art figure rendered like an exquisite Japanese high-end artisan-painted scale figure prototype. Exact same character, pose and framing, perfect silhouette registration with the reference. Every detail should preserve the beautiful anime draughtsmanship in the input, with genuinely sculpted depth, subtle color bounce, exquisite hand-painted gradients, and finely sculpted tapering shapes. This is one isolated complete character only, no base or chair. Do not simplify into a plastic toy. Maintain the exact height from the top comma hair to the tip of the shoes, the same existing negative spaces, the same position and size on the transparent canvas as the input, full from tip to toe, do not crop a single hair or sole.
Her likeness lives in the face: preserve the exact original 3/4 downturned face angle, soft heart-shaped cheeks and tiny chin, the same low, half-lidded attentive gaze at the screen, the distinctive tapered and foreshortened far eye versus wider near eye of this illustration. Precise calligraphic tapered dark upper lashes, finely shaded deep indigo gem irises with weight and complex optical depth, dark pupils, luminous cyan at lower rim, tiny asymmetric white drawn catchlights, soft peach warmth in cheeks, delicate barely-there blush strokes, a tiny knowing closed smile. Do NOT make her eyes circular or bulging, no surprised or blank straight-ahead stare. No sculpted realistic nose or lips. No extra ear: exactly the two bluish slate blue whale-fin-shaped ears touching the white ruffled headband where they are in the reference, no flesh ears, no human ears visible.
Virtuoso hair sculpt, deep midnight violet-navy falling into iridescent sapphire then cornflower-blue tips. Preserve the spectacular loose curls flaring to either side and draped on the seat, main tapered planar locks, delicate secondary overlapping S-curves and fine strands, parted asymmetric sharp flyaways, air gaps, silky faceted ribbon-like glints and subtle grazing light at edges, varied highlights painted across clumps. The airy crescent ahoge on top is thin, broadening then tapering to a fine point. Pearl ivory gathered fabric headband, scalloped tiny lace, dozens of accurately sculpted small cloth folds, expressive deep dark navy satin maid dress with very dimensional flounced skirt and flowing bow at back, matte warm-white pintucked apron with miniature eyelet lace, navy bow at throat, tiny cuffs gathered exactly around puff sleeves. Same relaxed seated posture in three-quarter facing screen right, one knee a little forward, white socks and dark lacquer Mary-Janes with pearl fasteners. Carefully modeled natural small hands. One hand realistically supports the bottom right corner of the tilted horizontal thin matte-slate metal tablet with clean rounded rim, two dark camera lenses and tiny pale whale silhouette. The other index finger delicately reaches to the screen, with softly curled fingers and continuous forearm from the opposite cuff. Keep the asymmetric oblique angle, shape and size of the tablet exactly as shown. No props other than this tiny tablet.
High-end Japanese anime figure sculpture photographed with a long portrait lens using broad warm upper-left softbox light, faint cool blue bounce under chin from screen, clean controlled rim light, dimensional soft occlusion between exquisitely sculpted layered hair and fabric, subtle satin skin with soft color falloff, luminous crystalline eyes. Make the 3D volumes and sculpting visible and sophisticated, with the appeal of the drawing. No harsh dark outline sticker, toy seams, shiny rubber, thick sausagelike hair, distorted fingers, thick or stubby legs, podium, background, floor, particles, labels, watermark, text or frame. Single transparent PNG.
```

</details>

<details>
<summary>工程与项目检查</summary>

重新打开已保存的工程，核对了 185 个角色部件、241,018 个顶点、235,110 个面、两台相机、五盏灯和一张已打包的 1122 × 1402 彩绘图。两枚鳍耳分属独立部件。模型统计不包括桌面、背景和渲染时的细分。

本轮仅在本目录新增美术文件和说明，改动风险低。自动检查只验证原有软件，造型与画面另外通过实渲检查。项目未单独定义 build（构建）、typecheck（类型检查）或 lint（代码规范检查）脚本。12 个已跟踪的 Python 文件通过 py_compile（语法编译检查）。

```text
npm test
ℹ tests 530
ℹ suites 0
ℹ pass 528
ℹ fail 0
ℹ cancelled 0
ℹ skipped 2
ℹ todo 0
ℹ duration_ms 35180.250958

> desk-fish@0.1.0 check
> for f in $(git ls-files '*.mjs' '*.js' | grep -v node_modules); do node --check "$f" || exit 1; done
```

两项跳过的测试依赖本地 uv 和 BabelDOC 环境，分别检查离线翻译和取消操作。npm run check 的退出状态为 0。

</details>
