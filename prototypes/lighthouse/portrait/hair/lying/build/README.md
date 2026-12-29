# 她躺下、睡着、起床时的头发

> 重算要用到私有仓库的模型。请先按[资源说明](../../../../../../docs/ASSETS.md)在本地还原。

从走到床边、拢起头发、躺下、翻身，到起床站起来，头发每一刻怎么弯都是照她真实的动作事先算好的，存在 [reels.mjs](../reels.mjs)，[lying.mjs](../../lying.mjs) 只管照着放。看到的一直是平时那一头长发，不剪开，也不换成别的。

样子照真人来。披着头发睡的人躺下以前，先在脖子后面把头发拢起来，托着往后靠，搭过枕头上沿，头再放下去（[一](https://www.beautylish.com/t/rxjrs)、[二](https://thelonghairs.us/blogs/library/sleep-with-long-hair)）。头发不压在背底下，脸、脖子和肩膀都空着，所以不痒，也不会被扯着。翻身时搭在枕头外面的那一大截不动，只有靠头的一截跟着转。

## 什么时候要重算

| 改了什么 | 怎么办 |
| --- | --- |
| 发型（重做了 `hair.glb`）、[脖子高低](../../../../../../apps/widget/desktop3d/neck.mjs) | 重算这里 |
| 床、枕头、站的地方，走到床边、脱鞋、拢头发、躺下、翻身、起床的动作 | 先[重算被子](../../../../motion/studio/quilt/build/bake.mjs)，她的手跟着被子走；再[重算枕头](../../../../motion/studio/pillow/build/README.md)，头发搭在枕头上；最后重算这里 |
| 屋里头的大小（[head.mjs](../../../head.mjs) 的 `SMALL`） | 先[重算枕头](../../../../motion/studio/pillow/build/README.md)，再重算这里，被子不用 |
| 颜色、反光、表情 | 不用 |

忘了也查得出来：[evidence/hair.test.mjs](../../../../evidence/hair.test.mjs) 拿存着的头和现在的头比，差到 4 毫米就报「要重算」。

在仓库根目录运行，云端四核大约一分钟。想先放到别处看，就在命令最后写上输出的路径。

```sh
node prototypes/lighthouse/portrait/hair/lying/build/bake.mjs
```

算完：

1. 跑 `node --test prototypes/lighthouse/motion/lying.test.mjs prototypes/lighthouse/evidence/hair.test.mjs`。前一份不用模型，查接得顺不顺、半路叫醒跳不跳；后一份用真模型，查有没有穿过去、头顶有没有离开头。
2. [打开画室](../../../../README.md#离线游玩)，把每一步停下来放大看，再换个角度看：后脑勺圆不圆，梢头有没有揉成一团，拢起来的一束像不像头发。用户否过的几版，数字都是过的。

## 想改什么

| 想改什么 | 改哪里 |
| --- | --- |
| 躺稳时怎么铺：往哪边弯、后脑勺露多高、一层一层叠多厚 | [spread.mjs](spread.mjs) 开头几行 |
| 拢成的一束多细、多扁，手往上托多高 | [bundle.mjs](bundle.mjs) 开头几行 |
| 两手怎么伸到脖子后面、托多久 | [cradle.mjs](../../../../motion/life/cradle.mjs)，再对一遍下一行 |
| 从第几秒开始拢，什么时候松手、搭到枕头上、还给弹簧骨 | [takes.mjs](takes.mjs) 的 `beds` 和 `leave` |
| 头发有多韧，落得多快 | [cloak.mjs](cloak.mjs) 开头几行，`takes.mjs` 里的 `drag` 和 `most` |
| 离叠着的被子、床沿多远 | [dress.mjs](dress.mjs) 开头几行 |
| 文件多大、多细 | [squeeze.mjs](squeeze.mjs) 的 `SHAPES`、`FINE` |
| 从弹簧骨手里接过来、还回去、换一趟各用几秒 | [lying.mjs](../../lying.mjs) 开头几行，不用重算 |

## 怎么算出来的

整头头发当一片来弯。后脑勺和垂下来的部分罩着一张 21 列、19 行的格子（[cage.mjs](../cage.mjs)），每个结点记着头发中间一层挪到哪、朝里朝外各往哪边去。格子一弯，头发上的每一点按三次 B 样条跟着弯，里外几层的厚薄都还在。

- **躺下是倒着算的**：先照真人的样子在枕头上铺好，再让她倒着坐起来，头发从枕头上一点点提起来。放的时候倒过来，就是手托着头发搭上去。
- **起床是正着算的**，从铺好的样子一直算到站起来，头发离了床再还给弹簧骨。
- **翻身**每一刻都照那一刻的头和枕头重新铺，再把头尾和前后两种睡姿接成一样的。
- 存的是每个结点比「整个跟着头走」多挪了多少，压成 128 个样子，一共 1.3 MB。

| 文件 | 做什么 |
| --- | --- |
| [bake.mjs](bake.mjs) | 入口：上床、看平板、起床和四趟翻身各用一个线程，算完接起来，压好写文件 |
| [scene.mjs](scene.mjs) | 用真模型把动作走一遍（和算枕头共用 [stage.mjs](../../../../motion/studio/pillow/build/stage.mjs)），记下头、手、身子、床面在哪，弹簧骨把头发摆成什么样 |
| [takes.mjs](takes.mjs) | 每一趟怎么算，哪一秒做什么 |
| [dress.mjs](dress.mjs) | 头发被什么挡住、往哪拉 |
| [cloak.mjs](cloak.mjs) | 每一列是一根会弯会拧的细杆，横着松松地牵着 |
| [spread.mjs](spread.mjs) | 躺稳时铺在枕头上的样子 |
| [bundle.mjs](bundle.mjs) | 两手拢成一束的样子 |
| [layers.mjs](layers.mjs)、[fit.mjs](fit.mjs) | 量站着时头发有几层厚，把弹簧骨摆的样子换成格子 |
| [squeeze.mjs](squeeze.mjs)、[turns.mjs](turns.mjs) | 压小；旋转的几样小算法 |

细杆的拉伸和弯扭两条约束移植自 [PositionBasedDynamics](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics) 里的 Cosserat 杆（[MIT 许可](LICENSE)）。它整个是 C++ 的，要另外编译，这里只用得到这两条，所以没有整个搬过来。

## 容易出错的地方

- **后脑勺鼓起来**。格子最上面两行必须正好跟着头走。量弹簧骨的样子时，只量比「跟着头走」多挪了多少，照位置量会把头顶顶歪，后脑勺高出一大截，用户否过。
- **贴着脖子的几绺从下巴旁边戳出来**。格子只记中间一层挪到哪，里面几层照离脖子多远匀着过渡，靠里到多近就算跟着头，由 [layers.mjs](layers.mjs) 的 `lining` 和 `closest` 定。躺着时中间一层搭到枕头外面去了，这个数大了，更靠里的几绺就弯过头，从脖子后面穿到脸前面。戳出来的多半在靠墙那一侧，从屋里看不见，要转到对面、床尾去看。
- **两边的几绺从小臂中间穿过去**。手是从两边伸到脖子后面的，拢成一束时两边要是绕到脖子前面，就和小臂交叉了，往后靠时还会扫过手肘。所以 [bundle.mjs](bundle.mjs) 只收细，不往前绕，整把头发都在手和小臂后面。
- **躺下不能顺着算**。头发从背后绕到枕头上沿，顺着算不是压在背底下，就是先拖到床沿外面，再一下翻到头顶，用户也否过。
- 拢头发、松手的几个时刻写在 `takes.mjs` 里，是照 `cradle.mjs` 和 [bed.mjs](../../../../motion/life/bed.mjs) 定的。动作改快改慢，这里要一起改。
- 头发一处不对，常常是手、被子或枕头不对。先看动作，再动这里的数。
