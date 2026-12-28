# 灯塔岛的菜地

## 去菜地

点房间右上角「岛外」旁的「菜地」，或按 G。第一次去才载入菜箱和作物。看到「菜地模型没载入」时可以点「重试」，也可以先回屋。啾啾留在屋里，写译稿、回信照常进行。

1. 点空箱，选一种种子。刚种下是干土，再点一次浇水。三只菜箱可以种不同的菜。
2. 点正在长的菜看生长进度和还需要的湿土时间。土干了，点箱子就会提壶浇水。干土只让菜停长、稍微低下叶子，多久没来都不会枯死。
3. 熟了会轻轻晃动，点一下就收。「收成」里能看累计收获次数和第一次收成的本地日期。想提前换种，点「铲掉」再点「确认铲掉」。选「保留」或按 Esc 可以取消。

下方 1、2、3 号按钮和点画面里的箱子是同一套操作。键盘用 Tab 或 Shift+Tab 选按钮，回车或空格按下。拖动画面或用方向键绕看，滚轮、双指或加减键缩放，拉远到「岛外」。从菜地按 G、I、0 或点「复位」回屋。

## 需要多久

| 作物 | 首次成熟所需湿土时间 | 收获后 |
| --- | ---: | --- |
| 白萝卜 | 4 小时 | 空箱 |
| 卷心菜、胡萝卜 | 8 小时 | 空箱 |
| 草莓 | 16 小时 | 保留植株和余水，再长 8 小时 |
| 番茄 | 24 小时 | 保留植株和余水，再长 8 小时 |
| 玉米 | 36 小时 | 空箱 |
| 南瓜 | 48 小时 | 空箱 |

一次浇水可湿 12 小时。关掉应用也按时间戳计算。例如南瓜浇一次水，三天后再开会长满 12 小时，还需要 36 小时。种一箱白萝卜只需浇一次水。挂件读到真实作息里的降雨时给三箱浇水，连续下雨时，余水不足 11 小时再续。关机期间的降雨无法确认，不补算。手选「听雨」只换光景。

变熟时桌面和房间共用一句提醒。她在睡觉、忙碌或离线时先等一等，几箱一起熟会合并说。已经收掉的菜不会再报喜。

## 规则和存档

- [garden.mjs](../apps/widget/lib/garden.mjs) 的 `CROPS` 里，`hours` 控制首次成熟，`again` 控制再次结果。浇水时长改 `WATER_MS`。阶段由 `bedInfo` 按进度分为刚播种、菜苗、半大和成熟，分界是 10%、50%、100%。
- `settle(state, now)` 只累计湿润区间内的毫秒。回拨不超过 24 小时，等原来的时刻追上再长。更大回拨保留已长时间，把结算点和剩余湿润时间平移到现在。`futureAt` 记录撤销的未来读数。首次收成按点击采收时的本地日期记录。
- 在同一次运行中，主进程和页面可以给 `settle` 传第三个参数，即单调时钟测得的间隔。它只用来识别突然调回旧读数的操作。关掉再开时，两个日期无法区分离线经过了三天和关机期间人为拨快三天，按实际离线处理。
- [garden-store.mjs](../apps/widget/lib/garden-store.mjs) 管理 `DESK_FISH_HOME/garden.json`，默认目录是 `~/.desk-fish`。文件独立于 `widget.json`。主进程独占写入，房间只发种、浇、收、确认铲除四种动作。正常运行只在动作成功、报喜、土干和降雨浇水时落盘。遇到校时导致剩余水分平移，或回拨后重启会丢失已长进度时，另存一次校时结果。页面收到快照后也用同一个 `settle` 更新显示。
- 写入时先在同一目录写完临时文件再改名。解析失败会把原文留在 `garden.json.bad-…`，从空地开始。旧格式或局部损坏先留底，再保留还能认出的作物和收成。更高版本或没有读取权限时拒绝覆盖。遇到此类问题先保留原件及留底文件。
- 截图、演示和冒烟模式都只用内存。单页样屋也只用内存，刷新即重来。菜地操作不会上报给互动桥。

## 调整画面

[layout.mjs](../prototypes/lighthouse/layout.mjs) 的 `garden` 记录各箱的方位角、半径与木箱竖向缩放。[terrain.mjs](../prototypes/lighthouse/garden/terrain.mjs) 从岛岩网格向下投射取高度，把碰到箱子的灌木整块拿掉，原件保持不变。换岛面或改落点后要复查 [view.mjs](../prototypes/lighthouse/garden/view.mjs) 的投影边界、土面和叶尖。每箱株数和间距在 [crops.mjs](../prototypes/lighthouse/garden/crops.mjs)，水壶的原位、飞行和水珠分别见 [scene.mjs](../prototypes/lighthouse/garden/scene.mjs) 与 [watering.mjs](../prototypes/lighthouse/garden/watering.mjs)。

收下的菜飞进收菜篮、铲掉的沉进土里，在 [leaving.mjs](../prototypes/lighthouse/garden/leaving.mjs)，篮里只摆最近一次收的三棵，重开就空。番茄和草莓的植株不拔，另用小红果飞出去。干土、湿土的深浅和没熟果子的青色在 `crops.mjs` 的着色里调。碰到菜箱的灌木按整块拿掉，只切一半会露出空心的断面。

## 在仓库根目录检查

需要 Node 22 以上。真模型测试和单页还需要已还原的房间、角色及十三件菜地素材。单页构建逐件核对菜地同名 JSON 中的 `glbSHA256`。原屋分区默认优先用同名摘要，只还原运行文件时允许用仓库清单里对应的摘要。构建物内含私有素材，只在本机使用。

```sh
node --test apps/widget/test/garden*.test.mjs apps/widget/test/edition.test.mjs prototypes/lighthouse/garden.test.mjs
node --test prototypes/lighthouse/evidence/garden*.test.mjs
npm run check
npm test
mkdir -p out
node prototypes/lighthouse/build.mjs --out=out/garden.html
node prototypes/lighthouse/build.mjs --trial --out=out/garden-trial.html
```

打开 `out/garden-trial.html`，等画室出现后在开发者控制台运行下面的片段。三个箱号从 0 开始，进度为 0 到 1，最后一项为是否湿润。可用品种名为 `daikon`、`cabbage`、`carrot`、`strawberry`、`tomato`、`corn`、`pumpkin`，传 `null` 清空。普通单页没有这个入口。

```js
const s = globalThis.__studio
const g = s.garden
s.go('garden')
if (!await g.ready()) throw Error('菜地未载入')
g.set(0, 'carrot', 0, false)
g.setBed(1, { crop: 'tomato', progress: .65, wet: true })
g.set(2, 'corn', 1, true)
s.advance(3, 30)
const centers = g.positions()     // 三个土面中心的世界坐标，单位米
centers.map(p => s.screen(...p))   // 对应画布上的像素坐标
g.water(0)
s.advance(1.65, 60)                // 壶已倾斜，水珠正在下落
```

用 `s.advance(3, 60)` 看壶回到原处，`s.resume()` 继续实时画面。`g.state()` 返回内存快照。`advance` 推进画面动作，生长仍看真实时间。拍阶段对照图直接用 `g.set`。还可依次用 `s.action('sunset')`、`s.action('night')`、`s.action('rain')`，每次切换后推进 2 秒再看光照。
