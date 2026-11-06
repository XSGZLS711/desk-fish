#!/usr/bin/env python3
"""
从“底图 + 改过的整间房”里裁出合成图（房间 v2）。

用法：
  python3 tools/cut-composite.py <edited.png> <name> [--region x0,y0,x1,y1] [--out apps/widget/assets/room2]
  python3 tools/cut-composite.py --union bed bed-sit bed-sleep bed-phone   # 把几张合成图垫成同一尺寸并生成透明的空图

原理：合成图必须来自底图本身的改图（图生图：只加她、其余不动），这样空家具 = 底图，
切换时不会出现“又贴了一张床”的问题。脚本做的事：
  1. 把改图缩放/对齐到底图尺寸（相位相关求整体平移，平移 > 12px 视为改图失真，报错）；
  2. 逐像素差分（三通道最大差，先高斯模糊 2px），阈值分出“变了的区域”——她 + 被她压到/盖住的家具；
  3. 只保留落在 --region（宽松的家具范围）内的连通块，膨胀 6px、羽化 4px 作 alpha；
  4. 裁到 alpha 的包围盒，存 <name>.png 和 <name>.json（包围盒，底图坐标）。
--union 把同一件家具的几张合成图垫到共同包围盒，写出 <component>-empty.png（全透明，同尺寸），
并打印 scene2.json 里该组件该用的 x/y（底边中点）。
"""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

DEFAULT_OUT = os.path.join(os.path.dirname(__file__), '..', 'apps', 'widget', 'assets', 'room2')


def _bin(mask):
    return Image.fromarray((mask.astype(np.uint8)) * 255, 'L')


def dilate(mask, r):
    return np.asarray(_bin(mask).filter(ImageFilter.MaxFilter(2 * r + 1))) > 0


def erode(mask, r):
    return np.asarray(_bin(mask).filter(ImageFilter.MinFilter(2 * r + 1))) > 0


def opening(mask, r): return dilate(erode(mask, r), r)


def closing(mask, r): return erode(dilate(mask, r), r)


def components(mask):
    """连通块标号（4 邻域，扫描线 + 并查集，纯 numpy）。返回 labels（0 为背景）和块数。"""
    h, w = mask.shape
    labels = np.zeros((h, w), dtype=np.int32)
    parent = [0]
    nxt = 1
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for y in range(h):
        row = mask[y]
        up = labels[y - 1] if y else None
        cur = labels[y]
        left = 0
        for x in np.flatnonzero(row):
            l = cur[x - 1] if x and row[x - 1] else 0
            u = up[x] if up is not None and up[x] else 0
            if l and u:
                a, b = find(l), find(u)
                if a != b: parent[max(a, b)] = min(a, b)
                cur[x] = min(a, b)
            elif l or u:
                cur[x] = l or u
            else:
                parent.append(nxt); cur[x] = nxt; nxt += 1
    roots = np.array([find(i) for i in range(nxt)], dtype=np.int32)
    labels = roots[labels]
    uniq, inv = np.unique(labels, return_inverse=True)
    labels = inv.reshape(h, w)
    return labels, len(uniq) - 1


def fill_holes(mask):
    """填掉被包住的洞：背景 = 反掩码里碰到边框的连通块，其余反掩码都是洞。"""
    inv = ~mask
    labels, n = components(inv)
    if n == 0: return mask
    border = set(np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]])))
    border.discard(0)
    bg = np.isin(labels, list(border))
    return mask | (inv & ~bg)


def gaussian(mask_f, sigma):
    im = Image.fromarray((mask_f * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(sigma))
    return np.asarray(im, dtype=np.float32) / 255


def load_rgb(path, size=None):
    im = Image.open(path).convert('RGB')
    if size and im.size != size:
        im = im.resize(size, Image.LANCZOS)
    return im


def phase_shift(a, b):
    """b 相对 a 的整体平移 (dx, dy)，用相位相关。"""
    ga = np.asarray(a.convert('L'), dtype=np.float32)
    gb = np.asarray(b.convert('L'), dtype=np.float32)
    ga -= ga.mean(); gb -= gb.mean()
    fa = np.fft.rfft2(ga); fb = np.fft.rfft2(gb)
    cross = fa * np.conj(fb)
    cross /= np.abs(cross) + 1e-6
    corr = np.fft.irfft2(cross, s=ga.shape)
    y, x = np.unravel_index(np.argmax(corr), corr.shape)
    h, w = ga.shape
    if y > h // 2: y -= h
    if x > w // 2: x -= w
    return int(x), int(y)


def cut(edited_path, name, region, out_dir, threshold=20, grow=8, feather=4, min_area=3000, solidity=0.3):
    shell = load_rgb(os.path.join(out_dir, 'shell.png'))
    edited = load_rgb(edited_path, shell.size)
    # 只在家具范围内求平移：改图模型会有一点整体漂移，局部对齐比全图对齐准
    if region:
        rx0, ry0, rx1, ry1 = region
        dx, dy = phase_shift(shell.crop((rx0, ry0, rx1, ry1)), edited.crop((rx0, ry0, rx1, ry1)))
    else:
        dx, dy = phase_shift(shell, edited)
    if abs(dx) > 12 or abs(dy) > 12:
        sys.exit(f'{name}: 改图整体偏移 ({dx},{dy}) 太大，不像同一张底图改出来的，放弃')
    if dx or dy:
        edited = Image.fromarray(np.roll(np.asarray(edited), (dy, dx), axis=(0, 1)))
        print(f'{name}: 改图平移了 ({dx},{dy})，已对齐')

    a = np.asarray(shell.filter(ImageFilter.GaussianBlur(2)), dtype=np.int16)
    b = np.asarray(edited.filter(ImageFilter.GaussianBlur(2)), dtype=np.int16)
    diff = np.abs(a - b).max(axis=2)
    mask = diff > threshold
    # 宽松家具范围之外的差异一律不要（模型偶尔会顺手改窗户/画框）
    if region:
        x0, y0, x1, y1 = region
        box = np.zeros_like(mask); box[y0:y1, x0:x1] = True
        mask &= box
    # 她的轮廓线总会和底图不一样（底图那里是连续的床单），所以：低阈值取轮廓 → 闭运算 + 填洞得到实心的人 →
    # 按面积和实心度筛掉细长的错位条 → 再膨胀、羽化。
    mask = opening(mask, 1)
    labels, n = components(mask)
    if n == 0:
        sys.exit(f'{name}: 改图和底图没有差别（阈值 {threshold}）')
    sizes = np.bincount(labels.ravel())
    mask = np.isin(labels, [i for i in range(1, n + 1) if sizes[i] >= 150])
    mask = fill_holes(closing(mask, 8))
    labels, n = components(mask)
    sizes = np.bincount(labels.ravel())
    big = []
    for i in range(1, n + 1):
        if sizes[i] < min_area: continue
        if solidity > 0:
            ys, xs = np.where(labels == i)
            fill = sizes[i] / ((ys.max() - ys.min() + 1) * (xs.max() - xs.min() + 1))
            if fill < solidity: continue  # 细长的边缘错位条，不是她
        big.append(i)
    keep = np.isin(labels, big)
    if not keep.any():
        sys.exit(f'{name}: 差异块都太小（< {min_area} px）或都太细长')
    keep = dilate(keep, grow)
    alpha = gaussian(keep.astype(np.float32), feather)
    alpha = np.clip(alpha * 1.4, 0, 1)  # 羽化后把核心推回不透明

    ys, xs = np.where(alpha > 0.01)
    bbox = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]
    rgba = np.dstack([np.asarray(edited), (alpha * 255).astype(np.uint8)])
    crop = rgba[bbox[1]:bbox[3], bbox[0]:bbox[2]]
    Image.fromarray(crop, 'RGBA').save(os.path.join(out_dir, f'{name}.png'))
    with open(os.path.join(out_dir, f'{name}.json'), 'w') as f:
        json.dump({'bbox': bbox, 'source': os.path.basename(edited_path), 'changed_px': int(keep.sum())}, f)
    print(f'{name}: bbox={bbox} 变化像素={int(keep.sum())} 差异块={n}')
    return bbox


def union(component, names, out_dir):
    boxes = []
    for n in names:
        with open(os.path.join(out_dir, f'{n}.json')) as f:
            boxes.append(json.load(f)['bbox'])
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    w, h = x1 - x0, y1 - y0
    for n, b in zip(names, boxes):
        im = Image.open(os.path.join(out_dir, f'{n}.png')).convert('RGBA')
        canvas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        canvas.paste(im, (b[0] - x0, b[1] - y0))
        canvas.save(os.path.join(out_dir, f'{n}.png'))
        with open(os.path.join(out_dir, f'{n}.json'), 'w') as f:
            json.dump({'bbox': [x0, y0, x1, y1], 'own_bbox': b}, f)
    Image.new('RGBA', (w, h), (0, 0, 0, 0)).save(os.path.join(out_dir, f'{component}-empty.png'))
    with open(os.path.join(out_dir, f'{component}-empty.json'), 'w') as f:
        json.dump({'bbox': [x0, y0, x1, y1]}, f)
    print(f'{component}: 共同包围盒 {[x0, y0, x1, y1]}，scene2.json 组件 x={(x0 + x1) // 2} y={y1} scale=1')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('edited', nargs='?')
    ap.add_argument('name', nargs='?')
    ap.add_argument('--region', help='x0,y0,x1,y1 宽松家具范围（底图坐标）')
    ap.add_argument('--out', default=DEFAULT_OUT)
    ap.add_argument('--threshold', type=int, default=20)
    ap.add_argument('--min-area', type=int, default=3000, help='小于这个面积的差异块丢掉')
    ap.add_argument('--solidity', type=float, default=0.3, help='差异块面积/包围盒面积低于此值的丢掉（去细长错位条）')
    ap.add_argument('--union', nargs='+', metavar='NAME', help='<component> <composite...>')
    args = ap.parse_args()
    out = os.path.abspath(args.out)
    if args.union:
        union(args.union[0], args.union[1:], out)
        return
    if not args.edited or not args.name:
        ap.error('要 <edited.png> <name>')
    region = tuple(int(v) for v in args.region.split(',')) if args.region else None
    cut(args.edited, args.name, region, out, threshold=args.threshold, min_area=args.min_area, solidity=args.solidity)


if __name__ == '__main__':
    main()
