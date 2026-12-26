"""做灯塔房间里她的长发，写出 studio/models/hair.glb 和同名的说明。

    python3 bake.py [输出.glb]

头发取自桌面挂件，照它载入时梳好的样子，人物模型本身不动。这里接上会摆的骨头，脑后加两条细辫和一只蝴蝶结，
再剪出坐到床上时换上的那一副。想改哪里，看 README。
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

import braids
import glb
import mantle
import relief
import strands
from bones import ANGLES, JOINTS, Bones
from head import Head

ACTOR = REPO / 'docs/blender/tripo/standing/jiujiu-h35.glb'
OUTPUT = HERE.parents[2] / 'studio/models/hair.glb'
# 拟合头壳用的头发，编号是人物模型里原来的。
SCALP = ('00', '01', '04', '03', '07', '27')


def measured():
    """挂件梳好的长发，和头发要让开的几面。"""
    with tempfile.TemporaryDirectory() as folder:
        paths = [pathlib.Path(folder) / f'{name}.json' for name in ('widget', 'scenes')]
        runs = [subprocess.Popen(['node', HERE / f'{path.stem}.mjs', path], cwd=REPO) for path in paths]
        if any([run.wait() for run in runs]):
            raise SystemExit('从挂件和画室里取数没有成功')
        meshes, scenes = (json.loads(path.read_text()) for path in paths)
    read = lambda text, width, kind='<f4': np.frombuffer(base64.b64decode(text), kind).reshape(-1, width)
    return [dict(raw=read(m['raw'], 3), p=read(m['position'], 3), n=read(m['normal'], 3), c=read(m['color'], 4),
                 f=read(m['index'], 3, '<u4').astype(np.int64)) for m in meshes.values()], scenes


class Actor:
    """人物模型里直接读的几样：没梳过的网格，和头那一节静止矩阵的逆。"""

    def __init__(self):
        self.doc, self.binary = glb.read(ACTOR)

    def piece(self, number):
        """这一块的点、法线和面。"""
        node = next(n for n in self.doc['nodes'] if 'mesh' in n and n['name'].startswith(number))
        part = self.doc['meshes'][node['mesh']]['primitives'][0]
        read = lambda k: glb.array(self.doc, self.binary, k)
        return read(part['attributes']['POSITION']), read(part['attributes']['NORMAL']), read(part['indices']).reshape(-1, 3)

    def head(self):
        skin = self.doc['skins'][0]
        names = [self.doc['nodes'][i]['name'] for i in skin['joints']]
        return glb.array(self.doc, self.binary, skin['inverseBindMatrices'])[names.index('Head')].reshape(4, 4)


class Model:
    """要写出的模型文件：一件一个网格，数组一份接一份。"""

    def __init__(self, nodes, binds):
        self.binary, self.doc = bytearray(), dict(
            asset=dict(version='2.0', generator='desk-fish'), scene=0, scenes=[dict(nodes=[0])], nodes=nodes, meshes=[],
            materials=[dict(name='夜蓝渐变 · 长发', doubleSided=False)], skins=[], accessors=[], bufferViews=[])
        self.doc['skins'].append(dict(joints=list(range(len(nodes))), skeleton=0, inverseBindMatrices=glb.append(
            self.doc, self.binary, binds.astype(np.float32).reshape(-1, 16), 'MAT4')))

    def put(self, key, values):
        """写进一组数，返回编号。整数读出来是 0 到 1 或 -1 到 1，骨头的编号除外。"""
        if values.dtype.kind == 'f':
            values = values.astype(np.float32)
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


def dressed(p, n, colour, weights):
    """跟着骨头走的一件要写的几组数。"""
    return dict(POSITION=p, NORMAL=n, COLOR_0=np.broadcast_to(np.array(colour, float), (len(p), 4)),
                JOINTS_0=weights[0].astype(np.uint8), WEIGHTS_0=weights[1])


def model(actor, sheet, scenes):
    skeleton, head = Bones(sheet.p), Head([actor.piece(k)[0] for k in SCALP])
    nodes, binds, tips = skeleton.nodes(actor.head())
    file = Model(nodes, binds)
    # —— 平时的一副 ——
    long = file.add('长发', dressed(sheet.p, sheet.lit, sheet.c, skeleton.sheet(sheet.p)), sheet.f, skin=0,
                    extras=dict(columns=ANGLES.tolist(), rows=JOINTS, tips=tips))
    p, n, f = braids.braids(head)
    file.add('发辫', dressed(p, n, (1, 1, 1, 1), skeleton.firm(p)), f, skin=0)
    p, n, f = braids.bow(actor.piece('23'), braids.tie(head))
    file.add('脑后蝴蝶结', dressed(p, n, braids.PEARL, skeleton.bow(p)), f, skin=0)
    # —— 坐到床上换上的一副：头顶还是原来的面，往下剪成一绺一绺 ——
    crown, locks = mantle.locks(sheet)
    threads = strands.Threads(locks, skeleton)
    file.add('散开·长发', *threads.spread(sheet.lit))
    file.add('散开·头顶', dict(long), crown, skin=0)
    file.add('散开·骨节', threads.joints(), extras=dict(rows=strands.JOINTS))
    # —— 头发要让开的几面 ——
    high, extras = relief.bed(*(scenes[name] for name in ('empty', 'sleep', 'turned')))
    file.add('散开·床面', dict(_HIGH=high), extras=extras)
    faces, extras = relief.window(scenes['seat'], scenes['rests'])
    file.add('散开·窗面', dict(_FACES=faces), extras=extras)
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
    pieces, scenes = measured()
    doc, binary = model(Actor(), mantle.Sheet(pieces), scenes)
    glb.write(output, doc, binary)
    print('{} 面，{} 字节，SHA-256 {}'.format(*describe(output, doc)))


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else OUTPUT)
