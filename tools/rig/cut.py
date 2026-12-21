#!/usr/bin/env python3
"""
把一张停留画面（assets/room2/poses/<名>.png）拆成「代码动画」要用的图层，配置在 assets/room2/rigs/<名>.json 的 cut 段：

- <名>.her.png：只有她（系统自带的主体分割认出来的那块，减去 cut.exclude 里手动划掉的多边形——停留画面四周那圈虚化的背景、
  她身下的床单穗子之类模型会连带圈进来的东西），边缘 1 像素羽化。和停留画面同样大小，贴在同一个 rect 上。
- <名>.closed.png：闭眼的那两块（cut.eyes 里每只眼一个椭圆），别处透明。眼睛那块先用脸颊的肤色盖掉，再画一条往下弯的睫毛线，
  外眼角那头粗、带一根小翘。房间页眨眼时把它叠在她身上、跟着头一起动。

用法：python3 tools/rig/cut.py bed [--preview 输出.png]
只在 macOS 上能跑（主体分割是系统自带的 Vision 模型，tools/clips/lib/subject-mask.swift，没编过会先用 swiftc 编）。
"""
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ASSETS = os.path.join(ROOT, 'apps', 'widget', 'assets', 'room2')
BIN = os.path.join(ROOT, 'tools', 'clips', 'work', 'bin', 'subject-mask')
SWIFT = os.path.join(ROOT, 'tools', 'clips', 'lib', 'subject-mask.swift')


def subject_mask(rgb):
    h, w, _ = rgb.shape
    if not os.path.exists(BIN) or os.path.getmtime(BIN) < os.path.getmtime(SWIFT):
        os.makedirs(os.path.dirname(BIN), exist_ok=True)
        subprocess.run(['swiftc', '-O', SWIFT, '-o', BIN], check=True)
    r = subprocess.run([BIN, str(w), str(h)], input=rgb.tobytes(), capture_output=True, check=True)
    lab = np.frombuffer(r.stdout, np.uint8).reshape(h, w)
    if lab.max() == 0:
        sys.exit('主体分割没认出她')
    # 停留画面里只有她一个主体；万一认出好几个，取最大的那个
    ids, counts = np.unique(lab[lab > 0], return_counts=True)
    return lab == ids[np.argmax(counts)]


def polygon_mask(size, polys):
    img = Image.new('L', size, 0)
    d = ImageDraw.Draw(img)
    for p in polys:
        d.polygon([tuple(v) for v in p], fill=255)
    return np.array(img) > 0


def closed_eyes(base, eyes, scale=4):
    """在 scale 倍分辨率上画，再缩回来（线条有抗锯齿）。"""
    w, h = base.size
    big = base.resize((w * scale, h * scale), Image.LANCZOS)
    out = Image.new('RGBA', big.size, (0, 0, 0, 0))
    src = np.array(base)
    for e in eyes:
        cx, cy, rx, ry = e['ellipse']
        skin = tuple(int(v) for v in src[e['skin'][1], e['skin'][0], :3])
        lash = tuple(int(v) for v in src[e['lash'][1], e['lash'][0], :3])
        # 肤色盖住整只眼（含上睫毛，椭圆放大 grow 像素）；只羽化透明度（颜色整片都是肤色，免得边上混进黑色一圈灰边）
        g = e.get('grow', 5)
        box = [(cx - rx - g) * scale, (cy - ry - g) * scale, (cx + rx + g) * scale, (cy + ry + g) * scale]
        alpha = Image.new('L', big.size, 0)
        ImageDraw.Draw(alpha).ellipse(box, fill=255)
        alpha = alpha.filter(ImageFilter.GaussianBlur(scale * 0.9))
        # 刘海垂到眼睛上的几缕头发不能盖掉：「偏蓝、不太黑」的像素里，和椭圆外面的头发连着的那些（虹膜也偏蓝，但被睫毛和眼白围着，连不出去）
        bh = np.array(big).astype(np.int16)
        r_, b_ = bh[:, :, 0], bh[:, :, 2]
        hairlike = ((b_ - r_ > e.get('hairBlue', 22)) & (r_ > e.get('hairMinR', 46)) & (r_ < 150)).astype(np.uint8) * 255
        hm = Image.fromarray(hairlike)
        x0, y0, x1, y1 = [int(v) for v in box]
        pad = 3 * scale
        for yy in range(max(0, y0 - pad), min(big.size[1], y1 + pad), 2):
            for xx in (max(0, x0 - pad), min(big.size[0] - 1, x1 + pad)):
                if hm.getpixel((xx, yy)) == 255:
                    ImageDraw.floodfill(hm, (xx, yy), 128)
        for xx in range(max(0, x0 - pad), min(big.size[0], x1 + pad), 2):
            for yy in (max(0, y0 - pad),):
                if hm.getpixel((xx, yy)) == 255:
                    ImageDraw.floodfill(hm, (xx, yy), 128)
        keep = (np.array(hm) == 128).astype(np.uint8) * 255
        keep_img = Image.fromarray(keep).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(scale * 0.4))
        av = np.array(alpha, np.float32) * (1 - np.array(keep_img, np.float32) / 255)
        patch = Image.new('RGBA', big.size, skin + (0,))
        patch.putalpha(Image.fromarray(av.astype(np.uint8)))
        # 睫毛线：从内眼角到外眼角往下弯的弧（闭眼时上眼皮落到眼睛下三分之一处）
        lid_y = cy + ry * e.get('lid', 0.35)
        sag = ry * e.get('sag', 0.45)
        outer = 1 if e.get('outer', 'right') == 'right' else -1
        pts = []
        n = 24
        tilt = math.radians(e.get('tilt', 0))  # 头歪着时眼睛线也跟着斜（度，顺时针为正）
        for i in range(n + 1):
            t = i / n
            x = cx - rx * 0.95 + 2 * rx * 0.95 * t
            y = lid_y + sag * math.sin(math.pi * t)
            x, y = cx + (x - cx) * math.cos(tilt) - (y - cy) * math.sin(tilt), cy + (x - cx) * math.sin(tilt) + (y - cy) * math.cos(tilt)
            pts.append((x * scale, y * scale))
        ld = ImageDraw.Draw(patch)
        thick = e.get('thick', 1.6)
        for i in range(n):
            t = i / n
            k = t if outer > 0 else 1 - t  # 外眼角那头粗
            ld.line([pts[i], pts[i + 1]], fill=lash + (255,), width=max(1, round(scale * thick * (0.55 + 0.75 * k))))
        # 外眼角的小翘
        ox, oy = pts[-1] if outer > 0 else pts[0]
        fx, fy = outer * rx * 0.28, -ry * 0.32
        fx, fy = fx * math.cos(tilt) - fy * math.sin(tilt), fx * math.sin(tilt) + fy * math.cos(tilt)
        ld.line([(ox, oy), (ox + scale * fx, oy + scale * fy)], fill=lash + (255,), width=round(scale * thick * 0.9))
        out.alpha_composite(patch)
    return out.resize((w, h), Image.LANCZOS)


def main():
    name = sys.argv[1]
    rig_path = os.path.join(ASSETS, 'rigs', f'{name}.json')
    rig = json.load(open(rig_path))
    cut = rig['cut']
    pose = Image.open(os.path.join(ASSETS, rig['pose'] + '.png')).convert('RGBA')
    x, y, w, h = rig['rect']
    shell = Image.open(os.path.join(ASSETS, 'shell.png')).convert('RGBA')
    over = shell.crop((x, y, x + w, y + h))
    over.alpha_composite(pose)
    mask = subject_mask(np.array(over.convert('RGB')))
    mask &= ~polygon_mask(pose.size, cut.get('exclude', []))
    mask |= polygon_mask(pose.size, cut.get('include', []))
    # 只留最大的连通块里那些（去掉划掉以后剩下的碎渣）：用 PIL 的形态学近似——先关后开各 1 像素
    m = Image.fromarray((mask * 255).astype(np.uint8))
    m = m.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
    m = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    m = m.filter(ImageFilter.GaussianBlur(0.7))
    a = np.array(pose)
    a[:, :, 3] = (a[:, :, 3].astype(np.float32) * np.array(m, np.float32) / 255).astype(np.uint8)
    her = Image.fromarray(a)
    her.save(os.path.join(ASSETS, 'rigs', f'{name}.her.png'), optimize=True)
    # 底片上挖掉的洞比她大一圈（hole 像素）：停留画面里她边上那圈半透明的、混着她颜色的像素也得挖掉，不然她一动，原地留一道她的轮廓
    grow = cut.get('hole', 4)
    hole = m.filter(ImageFilter.MaxFilter(grow * 2 + 1)).filter(ImageFilter.GaussianBlur(grow * 0.5))
    Image.merge('RGBA', (hole, hole, hole, hole)).save(os.path.join(ASSETS, 'rigs', f'{name}.hole.png'), optimize=True)
    # 挡在她前面的东西（书桌前的椅背）：姿势图里这块多边形中「像它」的像素单独存一层，画在她上面、不跟着动；
    # 有灯灭版姿势图的再从灯灭版切一张 .front-off.png
    if cut.get('front'):
        fr = cut['front']
        region = polygon_mask(pose.size, [fr['poly']])
        sources = [('front', pose)]
        if rig.get('off'):
            sources.append(('front-off', Image.open(os.path.join(ASSETS, rig['off'] + '.png')).convert('RGBA')))
        base = np.array(pose).astype(np.int16)
        warm = (base[:, :, 0] - base[:, :, 2] > fr.get('warm', 20)) & (base[:, :, 3] > 0)
        fm = Image.fromarray(((region & warm) * 255).astype(np.uint8))
        fm = fm.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(0.6))
        fa = np.array(fm, np.float32) / 255
        for suffix, src_img in sources:
            arr = np.array(src_img)
            arr[:, :, 3] = (arr[:, :, 3].astype(np.float32) * fa).astype(np.uint8)
            Image.fromarray(arr).save(os.path.join(ASSETS, 'rigs', f'{name}.{suffix}.png'), optimize=True)
    if cut.get('eyes'):
        closed = closed_eyes(her, cut['eyes'])
        closed.save(os.path.join(ASSETS, 'rigs', f'{name}.closed.png'), optimize=True)
    if '--preview' in sys.argv:
        out = sys.argv[sys.argv.index('--preview') + 1]
        bg = Image.new('RGBA', her.size, (255, 0, 255, 255))
        bg.alpha_composite(her)
        if cut.get('eyes'):
            bg2 = bg.copy()
            bg2.alpha_composite(closed)
            both = Image.new('RGBA', (w * 2, h))
            both.paste(bg, (0, 0))
            both.paste(bg2, (w, 0))
            bg = both
        bg.save(out)
    print(f'{name}: 她占 {(np.array(m) > 128).mean():.1%}')


if __name__ == '__main__':
    main()
