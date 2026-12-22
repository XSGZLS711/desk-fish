# 啾啾的手

> 本页部分素材存放在私有仓库。请先按[资源说明](../../../ASSETS.md)在本地还原，再打开关联文件。

2026-12-22 重做。旧手的手腕和手掌一样粗，中指、无名指是单独拼上去的，每根手指只有两节骨头，张开和握拳都在「拿平板」那一帧上加减，小臂也不会跟着翻掌转，所以怎么改都别扭。现在每条手臂从袖口到指尖是一整块网格，骨头重新绑过，手势全部集中到两张表里，桌面版和灯塔画室共用。

## 改手势

在访达里双击[调手势.command](调手势.command)，浏览器会打开调手势的页面。也可以在仓库根目录运行 `node docs/blender/tripo/hands/tuner/serve.mjs`。页面只在本机打开，要先还原私有模型。

1. 选一个动作，拖时间到要改的那一刻。
2. 页面会列出这一刻两只手用到的手势，点一下选中。
3. 选手指，拖滑块，画面马上变。可以转着看手心、手背、拇指侧。
4. 点「保存」，就写回[手势表](../../../../apps/widget/hands/shapes.mjs)里的那一行。重新打开桌面版或灯塔画室就是新的样子。

要加新手势，先在手势表里照样写一行，刷新页面就能调。

手腕放在哪、掌心朝哪写在另一张表 [grips.mjs](../../../../apps/widget/hands/grips.mjs)，改完刷新页面看。手挨着平板、手机、键盘、纸和笔时，指腹离东西的距离是照着蒙皮后的网格算过的，改了这些要重跑接触测试：

```sh
node --test apps/widget/test/hands.test.mjs apps/widget/test/desktop3d-{contact,devices,pages,passage}.test.mjs
```

## 在代码里用

| 文件 | 管什么 |
| --- | --- |
| [shapes.mjs](../../../../apps/widget/hands/shapes.mjs) | 每个手势里五根手指各节弯几度 |
| [grips.mjs](../../../../apps/widget/hands/grips.mjs) | 手腕在哪、指尖朝哪、掌心朝哪，写在平板、手机、桌面这些东西自己的坐标里 |
| [rig.mjs](../../../../apps/widget/hands/rig.mjs) | 混合手势，写进骨头，把翻掌分给小臂 |
| [touch.mjs](../../../../apps/widget/hands/touch.mjs) | 从网格上挑出手指会碰到东西的点，量距离用 |

```js
const hands = rigHands(bones)                   // 骨头还是模型原来的姿势时调用一次
hands.L.set('relaxed').toward('fist', .6)       // 每一帧：从放松往握拳走六成
hands.R.set('tablet').toward('swipe', slide)
// 手臂和手腕都摆好以后，每帧最后调一次。同一帧多调几次结果也一样。
hands.apply()
```

- 手势是整个写进去的，不在上一帧的结果上累加。从一个手势换到另一个用 `toward`，要五根手指先后动就加 `{ roll: .6 }`。
- 手势在摆手腕的地方选。挨着东西的手势和 `grips.mjs` 里同名的手腕位置是一套，要一起换。
- 灯塔画室里 `rig.hands` 就是这两只手，`rig.tablet` 是平板的握法。

## 骨头

精简模型 `jiujiu-h35.glb` 共 65 根骨头，原来是 47 根。手腕的位置、手掌的朝向和旧模型相同，手腕以上的动作不用改。

| 骨头 | 作用 |
| --- | --- |
| `Index01`、`02`、`03`，其余手指同名同序 | 掌指、近侧、远侧三个关节。拇指依次是腕掌、掌指、指间 |
| `ForearmTwist01`、`02` | 翻掌的转动沿小臂分成四成、八成五、全部，皮肤不会拧成一股 |
| `Elbow` | 只转一半，撑住肘弯，屈肘时不会塌下去 |
| `UpperArmTwist` | 分担上臂绕自己转的那部分 |

骨头名后面的 `L`、`R` 按啾啾本人的左右。手和手指的 +Y 指向指尖，左手 +X、右手 -X 朝掌心，+Z 朝拇指，弯手指就是绕 Z 转。手势只写左手，右手镜像。

## 重做模型

改手的胖瘦长短，改 [build/arm.py](build/arm.py) 开头的 `FINGERS` 和 `ARM` 两张表，再重新装一次。需要 Python 3 和 `numpy`、`scipy`、`trimesh`，不用 Blender。

```sh
python3 -m venv "$HOME/hand-tools" && "$HOME/hand-tools/bin/pip" install numpy scipy trimesh
"$HOME/hand-tools/bin/python" docs/blender/tripo/hands/build/graft.py \
  旧手的模型.glb HairSample_Female.vrm 新模型.glb
```

| 输入 | 从哪里取 | SHA-256 开头 |
| --- | --- | --- |
| 旧手的模型 | 私有仓 `0ac6496` 里的 `docs/blender/tripo/standing/jiujiu-h35.glb` | `36e6a640` |
| `HairSample_Female.vrm` | [madjin/vrm-samples](https://github.com/madjin/vrm-samples/blob/master/vroid/beta/HairSample_Female.vrm) | `adfd2423` |
| 装好的新模型 | 上面命令的输出，放进私有仓同一路径 | `756d0875` |

脚本只换两条手臂和手，头发、衣服、脸和自带的两段动作原样保留。以后改了头发或衣服，只要那份模型的手臂还是旧的，用同样的命令再装一次就好。骨头的位置变了以后，挨着东西的手势要重新调。

## 来源和许可

- 手掌和指缝的底子取自 VRoid Studio 的官方样例 HairSample_Female，[以 CC0 发布](https://vroid.pixiv.help/hc/en-us/articles/4402614652569-Do-VRoid-Studio-s-sample-models-come-with-conditions-of-use-)，可以自由使用和改动。按她的比例变形，手指、手腕、手臂重新接过。
- 末节跟着中节弯多少，比例参考 [handy-work](https://www.npmjs.com/package/handy-work) 录下的真人手（MIT，Ada Rose Cannon，2022）。没有复制它的代码。
- 角色和换好手的模型沿用[站姿母版的署名和许可](../standing/README.md#素材与署名)，CC BY-NC-SA 4.0。
