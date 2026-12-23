"""做灯塔房间里她的头发，写出 studio/models/hair.glb 和同名的说明。

    python3 bake.py [输出.glb]

背后是新做的半扎，两侧留用人物原来的头发，人物模型本身不动。坐下、躺下时换上的那一副也在这里拆好、铺好。
要装什么、想改哪里，看 README。
"""
import base64
import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parents[4]
sys.path.append(str(REPO / 'docs/blender/tripo/hands/build'))

import glb
import halfup
import lay
import lying
import relief
import strands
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


def measured():
    """从画室里取两样东西：整理好的人物网格，不带新头发；铺头发要照着的几个时刻。"""
    with tempfile.TemporaryDirectory() as folder:
        paths = [pathlib.Path(folder) / f'{name}.json' for name in ('old', 'scenes')]
        runs = [subprocess.Popen(['node', HERE / f'{path.stem}.mjs', path], cwd=REPO) for path in paths]
        if any([run.wait() for run in runs]):
            raise SystemExit('从画室里取模型没有成功')
        meshes, moments = (json.loads(path.read_text()) for path in paths)
    read = lambda text, kind='<f4': np.frombuffer(base64.b64decode(text), kind)
    pieces = {}
    for name, m in meshes.items():
        p = read(m['position']).reshape(-1, 3)
        pieces[name[:2]] = dict(p=p.astype(float), n=read(m['normal']).reshape(-1, 3).astype(float),
                                f=read(m['index'], '<u4').reshape(-1, 3).astype(np.int64),
                                c=read(m['color']).reshape(len(p), -1).astype(float) if 'color' in m else None)
    return pieces, moments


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


def threaded(parts, ears, skeleton, moments):
    """把长发拆成一缕一缕，照三个躺姿铺好，每缕配上一条线。返回这些线，和模型文件里要附带的说明。"""
    locks = {}
    for index in range(-6, 16):
        # 同一绺的正反两面，排成行和列。
        front, rear = sorted((g for g in parts if g['index'] == index), key=lambda g: not g['front'].all())
        grid = lambda g, key: np.asarray(g[key], float).reshape(*g['shape'], -1)
        paint = ('n', 'flow', 't', 's', 'line', 'crest', 'deep', 'near', 'far', 'tint')
        locks[index] = lay.Lock(grid(front, 'p'), grid(rear, 'p'), {key: (grid(front, key), grid(rear, key)) for key in paint})
    for name, g in zip((lying.RIGHT, lying.LEFT), ears):
        locks[name] = strands.tube(g['p'])
    scenes = {name: lying.Scene(moments[name]) for name in lying.POSES}
    poses = [(scene.head, scene.cloth(name == 'tablet'), lying.SPOTS[name]) for name, scene in scenes.items()]
    threads = strands.Threads(lay.spread(poses, locks), skeleton, [pose[:2] for pose in poses])
    asleep = scenes['sleep']
    return threads, asleep.solid(), scenes, dict(
        rows=strands.JOINTS, ways=strands.ways(threads, asleep.quilt()),
        heads=[pose[0].matrix.T.ravel().tolist() for pose in poses], covers=[scene.cover for scene in scenes.values()])


class Model:
    """要写出的模型文件：一件一个网格，数组一份接一份。"""

    def __init__(self, nodes):
        self.binary, self.doc = bytearray(), dict(
            asset=dict(version='2.0', generator='desk-fish'), scene=0, scenes=[dict(nodes=[0])], nodes=nodes, meshes=[],
            materials=[dict(name='夜蓝渐变 · 半扎', doubleSided=False)], skins=[], accessors=[], bufferViews=[])

    def put(self, key, values):
        """写进一组数，返回编号。整数读出来是 0 到 1 或 -1 到 1，骨头的编号除外。"""
        width = values.shape[1]
        return glb.append(self.doc, self.binary, values, f'VEC{width}', 34962, bounds=width == 3,
                          normalized=values.dtype.kind in 'iu' and not key.startswith(('JOINTS', '_BONE')))

    def add(self, name, attributes, faces=None, **node):
        """加一个网格。写过的数组直接给编号，和别的网格共用一份。没有面的只是带着数。返回各组数的编号。"""
        attributes = {key: v if isinstance(v, int) else self.put(key, v) for key, v in attributes.items()}
        part = dict(attributes=attributes, material=0)
        if faces is None:
            part['mode'] = 0
        else:
            small = faces.max() < 65535
            part['indices'] = glb.append(self.doc, self.binary, faces.astype(np.uint16 if small else np.uint32).ravel(), 'SCALAR', 34963)
        self.doc['meshes'].append(dict(name=name, primitives=[part]))
        self.doc['scenes'][0]['nodes'].append(len(self.doc['nodes']))
        self.doc['nodes'].append(dict(name=name, mesh=len(self.doc['meshes']) - 1, **node))
        return attributes

    def tail(self, index, first):
        """同一组数，从第 first 个点用起。"""
        whole = self.doc['accessors'][index]
        width = np.dtype(glb.TYPES[whole['componentType']]).itemsize * glb.SIZES[whole['type']]
        part = dict(whole, count=whole['count'] - first, byteOffset=first * width)
        if 'min' in part:
            left = glb.array(self.doc, self.binary, index)[first:]
            part.update(min=left.min(0).tolist(), max=left.max(0).tolist())
        self.doc['accessors'].append(part)
        return len(self.doc['accessors']) - 1


def joined(pieces):
    """几件合成一件。"""
    start = np.cumsum([0] + [len(a['POSITION']) for a, _ in pieces[:-1]])
    return ({key: np.concatenate([a[key] for a, _ in pieces]).astype(np.uint8 if key == 'JOINTS_0' else np.float32)
             for key in pieces[0][0]}, np.concatenate([f + k for (_, f), k in zip(pieces, start)]))


def perched(g):
    """衬底和大卷里挨着头顶的几片，躺下时留在头上。返回每个面是不是。"""
    n, edges = len(g['p']), np.r_[g['f'][:, :2], g['f'][:, 1:]]
    patch = connected_components(coo_matrix((np.ones(len(edges)), edges.T), (n, n)))[1]
    low = np.full(patch.max() + 1, np.inf)
    np.minimum.at(low, patch, g['p'][:, 1])
    return low[patch[g['f'][:, 0]]] > 1.2


def model(actor, parts, under, curls, ears, knot, skeleton, moments, slim):
    nodes, binds, tips = skeleton.nodes(actor.head())
    file = Model(nodes)
    # 新的发束、衬底和肩后的大卷画成一头头发。
    under = [(sign, g) for sign, g in halves(under)]
    attributes, faces = joined(
        [painted(g, 2., skeleton.firm(g['p']) if g['index'] in halfup.FIRM else skeleton.lock(g['p'])) for g in slim]
        + [painted(g, 4., skeleton.half(g['p'], sign)) for sign, g in under] + [painted(curls, 2., skeleton.sheet(curls['p']))])
    extras = dict(columns=ANGLES.tolist(), rows=JOINTS, tips=tips)
    long = file.add('半扎长发', attributes, faces, skin=0, extras=extras)
    file.doc['skins'].append(dict(joints=list(range(len(nodes) - 1)), inverseBindMatrices=glb.append(
        file.doc, file.binary, binds.astype(np.float32).reshape(-1, 16), 'MAT4'), skeleton=0))
    file.add('脑后蝴蝶结', *joined([coloured(knot, skeleton.bow(knot['p']))]), skin=0)
    # 耳下的两绺用原来的颜色。
    attributes, tufts = joined([coloured(g, skeleton.ear(g['p'])) for g in ears])
    side = file.add('半扎两侧', attributes, tufts, skin=0)

    # —— 坐下、躺下时换上的那一副。没变的数和上面共用 ——
    threads, solid, scenes, extras = threaded(parts, ears, skeleton, moments)
    file.add('散开·长发', *strands.spread(threads, solid))
    own = [strands.beside(threads, g, c) for c, g in enumerate(ears)]
    file.add('散开·侧发', dict({key: side[key] for key in ('POSITION', 'COLOR_0')}, **{key: np.concatenate([a[key] for a in own]) for key in own[0]}), tufts)
    # 头顶跟着头。垂下的一把、细绺、里衬和大卷骑在旁边的发束上，它们排在最后面。
    start, crown, loose, first, pieces = 0, [], [], None, []
    for g in (*slim, *(g for _, g in under), curls):
        f, index = g['f'] + start, g.get('index')
        if index is None:
            stay = perched(g)
            crown.append(f[stay])
            loose.append(f[~stay])
        elif index in halfup.FIRM:
            crown.append(f)
        elif index >= halfup.FIRM.stop:
            first = start if first is None else first
            loose.append(f)
        if first is not None:
            pieces.append((g['p'], g['n'], g['flow'], index is not None))
        start += len(g['p'])
    file.add('散开·头顶', dict(long), np.concatenate(crown), skin=0)
    file.add('散开·里层', dict({key: file.tail(long[key], first) for key in ('POSITION', '_HAIR', '_COMB')},
                          **strands.riding(threads, pieces)), np.concatenate(loose) - first)
    file.add('散开·骨节', strands.joints(threads), extras=extras)
    high, extras = lying.surface(scenes, lying.Scene(moments['empty']))
    file.add('散开·床面', dict(_HIGH=high), extras=extras)
    soup = lambda group: np.concatenate([lying.triangles(text) for text in moments['window'][group].values()])
    high, extras = relief.window(soup('seat'), soup('rests'))
    file.add('散开·窗面', dict(_FACES=high), extras=extras)
    return file.doc, file.binary


def describe(path, doc):
    """同名的说明，格式和画室里其他模型一样。"""
    data = path.read_bytes()
    faces = [doc['accessors'][part['indices']]['count'] // 3 for mesh in doc['meshes'] for part in mesh['primitives']
             if 'indices' in part]
    text = json.dumps(dict(
        source=str(pathlib.Path(__file__).resolve().relative_to(HERE.parents[2])), zone='hair',
        glbSHA256=hashlib.sha256(data).hexdigest(), bytes=len(data), meshes=len(doc['meshes']), triangles=sum(faces),
        materials=[m['name'] for m in doc['materials']],
        objects=[dict(name=n['name'], parent=None, kind='MESH', mesh=n['mesh'], exported=True)
                 for n in doc['nodes'] if 'mesh' in n]), ensure_ascii=False, indent=1)
    path.with_suffix('.json').write_text(text + '\n')
    return sum(faces), len(data), hashlib.sha256(data).hexdigest()


def main(output):
    actor, (old, moments) = Actor(), measured()
    head = Head([actor.piece(k)[0] for k in SCALP])
    parts, under = halfup.back(head)
    curls, ears = sides(old, [g for g in parts if g['index'] < halfup.OUTER])
    # 她的右手边在前。
    ears.sort(key=lambda g: g['p'][:, 0].mean())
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
    doc, binary = model(actor, parts, under, comb(curls, *shade(curls)), ears, bow(actor, halfup.tie(head)), Bones(ears), moments, slim)
    glb.write(output, doc, binary)
    print('{} 面，{} 字节，SHA-256 {}'.format(*describe(output, doc)))


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else OUTPUT)
