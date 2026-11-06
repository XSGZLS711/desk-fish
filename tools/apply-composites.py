#!/usr/bin/env python3
"""
把 tools/cut-composite.py 产出的包围盒写进 scene2.json（房间 v2）。

用法：python3 tools/apply-composites.py [apps/widget/assets/room2/scene2.json]

规则：空家具图是全透明的（底图自己就是空家具），组件 x/y 取共同包围盒的底边中点、scale=1；
带 composite 的锚点 compositeScale=1，x/y 与组件相同（合成图和空图同尺寸同位置，直接淡入淡出）。
"""
import json
import os
import sys

p = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'apps', 'widget', 'assets', 'room2', 'scene2.json')
p = os.path.abspath(p)
d = os.path.dirname(p)
scene = json.load(open(p, encoding='utf-8'))
for c in scene['components']:
    meta = os.path.join(d, f'{c["image"]}.json')
    if not os.path.exists(meta):
        print(f'跳过 {c["name"]}：没有 {os.path.basename(meta)}')
        continue
    x0, y0, x1, y1 = json.load(open(meta))['bbox']
    c['x'] = (x0 + x1) // 2
    c['y'] = y1
    c['scale'] = 1
    for name, a in scene['anchors'].items():
        if a.get('component') == c['name'] and a.get('composite'):
            a['x'] = c['x']; a['y'] = c['y']; a['compositeScale'] = 1
    print(f'{c["name"]}: x={c["x"]} y={c["y"]} bbox={[x0, y0, x1, y1]}')
json.dump(scene, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(p, 'a', encoding='utf-8').write('\n')
print('写入', p)
