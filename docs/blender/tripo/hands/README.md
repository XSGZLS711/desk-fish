# 啾啾的手

> 本页部分素材存放在私有仓库。请先按[资源说明](../../../ASSETS.md)在本地还原，再打开关联文件。

2026-12-22 重做。手还是原来雕的那只，指节、横纹、指甲、掌肉都从[站姿原件](../standing/README.md#h35-四视图站姿)上搬过来，换的是里面的骨头。旧手的中指、无名指是单独拼上去的，每根手指只有两节骨头，张开和握拳都在「拿平板」那一帧上加减，小臂也不会跟着翻掌转，所以怎么改都别扭。现在每条手臂从袖口到指尖是一整块网格，每根手指三节，手势全部集中到两张表里，桌面版和灯塔画室共用。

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

测试只管有没有碰到、有没有穿过去，好不好看要放大了看。改完把手放大，从正面、侧面各看一眼：

- 数一遍手指。拇指有没有被挡掉一截，虎口有没有撑出像手指的角。
- 手腕顺不顺。往拇指那边歪超过 20 度、往小指那边超过 30 度就别扭，先挪手的位置，再动手指。
- 东西捏在指腹上，手指不要一起绷直，也不要都弯成一样。
- 和旧手并排比一比，不能有一处不如它。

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

用 Python 3.13，不用 Blender。

```sh
python3 -m venv "$HOME/hand-tools"
"$HOME/hand-tools/bin/pip" install numpy scipy pillow pymeshlab xatlas embreex
"$HOME/hand-tools/bin/python" docs/blender/tripo/hands/build/graft.py \
  旧手的模型.glb jiujiu-h35-original.glb 新模型.glb
```

| 文件 | 从哪里取 | SHA-256 开头 |
| --- | --- | --- |
| 旧手的模型 | 私有仓 `0ac6496` 里的 `docs/blender/tripo/standing/jiujiu-h35.glb` | `36e6a640` |
| 站姿原件 | 只在用户的 Mac 上，`docs/blender/tripo/standing/jiujiu-h35-original.glb`，约 111.5 MiB，不进任何仓库 | `d4bf3518` |
| 装好的新模型 | 上面命令的输出，放进私有仓同一路径 | `7f7b2278` |

约半分钟跑完。在 Linux 上用 numpy 2.5.5、scipy 1.18.1、pillow 13.0.0、pymeshlab 2025.7.post1、xatlas 0.0.11、embreex 4.4.0.post1 重做，得到的文件逐字节相同。换了版本或系统，哈希可能不同，要一起更新[清单](../../../ASSETS.md)。

| 想改什么 | 改哪里 |
| --- | --- |
| 关节的位置、手指朝哪 | [limb.py](build/limb.py) 开头的 `FINGERS` |
| 哪块皮肤跟哪根骨头 | [rig.py](build/rig.py) 的 `weights` |
| 拇指张开时的虎口 | [web.py](build/web.py) 开头的圆弧 |
| 肤色、掌纹和横纹的深浅、指甲 | [paint.py](build/paint.py) |
| 三角面的疏密，皮肤那张图的大小 | [graft.py](build/graft.py) 的 `FINE`、`COARSE`，[skin.py](build/skin.py) 的 `SIZE` |

脚本只换两条手臂和手，头发、衣服、脸和自带的两段动作原样保留。以后改了头发或衣服，只要那份模型的手臂还是旧的，用同样的命令再装一次就好。骨头的位置变了以后，挨着东西的手势要重新调。

手臂单独用一种材质「暖瓷 · 手臂」，带一张 1024 × 1024 的图。底色逐点取自旧手：小臂浅，过了手腕慢慢变粉，指尖最红。上面再画指节的红、横纹、指甲和凹处的影子。掌纹只比旁边深一点，雕刻本身的凹凸已经有影子，画重了就像刻上去的。

## 来源和许可

- 手是她自己原来的手，来自站姿原件。角色和换好手的模型沿用[站姿母版的署名和许可](../standing/README.md#素材与署名)，CC BY-NC-SA 4.0。
- 末节跟着中节弯多少，比例参考 [handy-work](https://www.npmjs.com/package/handy-work) 录下的真人手（MIT，Ada Rose Cannon，2022）。没有复制它的代码。
- 重铺三角面用 [PyMeshLab](https://github.com/cnr-isti-vclab/PyMeshLab)（GPL-3.0），展开皮肤用 [xatlas](https://github.com/mworchel/xatlas-python)（MIT），算凹处的影子用 [embreex](https://github.com/trimesh/embreex)（BSD-2-Clause）。只在重做模型时用，不随挂件分发。
