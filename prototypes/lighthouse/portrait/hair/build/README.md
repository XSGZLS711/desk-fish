# 啾啾在灯塔画室里的头发

> 重做头发要用到私有仓库的模型。请先按[资源说明](../../../../../docs/ASSETS.md)在本地还原。

画室里和桌面挂件是同一头头发。长发取自人物模型，照挂件载入时梳好的样子（[hair.mjs](../../../../../apps/widget/desktop3d/hair.mjs)），接上会摆的骨头，脑后多两条细辫和一只蝴蝶结，写进 `studio/models/hair.glb`。刘海、鬓角和呆毛是人物模型自带的，不在这里。挂件的发型改了，这里要重做一遍，两边才还是同一头。

长发是一整片，不剪开。站着、走着、坐着时跟着骨头摆，躺下以后照存好的样子弯，那一半在 [lying/build/](../lying/build/README.md)。

## 改发型

| 想改什么 | 改哪里 |
| --- | --- |
| 长发本身的样子 | 挂件的 [hair.mjs](../../../../../apps/widget/desktop3d/hair.mjs)，两边一起变 |
| 细辫走哪条路、多粗、绕多密，扎点在哪，蝴蝶结多大 | [braids.py](braids.py) 开头几行 |
| 骨头分几列、每列几节 | [bones.py](bones.py) 开头几行，[springs.mjs](../springs.mjs) 会跟着读 |
| 软硬、轻重、走动时的风 | [springs.mjs](../springs.mjs)，不用重做模型 |
| 坐飘窗时怎么让开靠垫、窗子和坐垫 | [nook.mjs](../nook.mjs)，不用重做模型 |
| 躺下、睡着、翻身、起床时头发怎么铺、怎么走 | [lying/build/](../lying/build/README.md)，不用重做模型 |
| 颜色 | 挂件的 [paint.mjs](../../../../../apps/widget/desktop3d/paint.mjs)，两边一起变，不用重做模型 |
| 头发上勾几条线、多粗多深，整头蓬多少 | 挂件的 [strands.mjs](../../../../../apps/widget/desktop3d/strands.mjs)、[fluff.mjs](../../../../../apps/widget/desktop3d/fluff.mjs)，两边一起变，不用重做模型 |
| 反光、一绺一绺的立体感 | [gloss.mjs](../../gloss.mjs)、[relief.mjs](../../relief.mjs)，只管画室，不用重做模型 |

改完在仓库根目录重做，不到半分钟。用 Python 3.13，不用 Blender，还要有能跑测试的 Node.js，见[画室说明](../../../README.md#源码和本地验证)。

```sh
python3 -m venv "$HOME/hair-tools"
"$HOME/hair-tools/bin/pip" install numpy==2.5.5 scipy==1.18.1
"$HOME/hair-tools/bin/python" prototypes/lighthouse/portrait/hair/build/bake.py
```

`hair.glb` 和同名的说明 `hair.json` 会直接换掉。想先放到别处看，就在命令最后写上输出的路径。

飘窗的坐垫和靠垫有多高，是做模型时照画室里的动作量好、存进文件的，所以挪了飘窗、换了靠垫也要重做一遍。

模型重做以后，躺着的头发要[照新的重算](../lying/build/README.md#什么时候要重算)，不然躺下时对不上。然后：

1. [打开画室](../../../README.md#离线游玩)，和桌面挂件并排看。正面、两侧、背面各看一眼，再让她走、跑、坐飘窗、趴桌子、躺床上，看有没有哪一块单独飘开、陷进身子或者发皱。
2. 跑 `node --test prototypes/lighthouse/evidence/hair.test.mjs`。测试只管有没有穿过去、会不会弹，好不好看要自己看。
3. 按[资源说明](../../../../../docs/ASSETS.md#更新与回退)更新清单，模型放进私有仓，和代码一起换。

脚本什么都不改时，在 x86 的 Linux 上做出来的文件和清单里的哈希一样。换了机器或者库的版本，最后几位小数可能不同，哈希会变，样子不变。

## 怎么做出来的

| 文件 | 做什么 |
| --- | --- |
| [bake.py](bake.py) | 入口：把下面几步串起来，写成 GLB |
| [widget.mjs](widget.mjs) | 取出挂件梳好的长发，姿势是静止的 |
| [mantle.py](mantle.py) | 把原来分开的几块焊成一张网 |
| [head.py](head.py) | 头壳和垂落的外形，量头发在哪个方位、离外形多远 |
| [braids.py](braids.py) | 脑后的两条细辫和蝴蝶结 |
| [bones.py](bones.py) | 十一列骨头，每点跟着哪几根走 |
| [scenes.mjs](scenes.mjs) | 让她真的坐到飘窗上，记下坐稳时坐垫、靠垫是什么形状 |
| [relief.py](relief.py) | 从这些形状量出高低图，陡边垫成坡 |

读写 GLB 借用[手的脚本](../../../../../docs/blender/tripo/hands/build/glb.py)。

- 头发要从挂件梳过的样子取。直接读模型文件会窄一圈，鬓角后面还会露出缝。
- 原来几块之间的接口，点挨着、朝向也差不多的才焊到一起。只看远近会把里外两层焊死。
- 发面的法线匀过，一片片的小面看不出来。朝向差得多的不匀，不然沟也没了，整头像一块塑料。
- 坐飘窗时整头当一块来让，不能一绺一绺各让各的，发梢会互相穿过去。

头发是角色美术的一部分，和人物模型一样沿用 CC BY-NC-SA 4.0，来源见[画室说明](../../../README.md)。
