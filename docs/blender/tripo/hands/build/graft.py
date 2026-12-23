"""把新手臂装进人物模型：换掉两条旧手臂，加上新骨头，其余数据原样保留。

    python3 graft.py <旧手的 jiujiu-h35.glb> <站姿原件 jiujiu-h35-original.glb> <输出.glb>

要装哪些库、旧模型和原件从哪里取，见 README。
"""
import copy
import io
import sys

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

import glb
import light
import paint
import rig
import sculpt
import skin
import web
from limb import THUMB_REST, Limb, axes

# 旧手臂的网格，以及单独拆开的两根手指。
OLD = {'L': ('31  左臂和手', '35  左指末节'), 'R': ('30  右臂和手', '38  右指末节')}
MIRROR = np.diag([-1., 1, 1, 1])
# 重新铺的三角面边长：手上密，手臂疏。
FINE, COARSE = .0085, .030


def add_bones(doc, binary, limb, bind):
    """把新骨头写进节点树，返回关节名字的顺序。"""
    nodes, skin = doc['nodes'], doc['skins'][0]
    index = {node['name']: i for i, node in enumerate(nodes)}
    bones = rig.skeleton(limb)
    for side in 'LR':
        world = {}
        for name, (parent, place) in bones.items():
            full = f'{name}.{side}'
            if side == 'R':
                place = MIRROR @ place @ MIRROR
            if name in ('UpperArm', 'Forearm', 'Hand'):
                assert np.allclose(place, bind[full], atol=2e-4), full
                world[name] = bind[full]
                continue
            world[name] = place
            local = np.linalg.inv(world[parent]) @ place
            if name == 'Thumb.01':
                # 拇指的手势从这个朝向算起。
                flip = np.diag([-1. if side == 'R' else 1., 1, 1])
                local[:3, :3] = flip @ axes(THUMB_REST['along'], THUMB_REST['palm']) @ flip
            turn = Rotation.from_matrix(local[:3, :3]).as_quat()
            node = {'name': full, 'translation': [float(v) for v in local[:3, 3]]}
            if np.abs(turn[:3]).max() > 1e-6:
                node['rotation'] = [float(v) for v in turn]
            if full in index:
                kept = nodes[index[full]]
                children = kept.get('children')
                kept.clear()
                kept.update(node)
                if children:
                    kept['children'] = children
            else:
                nodes.append(node)
                index[full] = len(nodes) - 1
                nodes[index[f'{parent}.{side}']].setdefault('children', []).append(index[full])
                skin['joints'].append(index[full])
            bind[full] = place
    names = [nodes[i]['name'] for i in skin['joints']]
    back = np.stack([np.linalg.inv(bind[name]).T for name in names]).astype('<f4').reshape(-1, 16)
    skin['inverseBindMatrices'] = glb.append(doc, binary, back, 'MAT4')
    return names


def dress(doc, binary, picture):
    """手臂单独一种材质，带上画好的皮肤。返回材质的编号。"""
    file = io.BytesIO()
    Image.fromarray(picture).save(file, 'PNG', optimize=True)
    glb.align(binary)
    doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': file.tell()})
    binary.extend(file.getvalue())
    doc['images'] = [{'name': '手臂的皮肤', 'mimeType': 'image/png', 'bufferView': len(doc['bufferViews']) - 1}]
    doc['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]
    doc['textures'] = [{'sampler': 0, 'source': 0}]
    material = copy.deepcopy(next(m for m in doc['materials'] if m['name'] == '暖瓷 · 皮肤'))
    material['name'] = '暖瓷 · 手臂'
    material['pbrMetallicRoughness']['baseColorTexture'] = {'index': 0}
    doc['materials'].append(material)
    return len(doc['materials']) - 1


def replace_arms(doc, binary, names, material, shape):
    points, faces, normals, place, bones, shares = shape
    index = {node['name']: i for i, node in enumerate(doc['nodes'])}
    uv = glb.append(doc, binary, place.astype('<f4'), 'VEC2', 34962)
    for side in 'LR':
        flip = np.array([-1., 1, 1]) if side == 'R' else np.ones(3)
        joints = np.array([names.index(f'{name}.{side}') for name in rig.BONES])[bones] * (shares > 0)
        weights = shares.astype('<f4')
        weights /= weights.sum(1, keepdims=True)
        part = doc['meshes'][doc['nodes'][index[OLD[side][0]]]['mesh']]['primitives'][0]
        part['material'] = material
        part['attributes'] = {
            'POSITION': glb.append(doc, binary, (points * flip).astype('<f4'), 'VEC3', 34962, True),
            'NORMAL': glb.append(doc, binary, (normals * flip).astype('<f4'), 'VEC3', 34962),
            'TEXCOORD_0': uv,
            'JOINTS_0': glb.append(doc, binary, joints.astype('u1'), 'VEC4', 34962),
            'WEIGHTS_0': glb.append(doc, binary, weights, 'VEC4', 34962),
        }
        order = faces[:, ::-1] if side == 'R' else faces
        part['indices'] = glb.append(doc, binary, order.astype('<u2').ravel(), 'SCALAR', 34963)
    return {index[OLD[side][1]] for side in 'LR'}


def carrier(source, points, count):
    """把 source 各点上的数值搬到 points 上：取最近的几个点，越近越算数。"""
    far, near = cKDTree(source).query(points, k=count)
    share = 1 / (far + 1e-5)
    share /= share.sum(1, keepdims=True)
    return lambda values: (values[near] * share.reshape(share.shape + (1,) * (values.ndim - 1))).sum(1)


def turn_clips(doc, binary, old, bind):
    """模型自带的两段动作换到新骨头的轴向，手指的样子和原来一样，末节补上自然的弯。"""
    nodes = doc['nodes']
    index = {node['name']: i for i, node in enumerate(nodes)}
    change = {}
    for name in old:
        if '.0' in name and name[:-2] in rig.BONES and not name.startswith('Forearm'):
            change[name] = Rotation.from_matrix(np.linalg.inv(old[name])[:3, :3] @ bind[name][:3, :3])
    for animation in doc['animations']:
        channels, samplers = animation['channels'], animation['samplers']
        turning = {nodes[c['target']['node']]['name']: c for c in channels if c['target']['path'] == 'rotation'}

        def sampler(like, turns):
            samplers.append({**like, 'output': glb.append(doc, binary, turns.as_quat().astype('<f4'), 'VEC4')})
            return len(samplers) - 1

        for name, by in change.items():
            channel = turning.get(name)
            if not channel:
                continue
            like = samplers[channel['sampler']]
            turns = Rotation.from_quat(glb.array(doc, binary, like['output'])) * by
            if '.02.' in name:
                turns = change[name.replace('.02.', '.01.')].inv() * turns
            channel['sampler'] = sampler(like, turns)
            if '.02.' in name:
                bend = Rotation.from_euler('z', turns.as_euler('YXZ')[:, 2:] * .5)
                channels.append({'sampler': sampler(like, bend),
                                 'target': {'node': index[name.replace('.02.', '.03.')], 'path': 'rotation'}})


def polish(limb, points, faces, normals, base, hollows):
    """虎口修圆，再把手臂的皮肤画好。base 是旧手的底色，hollows 是大片的和细的凹凸。返回换进模型的一套数据和皮肤的图。"""
    turn = limb.hand[:3, :3]
    hand = limb.to_palm(points)
    moved = points + (web.round_off(hand, faces) - hand) @ turn.T
    points, normals = moved, web.turned(points, normals, moved, faces)
    wide, thin = hollows
    dent = np.tanh(wide / .0065 + .75)
    groove = 1 - np.exp(-np.clip(thin / .0022 - .10, 0, None))
    hidden = np.clip((.95 - light.openness(points, faces, normals, .16)) / .40, 0, 1)
    even = rig.average(faces, len(points))
    for _ in range(3):
        dent, groove, hidden = even @ dent, groove + .5 * (even @ groove - groove), even @ hidden
    bones, shares = rig.weights(limb, points, faces)
    hand, facing = limb.to_palm(points), normals @ turn
    at, triangles, place = skin.unwrap(hand, faces)
    picture = skin.bake(place, triangles, [field[at] for field in (hand, facing, base, dent, groove, hidden)], paint.paint)
    return (points[at], triangles, normals[at], place, bones[at], shares[at]), picture


def graft(source, original, target):
    doc, binary = glb.read(source)
    joints = doc['skins'][0]
    back = glb.array(doc, binary, joints['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    bind = {doc['nodes'][joint]['name']: np.linalg.inv(m) for joint, m in zip(joints['joints'], back)}
    old = {name: m.copy() for name, m in bind.items()}
    limb = Limb(bind)
    full, full_faces, full_normals = sculpt.original(original)
    points, faces = sculpt.relay(full, full_faces, FINE, COARSE, lambda p: limb.to_palm(p)[:, 1] > -.10)
    # 法线和凹凸从没减过面的原件上取，底色从旧手上取。
    carry = carrier(full, points, 4)
    normals = carry(full_normals)
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    hollows = [carry(paint.hollows(full, full_faces, full_normals, rounds)) for rounds in (90, 30)]
    worn = [part['attributes'] for mesh in doc['meshes'] if mesh['name'] in OLD['L'] for part in mesh['primitives']]
    place, color = (np.concatenate([glb.array(doc, binary, part[key]) for part in worn]) for key in ('POSITION', 'COLOR_0'))
    base = carrier(place, points, 8)(color[:, 1])
    shape, picture = polish(limb, points, faces, normals, base, hollows)
    names = add_bones(doc, binary, limb, bind)
    gone = replace_arms(doc, binary, names, dress(doc, binary, picture), shape)
    turn_clips(doc, binary, old, bind)
    glb.compact(doc, binary, gone)
    glb.write(target, doc, binary)
    print(f'两条手臂各 {len(shape[0])} 个点、{len(shape[1])} 个面，共 {len(names)} 根骨头，写到 {target}')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    graft(*sys.argv[1:])
