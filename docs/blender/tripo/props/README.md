# 啾啾的手机和小电脑

> 本页部分素材存放在私有仓库。请先按[资源说明](../../../ASSETS.md)在本地还原，再打开关联文件。

2026-12-16。用户要求新道具先用 Tripo AI 生成，再在 Blender（三维制作软件）里精修。手机和小电脑用工作区已有额度，在 Tripo Studio 的私有项目里以文字生成 H3.5 分件模型。每件 75 积分，共 150。没有上传角色或项目文件，没有充值或公开发布。原始下载各约 112 MiB，保留在本机下载目录。桌面只加载下列精简文件。

| 场景 | 原稿和精修 | 桌边使用 |
| --- | --- | --- |
| 12 收信、13 回复 | 手机原稿 · [phone.py](phone.py) · [phone.glb](phone.glb) | 69 件里有两台手机。取带三摄和鱼徽的一台，去碎屑，保留侧键、闪光灯。18,388 个三角面、7 种颜色。握持区宽 0.62，高 1.10，厚 0.092。屏幕在局部 Z 轴负向，机背朝观众。 |
| 14 查资料 | 小电脑原稿 · [laptop.py](laptop.py) · [laptop.glb](laptop.glb) | 41 件里去掉底座内的小碎片。键帽保留分色，拆成 Deck（底座）和 Lid（屏盖），以盖轴为原点。21,486 个三角面、11 种颜色。贴花复用平板的鲸鱼徽记。 |

尺寸是模型局部单位。[设备动作](../../../../apps/widget/desktop3d/devices.mjs)把腕部定位在道具上，[坐姿](../../../../apps/widget/desktop3d/pose.mjs)处理指节和裙摆。手势见[姿势库](../gestures/README.md)，用[设备测试](../../../../apps/widget/test/desktop3d-devices.test.mjs)复测拇指、键盘、触控板、合盖和交接。

## Blender 启动异常

本机是 Apple M4、macOS 27.2.1，Blender 5.2.0 LTS，构建标识 `fbe6228777e7`。这次 **04:12 的后台进程在启动检测 Metal（苹果图形接口）时崩溃**。最可能的触发条件是受限进程取不到默认图形设备。这一判断只针对能对上堆栈的这次退出。

- 本机的 `~/Library/Logs/DiagnosticReports/Blender-2026-12-16-041239.ips` 记录从 04:12:37.641 启动到 04:12:38.201 退出，SIGSEGV（无效内存访问），退出码 139。对应的 `$TMPDIR/blender.crash.txt` 显示 `WM_init → wm_homefile_read_ex → GPU_backend_type_selection_detect → MTLBackend::metal_is_supported → supports_barycentric_whitelist → _platform_strstr`。Python 调用栈空，尚未执行模型处理脚本。此临时文件可能被以后崩溃覆盖。
- 相同的 Swift 检测在受限环境返回 `Metal device count 0 default nil`，本机正常环境返回 `Metal device count 1 default Apple M4`。相同的精简电脑脚本在能识别显卡时两次正常导出并以 0 退出。单独查询版本也会出现缓存行警告，但成功返回。仅凭这条警告无法判断崩溃原因。
- Blender 官方缺陷库有[受限进程同栈报告 #163296](https://projects.blender.org/blender/blender/issues/163296)和[另一台 Apple Silicon 机器的后台启动报告 #166275](https://projects.blender.org/blender/blender/issues/166275)。它们提供相似案例。本次没有调试二进制内部的具体指针，也没有证据把更早的两份退出报告或交互窗口异常一并归因于它。

## 本地重建

在工程根目录执行。生成文件会覆盖本目录对应的精简版，下载的原件只读。Mac 上的 [background.sh](../background.sh) 先用 Swift 查询当前进程能否取得默认设备。这组脚本使用 Blender 自带的 glTF（通用三维交换格式）导入导出、Decimate（减面）和 Pose Library（姿势库），没有更改用户偏好或启用第三方插件。

```sh
folder=docs/blender/tripo
sh "$folder/background.sh" --python "$folder/props/phone.py" -- "$HOME/Downloads/jiujiu-phone-tripo-h35.glb"
sh "$folder/background.sh" --python "$folder/props/laptop.py" -- "$HOME/Downloads/jiujiu-laptop-tripo-h35.glb"
```

在看不到设备的环境中，实测启动检查以 2 退出，未运行 Blender。正常环境中复测得到 `Metal · Apple M4`、`Blender 5.2.0 LTS pose_library`、`Pose assets 30`、`Blender quit`，退出码 0。这项保护只用于上述离线重建入口，桌面播放不需要 Swift 或 Blender。
