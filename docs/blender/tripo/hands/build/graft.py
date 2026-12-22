"""把新手臂装进人物模型：换掉两条旧手臂，加上新骨头，其余数据原样保留。

    python3 graft.py <旧手的 jiujiu-h35.glb> <HairSample_Female.vrm> <输出.glb>

需要 numpy、scipy、trimesh。旧模型和样例从哪里取见 README。改了头发、衣服的新模型也能用，只要两条手臂还是旧的。
"""
import sys

import numpy as np
from scipy.spatial.transform import Rotation

import arm
import glb
import rig

# 旧手臂的网格，以及单独拆开的两根手指。
OLD = {'L': ('31  左臂和手', '35  左指末节'), 'R': ('30  右臂和手', '38  右指末节')}
MIRROR = np.diag([-1., 1, 1, 1])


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


def replace_arms(doc, binary, names, shape):
    points, faces, normals, colors, bones, shares = shape
    index = {node['name']: i for i, node in enumerate(doc['nodes'])}
    for side in 'LR':
        flip = np.array([-1., 1, 1]) if side == 'R' else np.ones(3)
        joints = np.array([names.index(f'{name}.{side}') for name in rig.BONES])[bones] * (shares > 0)
        weights = shares.astype('<f4')
        weights /= weights.sum(1, keepdims=True)
        part = doc['meshes'][doc['nodes'][index[OLD[side][0]]]['mesh']]['primitives'][0]
        part['attributes'] = {
            'POSITION': glb.append(doc, binary, (points * flip).astype('<f4'), 'VEC3', 34962, True),
            'NORMAL': glb.append(doc, binary, (normals * flip).astype('<f4'), 'VEC3', 34962),
            'COLOR_0': glb.append(doc, binary, colors.astype('<f4'), 'VEC4', 34962),
            'JOINTS_0': glb.append(doc, binary, joints.astype('u1'), 'VEC4', 34962),
            'WEIGHTS_0': glb.append(doc, binary, weights, 'VEC4', 34962),
        }
        order = faces[:, ::-1] if side == 'R' else faces
        part['indices'] = glb.append(doc, binary, order.astype('<u2').ravel(), 'SCALAR', 34963)
    return {index[OLD[side][1]] for side in 'LR'}


def turn_clips(doc, binary, old):
    """模型自带的两段动作，指节换到新骨头的轴向：指向和掌心方向不变，末节补上自然的弯。"""
    nodes = doc['nodes']
    index = {node['name']: i for i, node in enumerate(nodes)}
    change = {}
    for side in 'LR':
        flip = np.diag([-1. if side == 'R' else 1., 1, 1])
        for finger in arm.FINGERS:
            for i in '12':
                name = f'{finger}.0{i}.{side}'
                was = flip @ np.linalg.inv(old[f'Hand.{side}'])[:3, :3] @ old[name][:3, :3] @ flip
                along, palm = was[:3, 1], np.array(arm.FINGERS[finger].get('palm', (1., 0, 0)))
                palm = arm.unit(palm - along * (palm @ along))
                now = np.stack([palm, along, np.cross(palm, along)], 1)
                change[name] = Rotation.from_matrix(flip @ (was.T @ now) @ flip)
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


def graft(source, hand, target):
    doc, binary = glb.read(source)
    skin = doc['skins'][0]
    back = glb.array(doc, binary, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    bind = {doc['nodes'][joint]['name']: np.linalg.inv(m) for joint, m in zip(skin['joints'], back)}
    old = {name: m.copy() for name, m in bind.items()}
    limb, points, faces, sampled, keys, _ = arm.build(hand, bind)
    bones, shares = rig.weights(limb, points, faces, sampled, keys)
    names = add_bones(doc, binary, limb, bind)
    gone = replace_arms(doc, binary, names, (points, faces, rig.normals(points, faces), rig.colors(limb, points), bones, shares))
    turn_clips(doc, binary, old)
    glb.compact(doc, binary, gone)
    glb.write(target, doc, binary)
    print(f'两条手臂各 {len(points)} 个点、{len(faces)} 个面，共 {len(names)} 根骨头，写到 {target}')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    graft(*sys.argv[1:])
