"""做灯塔房间里她的头发，写出 studio/models/hair.glb 和同名的说明。

    python3 bake.py [输出.glb]

背后是新做的半扎，两侧留用人物原来的头发，人物模型本身不动。要装什么、想改哪里，看 README。
"""
import base64
import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parents[4]
sys.path.append(str(REPO / 'docs/blender/tripo/hands/build'))

import glb
import halfup
from bones import ANGLES, BACK, JOINTS, Bones
from head import Head, bearing, smooth, unit
from mesh import Shade, thin
from sides import comb, sides

ACTOR = REPO / 'docs/blender/tripo/standing/jiujiu-h35.glb'
OUTPUT = HERE.parents[2] / 'studio/models/hair.glb'
# 拟合头壳用的旧头发，和挡住头发的脸、身子、衣服。编号是人物模型里原来的。
SCALP = ('00', '01', '04', '03', '07', '27')
BODY = ('03', '07', '额发', '09', '13', '18', '16', '17', '19', '21', '25', '33', '34')
PEARL = (.90, .90, .97, 1.)     # 和发带同色的珍珠白


def arranged():
    """画室里整理好的人物网格，不带新头发。"""
    with tempfile.TemporaryDirectory() as folder:
        path = pathlib.Path(folder) / 'old.json'
        subprocess.run(['node', HERE / 'old.mjs', path], cwd=REPO, check=True)
        meshes = json.loads(path.read_text())
    read = lambda text, kind='<f4': np.frombuffer(base64.b64decode(text), kind)
    pieces = {}
    for name, m in meshes.items():
        p = read(m['position']).reshape(-1, 3)
        pieces[name[:2]] = dict(p=p.astype(float), n=read(m['normal']).reshape(-1, 3).astype(float),
                                f=read(m['index'], '<u4').reshape(-1, 3).astype(np.int64),
                                c=read(m['color']).reshape(len(p), -1).astype(float) if 'color' in m else None)
    return pieces


class Actor:
    """人物模型里直接读的几样：没整理过的网格，和头那一节静止矩阵的逆。"""

    def __init__(self):
        self.doc, self.binary = glb.read(ACTOR)

    def piece(self, number):
        node = next(n for n in self.doc['nodes'] if 'mesh' in n and n['name'].startswith(number))
        part = self.doc['meshes'][node['mesh']]['primitives'][0]
        read = lambda k: glb.array(self.doc, self.binary, k)
        return read(part['attributes']['POSITION']), read(part['attributes']['NORMAL']), read(part['indices'])

    def head(self):
        skin = self.doc['skins'][0]
        names = [self.doc['nodes'][i]['name'] for i in skin['joints']]
        return glb.array(self.doc, self.binary, skin['inverseBindMatrices'])[names.index('Head')].reshape(4, 4)


def bow(actor, knot):
    """把胸前那只蝴蝶结放大，搬到脑后的扎点上。"""
    p, n, f = actor.piece('23')
    z = unit(np.array([0, .10, -1]))
    x = unit(np.cross([0, 1, 0], z))
    turn = np.stack([x, np.cross(z, x), z])
    return dict(p=(p - np.array([0, .03, .92])) * 2.05 @ turn + knot + np.array([0, .02, -.215]), n=n @ turn, f=f,
                c=np.tile(PEARL, (len(p), 1)))


def halves(under):
    """衬底从正后方分成两片，中间叠着一截，站着时看不出缝。"""
    q = bearing(under['p'])[0]
    for sign, near in ((-1, q <= ANGLES[BACK] + 3), (1, q >= ANGLES[BACK - 1] - 3)):
        ids, f = np.unique(under['f'][near[under['f']].all(1)], return_inverse=True)
        yield sign, dict({k: v[ids] for k, v in under.items() if k != 'f'}, f=f.reshape(-1, 3))


def painted(g, layer, weights):
    """新画法的一件。带下划线的三组数给 paint.mjs 用，含义写在它的开头。"""
    return dict(POSITION=g['p'], NORMAL=g['n'], JOINTS_0=weights[0], WEIGHTS_0=weights[1],
                _HAIR=np.stack([g['t'], -np.maximum(g['line'], 0) - 1e-4, g['crest'], g['tint']], -1),
                _FLOW=np.c_[g['flow'], np.zeros(len(g['p']))],
                _COMB=np.stack([g['s'], g['near'], g['far'], layer + .4 * g['deep']], -1)), g['f']


def coloured(g, weights):
    """用顶点色画的一件。"""
    return dict(POSITION=g['p'], NORMAL=g['n'], COLOR_0=g['c'], JOINTS_0=weights[0], WEIGHTS_0=weights[1]), g['f']


def model(actor, parts, under, curls, ears, knot):
    bones = Bones(ears)
    nodes, binds, tips = bones.nodes(actor.head())
    count, binary = len(nodes), bytearray()
    doc = dict(asset=dict(version='2.0', generator='desk-fish'), scene=0,
               scenes=[dict(nodes=[0, count, count + 1, count + 2])], nodes=nodes, meshes=[],
               materials=[dict(name='夜蓝渐变 · 半扎', doubleSided=False)], skins=[], accessors=[], bufferViews=[])

    def add(name, pieces):
        """几件合成一个网格。"""
        attributes = {}
        for key in pieces[0][0]:
            values = np.concatenate([a[key] for a, _ in pieces]).astype(np.uint8 if key == 'JOINTS_0' else np.float32)
            flat = values.shape[1] == 3
            attributes[key] = glb.append(doc, binary, values, 'VEC3' if flat else 'VEC4', 34962, bounds=flat)
        start = np.cumsum([0] + [len(a['POSITION']) for a, _ in pieces[:-1]])
        faces = np.concatenate([f + k for (_, f), k in zip(pieces, start)]).astype(np.uint32).ravel()
        doc['meshes'].append(dict(name=name, primitives=[
            dict(attributes=attributes, indices=glb.append(doc, binary, faces, 'SCALAR', 34963), material=0)]))
    # 新的发束、衬底和肩后的大卷画成一头头发。
    add('半扎长发', [painted(g, 2., bones.firm(g['p']) if g['index'] in halfup.FIRM else bones.lock(g['p'])) for g in parts]
        + [painted(g, 4., bones.half(g['p'], sign)) for sign, g in halves(under)]
        + [painted(curls, 2., bones.sheet(curls['p']))])
    doc['skins'].append(dict(joints=list(range(count)), inverseBindMatrices=glb.append(
        doc, binary, binds.astype(np.float32).reshape(-1, 16), 'MAT4'), skeleton=0))
    add('脑后蝴蝶结', [coloured(knot, bones.bow(knot['p']))])
    # 耳下的两绺用原来的颜色。
    add('半扎两侧', [coloured(g, bones.ear(g['p'])) for g in ears])
    nodes += [dict(name='脑后蝴蝶结', mesh=1, skin=0), dict(name='半扎两侧', mesh=2, skin=0),
              dict(name='半扎长发', mesh=0, skin=0, extras=dict(columns=ANGLES.tolist(), rows=JOINTS, tips=tips))]
    return doc, binary


def describe(path, doc):
    """同名的说明，格式和画室里其他模型一样。"""
    data = path.read_bytes()
    faces = [doc['accessors'][part['indices']]['count'] // 3 for mesh in doc['meshes'] for part in mesh['primitives']]
    text = json.dumps(dict(
        source=str(pathlib.Path(__file__).resolve().relative_to(HERE.parents[2])), zone='hair',
        glbSHA256=hashlib.sha256(data).hexdigest(), bytes=len(data), meshes=len(doc['meshes']), triangles=sum(faces),
        materials=[m['name'] for m in doc['materials']],
        objects=[dict(name=n['name'], parent=None, kind='MESH', mesh=n['mesh'], exported=True)
                 for n in doc['nodes'] if 'mesh' in n]), ensure_ascii=False, indent=1)
    path.with_suffix('.json').write_text(text + '\n')
    return sum(faces), len(data), hashlib.sha256(data).hexdigest()


def main(output):
    actor, old = Actor(), arranged()
    head = Head([actor.piece(k)[0] for k in SCALP])
    parts, under = halfup.back(head)
    curls, ears = sides(old, [g for g in parts if g['index'] < halfup.OUTER])
    shade = Shade([old[k]['p'] for k in BODY] + [g['p'] for g in (*parts, under, curls, *ears)])
    slim = []
    for g in parts:
        g.pop('grid', None)
        # 背着人的一面越往下越不用压暗。
        light = 1 - .65 * (1 - smooth(g['p'][:, 1], -1.1, .5)) * ~g['front']
        g['near'], g['far'] = shade(g) * light
        slim.append(thin(g))
    under['near'], under['far'] = shade(under)
    for g in ears:
        near, far = np.clip(shade(g), 0, 1)
        g['c'][:, :3] *= ((1 - .55 * near) * (1 - .45 * far))[:, None]
    doc, binary = model(actor, slim, under, comb(curls, *shade(curls)), ears, bow(actor, halfup.tie(head)))
    glb.write(output, doc, binary)
    print('{} 面，{} 字节，SHA-256 {}'.format(*describe(output, doc)))


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else OUTPUT)
