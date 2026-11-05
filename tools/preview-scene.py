# 用法：python3 tools/preview-scene.py [输出.png] [--each]   --each：每个锚点单独一张，只应用它自己的遮挡，拼成一张总览
# 把 scene.json 的锚点、遮挡、路线画在壁纸上看效果（人物用 assets/sprites-* 里的图）。需要 Pillow。
import json, os, sys
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'apps/widget/assets')
scene = json.load(open(os.path.join(A, 'room/scene.json')))
bg = Image.open(os.path.join(A, 'room', scene['image'])).convert('RGBA')
W, H = bg.size
def sprite(name):
    for d in ('sprites-room2', 'sprites-room', 'sprites-v2'):
        p = os.path.join(A, d, name + '.png')
        if os.path.exists(p): return Image.open(p).convert('RGBA')
    raise SystemExit('缺图：' + name)
def depth(y):
    d = scene['depth']; t = (y - d['floorFar']) / (d['floorNear'] - d['floorFar']); t = max(0, min(1, t))
    return d['far'] + (d['near'] - d['far']) * t
def render(names):
    out = bg.copy()
    for name in names:
        a = scene['anchors'][name]
        s = sprite(a['sprite'])
        h = a.get('heightPx') or scene['baseHeight'] * depth(a['y'])
        s = s.resize((int(h * s.width / s.height), int(h)))
        out.alpha_composite(s, (int(a['x'] - s.width / 2), int(a['y'] - s.height)))
    # 遮挡：把背景按多边形裁出来盖在人物上（只应用 over 里包含这些锚点或 * 的）
    for oc in scene['occluders']:
        if '*' not in oc['over'] and not any(n in oc['over'] for n in names): continue
        mask = Image.new('L', (W, H), 0); ImageDraw.Draw(mask).polygon([tuple(p) for p in oc['polygon']], fill=255)
        out.paste(bg, (0, 0), mask)
    return out
if '--each' in sys.argv:
    names = list(scene['anchors'])
    cols = 2; rows = (len(names) + 1) // 2; cw, ch = W // 2, H // 2
    sheet = Image.new('RGBA', (cols * cw, rows * ch))
    for i, n in enumerate(names):
        im = render([n]).resize((cw, ch)); ImageDraw.Draw(im).text((8, 8), n, fill=(255, 255, 0, 255))
        sheet.paste(im, ((i % cols) * cw, (i // cols) * ch))
    dst = [a for a in sys.argv[1:] if not a.startswith('--')]
    dst = dst[0] if dst else '/tmp/scene-each.png'
    sheet.save(dst); print(dst); raise SystemExit
out = render(list(scene['anchors']))
d = ImageDraw.Draw(out)
for oc in scene['occluders']:
    d.polygon([tuple(p) for p in oc['polygon']], outline=(255, 90, 90, 200))
d.line([tuple(p) for p in scene['walk']['corridor']], fill=(0, 255, 120, 220), width=3)
for k, pts in scene['walk']['spurs'].items(): d.line([tuple(p) for p in pts], fill=(0, 200, 255, 220), width=2)
d.polygon([tuple(p) for p in scene['ambient']['window']['polygon']], outline=(120, 200, 255, 200))
lp = scene['ambient']['lamp']; d.ellipse([lp['x'] - lp['radius'], lp['y'] - lp['radius'], lp['x'] + lp['radius'], lp['y'] + lp['radius']], outline=(255, 220, 120, 200))
for name, a in scene['anchors'].items(): d.text((a['x'] - 20, a['y'] + 4), name, fill=(255, 255, 0, 255))
dst = [a for a in sys.argv[1:] if not a.startswith('--')]
dst = dst[0] if dst else '/tmp/scene-preview.png'
out.save(dst); print(dst)
