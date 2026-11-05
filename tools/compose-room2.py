# 用法：python3 tools/compose-room2.py [输出.png] [--each]
# 按 assets/room2/scene2.json 把壳子 + 家具组件 + 人物拼出来看效果；--each 每个姿势一张拼成总览。需要 Pillow。
import json, os, sys
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'apps/widget/assets')
R = os.path.join(A, 'room2')
scene = json.load(open(os.path.join(R, 'scene2.json')))
shell = Image.open(os.path.join(R, scene['shell'])).convert('RGBA')
def load(name):
    for d in (R, os.path.join(A, 'sprites-room2'), os.path.join(A, 'sprites-room'), os.path.join(A, 'sprites-v2'), os.path.join(A, 'sprites-anim')):
        p = os.path.join(d, name + '.png')
        if os.path.exists(p): return Image.open(p).convert('RGBA')
    raise SystemExit('缺图：' + name)
def place(canvas, name, x, y, scale=1.0, height=None, flip=False):
    im = load(name)
    if height: scale = height / im.height
    im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))))
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    canvas.alpha_composite(im, (int(x - im.width / 2), int(y - im.height)))
    return (x - im.width / 2, y - im.height, x + im.width / 2, y)
def render(active=None):
    """active: 锚点名；该锚点的 component 用合成图替换，人物不再单独画"""
    out = shell.copy()
    anchor = scene['anchors'].get(active) if active else None
    items = []
    for c in scene['components']:
        img, scale = c['image'], c.get('scale', 1)
        if anchor and anchor.get('component') == c['name'] and anchor.get('composite'):
            img, scale = anchor['composite'], anchor.get('compositeScale', scale)
        key = -1e9 if c.get('flat') else c['y']   # 平铺的（地毯）永远垫底
        items.append((key, 'comp', img, c['x'], c['y'], scale))
    if anchor and not anchor.get('composite'):
        h = scene['baseHeight'] * depth(anchor['y'])
        items.append((anchor['y'], 'fish', anchor['sprite'], anchor['x'], anchor['y'], h))
    for y, kind, img, x, yy, s in sorted(items, key=lambda t: t[0]):  # 按脚底 y 排前后
        if kind == 'comp': place(out, img, x, yy, scale=s)
        else: place(out, img, x, yy, height=s)
    return out
def depth(y):
    d = scene['depth']; t = (y - d['floorFar']) / (d['floorNear'] - d['floorFar']); t = max(0, min(1, t))
    return d['far'] + (d['near'] - d['far']) * t
args = [a for a in sys.argv[1:] if not a.startswith('--')]
dst = args[0] if args else '/tmp/room2-preview.png'
if '--each' in sys.argv:
    names = [None] + list(scene['anchors'])
    W, H = shell.size; cols = 2; rows = (len(names) + 1) // 2; cw, ch = W // 2, H // 2
    sheet = Image.new('RGBA', (cols * cw, rows * ch))
    for i, n in enumerate(names):
        im = render(n).resize((cw, ch)); ImageDraw.Draw(im).text((8, 8), n or 'empty', fill=(255, 255, 0, 255))
        sheet.paste(im, ((i % cols) * cw, (i // cols) * ch))
    sheet.save(dst)
else:
    out = render(None); d = ImageDraw.Draw(out)
    d.line([tuple(p) for p in scene['walk']['corridor']], fill=(0, 255, 120, 220), width=3)
    for k, pts in scene['walk']['spurs'].items(): d.line([tuple(p) for p in pts], fill=(0, 200, 255, 220), width=2)
    for n, a in scene['anchors'].items(): d.ellipse([a['x'] - 6, a['y'] - 6, a['x'] + 6, a['y'] + 6], fill=(255, 80, 80, 255)); d.text((a['x'] + 8, a['y'] - 6), n, fill=(255, 255, 0, 255))
    out.save(dst)
print(dst)
