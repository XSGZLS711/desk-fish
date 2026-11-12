#!/usr/bin/env python3
"""
把一段灯亮时导入的透明片子（她坐在书桌前 / 从书桌起身）算成灯灭版：片子里和「灯亮的停留画面」一样的地方
（她身边那圈桌面、椅子）换成「灯灭的停留画面」的颜色；和停留画面不一样、但一看就是被台灯照暖的木头
（片子里桌沿、椅子和停留画面差一点的地方，拉开的椅子）按木头的比例压暗；其余的（她在动的手、头发）不动。
不重新抠像、不动透明通道，所以只适合她大体不挪位置的片子；整段走动的要重新生成 / 重新导入（kf-import --lamp off）。

用法：
  python3 tools/clips/relight.py <灯亮版.webm> <输出.webm> --rect x,y,w,h --lit <灯亮停留画面.png> --off <灯灭停留画面.png>
      [--toggle-ms 1350 --dir off-on|on-off]   # 按灯的片：那一刻前后各是一种样子，中间 300 毫秒渐变
  rect 是片子在舞台上的位置（scene2.json 里那段片子的 rect）；两张停留画面都是整个舞台那么大。
"""
import argparse
import subprocess
import sys

import numpy as np
from PIL import Image

SAME = 16      # 和灯亮停留画面差这么多以内：算没动，整个换成灯灭的颜色
MOVED = 40     # 差到这么多：算她在动，不换
FADE_MS = 300  # 按灯那一刻的渐变，和房间页 --lamp-fade 一样长
WARM = (0.45, 0.55)  # (红 − 蓝) / 红 到这个范围：从「不算被灯照暖的木头」到「算」（她的皮肤约 0.2~0.35，照暖的木头 0.55 以上）
WARM_MIN = 30        # 红比蓝至少多这么多才算暖（太暗的不算）
WOOD_GAIN = (0.49, 0.675, 1.13)  # 照暖的木头灯灭后红绿蓝各剩多少（灯灭 / 灯亮两张停留画面里木头的中位数比）


def box_blur(a, r):
    """a: H×W 浮点；半径 r 的方框模糊（边上按边缘值补）。"""
    if r <= 0:
        return a
    k = 2 * r + 1
    p = np.pad(a, r, mode='edge')
    c = np.cumsum(np.cumsum(p, axis=0), axis=1)
    c = np.pad(c, ((1, 0), (1, 0)))
    h, w = a.shape
    return (c[k:k + h, k:k + w] - c[:h, k:k + w] - c[k:k + h, :w] + c[:h, :w]) / (k * k)


def weight(frame_rgb, lit_rgb):
    """这一帧每个像素换多少（0..1）：和灯亮停留画面越像换得越多。"""
    d = np.abs(frame_rgb - lit_rgb).max(axis=2)
    d = box_blur(d, 1)
    return np.clip((MOVED - d) / (MOVED - SAME), 0.0, 1.0)


def warm_wood(frame_rgb):
    """这一帧每个像素有多像「被台灯照暖的木头」（0..1）。"""
    r, b = frame_rgb[..., 0], frame_rgb[..., 2]
    ratio = (r - b) / np.maximum(r, 1.0)
    return np.clip((ratio - WARM[0]) / (WARM[1] - WARM[0]), 0.0, 1.0) * (r - b > WARM_MIN)


def relit(rgb, lit, delta, k):
    """一帧（H×W×3 浮点）按灯灭的程度 k 换颜色。"""
    same = weight(rgb, lit)
    warm = warm_wood(rgb) * (1.0 - same)
    gain = np.asarray(WOOD_GAIN, dtype=np.float32)
    return rgb + delta * (same * k)[..., None] + (rgb * gain - rgb) * (warm * k)[..., None]


def lamp_k(i, fps, toggle_ms, direction):
    """第 i 帧灯灭的程度（0 = 灯亮的样子，1 = 灯灭的样子）。"""
    if toggle_ms is None:
        return 1.0
    t = (i * 1000.0 / fps - toggle_ms) / FADE_MS
    after = min(1.0, max(0.0, t))  # 0 = 还没按，1 = 按完了
    return 1.0 - after if direction == 'off-on' else after


def probe(path):
    out = subprocess.run(
        ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', path],
        check=True, capture_output=True, text=True).stdout.strip().split(',')
    num, den = out[2].split('/')
    return int(out[0]), int(out[1]), float(num) / float(den)


def main(argv=None):
    ap = argparse.ArgumentParser(description='把灯亮版的书桌片子算成灯灭版')
    ap.add_argument('src')
    ap.add_argument('out')
    ap.add_argument('--rect', required=True, help='片子在舞台上的位置 x,y,w,h')
    ap.add_argument('--lit', required=True, help='灯亮的停留画面（整个舞台）')
    ap.add_argument('--off', required=True, help='灯灭的停留画面（整个舞台）')
    ap.add_argument('--toggle-ms', type=float, default=None, help='按灯的那一刻（毫秒）')
    ap.add_argument('--dir', choices=['off-on', 'on-off'], default='off-on', help='按灯的片：先灭后亮 / 先亮后灭')
    ap.add_argument('--crf', type=int, default=30)
    a = ap.parse_args(argv)

    x, y, w, h = (int(v) for v in a.rect.split(','))
    cw, ch, fps = probe(a.src)
    if (cw, ch) != (w, h):
        sys.exit(f'片子是 {cw}×{ch}，rect 给的是 {w}×{h}，对不上')
    lit = np.asarray(Image.open(a.lit).convert('RGB'), dtype=np.float32)[y:y + h, x:x + w]
    off = np.asarray(Image.open(a.off).convert('RGB'), dtype=np.float32)[y:y + h, x:x + w]
    if lit.shape != (h, w, 3) or off.shape != (h, w, 3):
        sys.exit('rect 超出了停留画面')
    delta = off - lit

    dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', a.src, '-an', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], stdout=subprocess.PIPE)
    fmt = 'yuva420p'
    enc = subprocess.Popen([
        'ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-framerate', f'{fps:g}', '-i', '-',
        '-vf', f'scale=out_color_matrix=bt709:out_range=tv,format={fmt},setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709:range=tv',
        '-c:v', 'libvpx-vp9', '-pix_fmt', fmt, '-crf', str(a.crf), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2',
        '-auto-alt-ref', '0', '-metadata:s:v:0', 'alpha_mode=1', '-an', '-f', 'webm', a.out,
    ], stdin=subprocess.PIPE)
    n = 0
    size = w * h * 4
    while True:
        buf = dec.stdout.read(size)
        if len(buf) < size:
            break
        f = np.frombuffer(buf, np.uint8).reshape(h, w, 4)
        rgb = f[..., :3].astype(np.float32)
        k = lamp_k(n, fps, a.toggle_ms, a.dir)
        if k > 0:
            rgb = relit(rgb, lit, delta, k)
        out = np.empty_like(f)
        out[..., :3] = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
        out[..., 3] = f[..., 3]
        enc.stdin.write(out.tobytes())
        n += 1
    enc.stdin.close()
    if dec.wait() != 0 or enc.wait() != 0:
        sys.exit('ffmpeg 出错了')
    print(f'{a.out}：{n} 帧、{w}×{h}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
