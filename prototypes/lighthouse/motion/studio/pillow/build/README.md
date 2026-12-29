# 头枕下去时的枕头

> 重算要用到私有仓库的模型。请先按[资源说明](../../../../../../docs/ASSETS.md)在本地还原。

枕头是软的：头压着的地方凹下去，底下的芯子往四周挤，四边撑开，头两边鼓起来托着脸，刚落下去时还会多晃一下；头抬起来再慢慢鼓回原样。每一刻什么样都是照她真实的动作事先算好的，存在 [shape.mjs](../shape.mjs)，[pillow.mjs](../../pillow.mjs) 照动作的进度取出来，把模型里的枕面、枕底、滚边和荷叶边缝上去。枕套上从头底下绷出来的几道褶子比格子还细，画在 `pillow.mjs` 的着色器里，深浅跟着压下去多少走。

用户说过「脸压在枕头上的时候，枕头应该会跟啾啾的模型进行碰撞，然后有一定的反馈，而不是现在完全的穿模才对啊」（2026-12-27）。

## 什么时候要重算

| 改了什么 | 怎么办 |
| --- | --- |
| 床、枕头、站的地方、脖子高低，躺下、翻身、起床的动作 | 先[重算被子](../../quilt/build/bake.mjs)，再重算这里，最后[重算头发](../../../../portrait/hair/lying/build/README.md) |
| 屋里头的大小（[head.mjs](../../../../portrait/head.mjs) 的 `SMALL`） | 重算这里，再[重算头发](../../../../portrait/hair/lying/build/README.md)，被子不用 |
| 褶子、颜色、花纹 | 不用 |

忘了也查得出来：[evidence/pillow.test.mjs](../../../../evidence/pillow.test.mjs) 用真模型把每一趟走一遍，脸或者手陷进枕面就会报。

在仓库根目录运行，云端四核一分多钟。想先放到别处看，就在命令最后写上输出的路径。

```sh
node prototypes/lighthouse/motion/studio/pillow/build/bake.mjs
```

算完跑 `node --test prototypes/lighthouse/evidence/pillow.test.mjs`，再[打开画室](../../../../README.md#离线游玩)从平时的镜头看一遍：落枕前后看不看得出来，侧着时眼睛有没有被枕头挡住。

枕面高低变了几毫米以上，右边的鬓角也要跟着对：头边上那一道往床边低下去的坡写死在两处，[drape.mjs](../../../../portrait/drape.mjs) 的 `brink` 和坡度按头的坐标记，[cushion.mjs](../../../life/cushion.mjs) 的 `BRINK`、`EDGE` 按屋里的坐标记，都照她仰着睡稳时的枕面量。没对上，几绺鬓角会悬在枕头上面，那份检查也会报「没有搭在枕头上」。

## 想改什么

| 想改什么 | 改哪里 |
| --- | --- |
| 枕头多大、多厚、放在哪 | [nodes.mjs](../nodes.mjs) 的 `size`、`centre`，她的头要跟着抬或者放低：[asleep.mjs](../../../life/asleep.mjs) 每种睡姿的 `prop` |
| 头两边鼓多高，落下去晃几下 | [takes.mjs](takes.mjs) 的 `PUFF`、`FULL`，`BEAT`、`WANE` |
| 四边往外撑多少 | [foam.mjs](foam.mjs) 的 `HELD`、`SLIP` |
| 压着时多软、鼓回来多快 | `foam.mjs` 的 `GAS`、`SOFT`、`DRAG` |
| 哪些东西压得动枕头 | `takes.mjs` 的 `skull`、`arms`（一点就算），`cap`、`torso`（够宽才算），`plait`（先压扁 `PLAIT`） |
| 褶子几道、多深 | `pillow.mjs` 的 `FOLDS`、`foldGLSL` |

## 怎么算出来的

| 文件 | 做什么 |
| --- | --- |
| [bake.mjs](bake.mjs) | 入口：上床、看平板、起床和四趟翻身各用一个线程，算完接起来，压好写文件 |
| [stage.mjs](stage.mjs) | 用真模型把动作走一遍，要看哪一刻就停在哪一刻，从上往下或者从下往上量出高低图。算头发也用它 |
| [takes.mjs](takes.mjs) | 每一趟怎么算：头和身子压在哪、压完怎么匀、旁边怎么鼓，几趟之间怎么接 |
| [foam.mjs](foam.mjs) | 软填充：枕芯切成一格一格，每格五个四面体，边长管形状，体积管鼓不鼓 |
| [squeeze.mjs](squeeze.mjs) | 压小。一千多格只存 48 个样子和每一格各用几成 |

软填充的两条约束移植自 [Ten Minute Physics](https://github.com/matthias-research/pages/tree/master/tenMinutePhysics) 第 10 课（[MIT 许可](../../quilt/build/LICENSE)）。原来那份是一个网页，自己带着场景，没有床、头和摩擦，所以只拿了两条约束。

## 容易出错的地方

- **头是硬的，头发是软的**。脸、头皮和手臂照原样压，盘着的发辫先压扁两厘米；鬓发和长发不压枕头，只搭在上面，它们由 [cushion.mjs](../../../life/cushion.mjs) 和 [lying.mjs](../../../../portrait/hair/lying.mjs) 管。都当硬的，枕头会被几缕头发一直压到床单，近边折出一道十几厘米的陡坎。
- **发带的花边、几缕前发不算数**（`broad`，够宽才算）。算进去的话，它们扫过枕面时枕头会突然弹一下。脸和手臂不走这一步，不然脸颊、手肘会陷进枕头里。
- **熨平以后要再照头压一遍**，连旁边半格一起看，不然枕面会顶进脸颊、后脑勺和下巴底下两三厘米。
- 像气球一样只管鼓气的做法试过，四个角会折起来；芯子太硬会把头顶开，太软近边会塌。
