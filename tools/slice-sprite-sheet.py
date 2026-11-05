# 用法：python3 tools/slice-sprite-sheet.py <洋红底表情表.png> <输出目录> <名字,逗号分隔> [行数，默认 2]
# 洋红 chroma key → 软 alpha + 去色溢；每行按内容找列边界切；每格只留主体连通块；按内容 bbox 裁。需要 Pillow + numpy。
import sys, os, numpy as np
from PIL import Image
from collections import deque
src, outdir, names = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
NROWS = int(sys.argv[4]) if len(sys.argv) > 4 else 2
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
H, W, _ = im.shape
key = np.array([255, 0, 255], np.float32)
d = np.sqrt(((im - key) ** 2).sum(-1))
alpha = np.clip((d - 60) / 70, 0, 1)
rgb = im.copy()
m = (rgb[..., 0] + rgb[..., 2]) / 2
spill = np.clip(m - rgb[..., 1] - 25, 0, None)   # 比绿高出太多的就是洋红溢出
band = (alpha < 1) | (d < 200)
rgb[..., 0] -= spill * band * 0.9
rgb[..., 2] -= spill * band * 0.9
rgb = np.clip(rgb, 0, 255)
out = np.dstack([rgb, alpha * 255]).astype(np.uint8)
os.makedirs(outdir, exist_ok=True)
# 按内容找每行的列边界：一行里哪些列有不透明像素
rows = [(H * r // NROWS, H * (r + 1) // NROWS) for r in range(NROWS)]
cells = []
for (y0, y1) in rows:
    col = (alpha[y0:y1] > 0.5).sum(0) > 0
    segs, x = [], 0
    while x < W:
        if col[x]:
            s = x
            while x < W and col[x]: x += 1
            if x - s > 40: segs.append((s, x))
        x += 1
    # 合并间距小于 30px 的段（手机、脚等被细缝隔开的部分）
    merged = []
    for s in segs:
        if merged and s[0] - merged[-1][1] < 30: merged[-1] = (merged[-1][0], s[1])
        else: merged.append(s)
    # 两格贴在一起（间隙 < 30px）时，把最宽的那段在内容最稀疏的列切开，直到数量对上
    per_row = len(names) // NROWS
    colsum = (alpha[y0:y1] > 0.5).sum(0)
    while len(merged) < per_row:
        i = max(range(len(merged)), key=lambda k: merged[k][1] - merged[k][0])
        s0, e0 = merged[i]
        lo, hi = s0 + (e0 - s0) // 5, e0 - (e0 - s0) // 5
        cut = min(range(lo, hi), key=lambda x: colsum[x])
        merged[i:i + 1] = [(s0, cut), (cut, e0)]
    cells += [(y0, y1, s, e) for (s, e) in merged]
assert len(cells) == len(names), (len(cells), cells)
def components(a):
    Hh, Ww = a.shape; lab = np.zeros((Hh, Ww), np.int32); k = 0; sizes = []
    for y0 in range(Hh):
        for x0 in range(Ww):
            if a[y0, x0] and lab[y0, x0] == 0:
                k += 1; q = deque([(y0, x0)]); lab[y0, x0] = k; s = 0
                while q:
                    y, x = q.popleft(); s += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < Hh and 0 <= xx < Ww and a[yy, xx] and lab[yy, xx] == 0: lab[yy, xx] = k; q.append((yy, xx))
                sizes.append(s)
    return lab, np.array(sizes)
for name, (y0, y1, x0, x1) in zip(names, cells):
    cell = out[y0:y1, x0:x1].copy()
    a = cell[..., 3] > 8
    lab, sizes = components(a)
    keep = np.zeros(len(sizes) + 1, bool); keep[1:] = sizes >= 0.10 * sizes.max()
    cell[~keep[lab], 3] = 0
    ys, xs = np.where(cell[..., 3] > 8)
    crop = cell[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    Image.fromarray(crop).save(f'{outdir}/{name}.png')
    print(name, crop.shape[1], crop.shape[0], 'cell x', x0, x1)
