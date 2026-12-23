# 啾啾在灯塔画室里的头发

> 重做头发要用到私有仓库的模型。请先按[资源说明](../../../../../docs/ASSETS.md)在本地还原。

正面的刘海、鬓角和呆毛是人物模型自带的，不在这里。背后的半扎由这个文件夹里的脚本算出来，肩后的大卷和耳下两绺取自人物原来的头发，裁好以后和半扎一起写进 `studio/models/hair.glb`。桌面挂件的头发不经过这里。

## 改发型

| 想改什么 | 改哪里 |
| --- | --- |
| 发束有几层、多长、多厚、弯多少、发尾往哪边卷，发辫和扎点在哪，细绺骑在哪几束上 | [halfup.py](halfup.py) |
| 整头长发垂下来的外形：多宽，往后收多少 | [head.py](head.py) 开头的 `OUTLINE` |
| 肩后的大卷裁到哪，下半截什么颜色 | [sides.py](sides.py) 开头几行 |
| 一共多少面 | [mesh.py](mesh.py) 开头的 `NEAR`、`TURN`，越大面越少 |
| 骨头分几列、每列几节 | [bones.py](bones.py) 开头几行，[springs.mjs](../springs.mjs) 会跟着读 |
| 软硬、轻重、走动时的风 | [springs.mjs](../springs.mjs)，不用重做模型 |
| 躺在床上、坐在飘窗上时怎么铺 | [resting.mjs](../resting.mjs)，不用重做模型 |
| 颜色和反光 | [paint.mjs](../paint.mjs)，不用重做模型 |

改完在仓库根目录重做，约五秒。用 Python 3.13，不用 Blender，还要有能跑测试的 Node.js，见[画室说明](../../../README.md#源码和本地验证)。

```sh
python3 -m venv "$HOME/hair-tools"
"$HOME/hair-tools/bin/pip" install numpy==2.5.5 scipy==1.18.1
"$HOME/hair-tools/bin/python" prototypes/lighthouse/portrait/hair/build/bake.py
```

`hair.glb` 和同名的说明 `hair.json` 会直接换掉。想先放到别处看，就在命令最后写上输出的路径。然后：

1. [打开画室](../../../README.md#离线游玩)看。背面、两侧各看一眼，再让她走、跑、坐飘窗、趴桌子、躺床上，看有没有哪一束单独飘开、陷进身子或者发皱。
2. 跑 `node --test prototypes/lighthouse/evidence/hair.test.mjs`。测试只管有没有穿过去、会不会弹，好不好看要自己看。
3. 按[资源说明](../../../../../docs/ASSETS.md#更新与回退)更新清单，模型放进私有仓，和代码一起换。

脚本什么都不改时，在 x86 的 Linux 上做出来的文件和清单里的哈希一样。换了机器或者库的版本，最后几位小数可能不同，哈希会变，样子不变。

## 怎么做出来的

| 文件 | 做什么 |
| --- | --- |
| [bake.py](bake.py) | 入口：把下面几步串起来，算里外的明暗，写成 GLB |
| [old.mjs](old.mjs) | 取出画室里整理好的人物网格，姿势是静止的 |
| [head.py](head.py) | 头壳和垂落的外形，所有发束都贴着它们摆 |
| [locks.py](locks.py) | 几种零件：成片的发束、拢起来的头顶、发辫、垂下的一把、细绺、衬底 |
| [halfup.py](halfup.py) | 用零件拼出半扎 |
| [sides.py](sides.py) | 裁原来的大卷，裁口钻到发束底下，颜色接上，算出发丝的走向 |
| [mesh.py](mesh.py) | 算哪里被挡住，平缓的地方少用几行几列 |
| [bones.py](bones.py) | 十一列骨头，每点跟着哪几根走 |

读写 GLB 借用[手的脚本](../../../../../docs/blender/tripo/hands/build/glb.py)。

- 每束有个编号，比 `halfup.OUTER` 小的盖在最外面，肩后的大卷钻到它们底下。`halfup.FIRM` 里的只跟着头，不摆动。增减发束时两处一起核对。
- 发辫的走向改了，`sides.py` 里的 `EDGE` 要跟着改，大卷的上沿靠发辫盖住。
- 躺下时头发从正中偏右分开，往两边铺。所以每一束整个归一边，衬底也切成两片，跨着两边的面会被扯长。
- 衬底里头横着的一层贴着后背，按左右位置跟着正后面的几列走。照方位角算的话它会归到最外侧两列，离那两根骨头有三十厘米，她一转身就像一块布甩到身前。
- 随机数的种子写在 `halfup.py` 里。中间插进一束，后面每束的长短和深浅都会跟着变，想只动一处就把新的加在最后。

头发是角色美术的一部分，和人物模型一样沿用 CC BY-NC-SA 4.0，来源见[画室说明](../../../README.md)。
