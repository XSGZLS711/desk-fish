"""把即梦生成的「房间 + 她」候选图做成停留画面：对齐到空房间，只按她的轮廓抠出来（外扩一点、边缘羽化），其余全用空房间原图。
用法：python3 keyframe.py <空房间.png> <候选.png> <输出.png> <roi x1,y1,x2,y2> [阈值] [外扩像素] [小块保留比例 0.15]
"""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

shell_path, cand_path, out_path, roi_s = sys.argv[1:5]
thr = float(sys.argv[5]) if len(sys.argv) > 5 else 34
grow = int(sys.argv[6]) if len(sys.argv) > 6 else 8
keep_frac = float(sys.argv[7]) if len(sys.argv) > 7 else 0.15
x1, y1, x2, y2 = [int(v) for v in roi_s.split(',')]

S_img = Image.open(shell_path).convert('RGB')
W, H = S_img.size
C_img = Image.open(cand_path).convert('RGB').resize((W, H), Image.LANCZOS)
S = np.asarray(S_img).astype(np.float32)
C = np.asarray(C_img).astype(np.float32)

# 1. 平移对齐（相位相关，只用 ROI 外面的区域，避开她）
def gray(a):
    return a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
gs, gc = gray(S), gray(C)
w = np.ones_like(gs)
w[y1:y2, x1:x2] = 0
Fs = np.fft.fft2((gs - gs.mean()) * w)
Fc = np.fft.fft2((gc - gc.mean()) * w)
R = Fs * np.conj(Fc)
R /= np.abs(R) + 1e-9
r = np.fft.ifft2(R).real
py, px = np.unravel_index(np.argmax(r), r.shape)
dy = py if py < H // 2 else py - H
dx = px if px < W // 2 else px - W
C_img = C_img.transform((W, H), Image.AFFINE, (1, 0, -dx, 0, 1, -dy), resample=Image.BICUBIC)
C = np.asarray(C_img).astype(np.float32)
print(f'对齐平移：dx={dx} dy={dy}')

# 2. 差异 → 她的轮廓（只在 ROI 里找，最大连通块）
D = np.abs(C - S).mean(axis=2)
D = np.asarray(Image.fromarray(np.clip(D, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))).astype(np.float32)
m = np.zeros((H, W), bool)
m[y1:y2, x1:x2] = D[y1:y2, x1:x2] > thr
# 先闭运算把她身上的细缝连起来
mi = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(7))
m = np.asarray(mi) > 127
# 最大连通块（降采样 2 倍做 BFS）
small = m[::2, ::2]
h2, w2 = small.shape
lab = np.zeros(small.shape, np.int32)
best, best_n, cur = 0, 0, 0
sizes = {}
for sy in range(h2):
    for sx in range(w2):
        if small[sy, sx] and not lab[sy, sx]:
            cur += 1
            q = deque([(sy, sx)]); lab[sy, sx] = cur; n = 0
            while q:
                yy, xx = q.popleft(); n += 1
                for ny, nx in ((yy + 1, xx), (yy - 1, xx), (yy, xx + 1), (yy, xx - 1)):
                    if 0 <= ny < h2 and 0 <= nx < w2 and small[ny, nx] and not lab[ny, nx]:
                        lab[ny, nx] = cur; q.append((ny, nx))
            sizes[cur] = n
            if n > best_n:
                best, best_n = cur, n
# 最大块之外，够大的块也留下（头发和身子之间常有一段跟地板颜色接近，会断开）
keep_ids = [i for i, n in sizes.items() if n >= best_n * keep_frac]
keep = np.isin(lab, keep_ids)
print(f'连通块：留下 {len(keep_ids)} 块（最大 {best_n * 4} 像素）')
# 填洞：从边界往里灌，灌不到的空洞算她身上
inv = ~keep
seen = np.zeros(inv.shape, bool)
q = deque()
for yy in range(h2):
    for xx in (0, w2 - 1):
        if inv[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; q.append((yy, xx))
for xx in range(w2):
    for yy in (0, h2 - 1):
        if inv[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; q.append((yy, xx))
while q:
    yy, xx = q.popleft()
    for ny, nx in ((yy + 1, xx), (yy - 1, xx), (yy, xx + 1), (yy, xx - 1)):
        if 0 <= ny < h2 and 0 <= nx < w2 and inv[ny, nx] and not seen[ny, nx]:
            seen[ny, nx] = True; q.append((ny, nx))
keep = keep | (inv & ~seen)
mask = Image.fromarray((keep * 255).astype(np.uint8)).resize((W, H), Image.NEAREST)
mask = mask.filter(ImageFilter.MaxFilter(grow * 2 + 1 if grow * 2 + 1 <= 31 else 31)).filter(ImageFilter.GaussianBlur(grow * 0.8))
a = np.asarray(mask).astype(np.float32)[..., None] / 255.0
out = S * (1 - a) + C * a
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(out_path)
mask.save(out_path.replace('.png', '-mask.png'))
ys, xs = np.nonzero(np.asarray(mask) > 8)
print(f'她的轮廓：({xs.min()}, {ys.min()}) - ({xs.max()}, {ys.max()})，占画面 {(np.asarray(mask) > 8).mean() * 100:.1f}%')
