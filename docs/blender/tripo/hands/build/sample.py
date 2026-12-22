"""取出 VRoid 官方样例角色的左手，当作手掌和指缝的底子。样例以 CC0 发布，来源见 README。

坐标换成手掌自己的：原点在腕关节，+Y 指向指根，+X 是掌心，+Z 是拇指一侧。单位是样例里的米。
"""
import numpy as np

import glb


def left_hand(path):
    """返回 (顶点, 三角面, 骨头名字到位置, 权重, 权重每一列的骨头名)。"""
    doc, binary = glb.read(path)
    nodes = doc['nodes']
    parent = {child: i for i, node in enumerate(nodes) for child in node.get('children', [])}

    def world(i):
        place = np.zeros(3)
        while i is not None:
            place = place + np.array(nodes[i].get('translation', [0, 0, 0]))
            i = parent.get(i)
        return place

    def palm(p):
        return np.stack([-p[..., 1], -p[..., 0], -p[..., 2]], -1)

    body = next(i for i, mesh in enumerate(doc['meshes']) if 'Body' in mesh['name'])
    skin = doc['skins'][next(node for node in nodes if node.get('mesh') == body)['skin']]
    names = [nodes[i]['name'] for i in skin['joints']]
    parts = doc['meshes'][body]['primitives']
    attributes = parts[0]['attributes']
    points = glb.array(doc, binary, attributes['POSITION']).astype(float)
    joints = glb.array(doc, binary, attributes['JOINTS_0'])
    shares = glb.array(doc, binary, attributes['WEIGHTS_0']).astype(float)
    # 第三块是露在外面的手，x 小于 0 的是左边。
    faces = glb.array(doc, binary, parts[2]['indices']).reshape(-1, 3).astype(int)
    faces = faces[(points[faces][:, :, 0] < 0).all(1)]

    places = {node['name']: palm(world(i)) for i, node in enumerate(nodes)}
    wrist = places['J_Bip_L_Hand']
    bones = {name[len('J_Bip_L_'):]: p - wrist for name, p in places.items() if name.startswith('J_Bip_L_')}

    # 原网格沿贴图接缝拆开了，同一个位置的点合成一个。
    used = np.unique(faces)
    _, first, same = np.unique(np.round(points[used], 6), axis=0, return_index=True, return_inverse=True)
    merged = np.full(len(points), -1)
    merged[used] = same
    faces = merged[faces]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    keep = used[first]
    weights = np.zeros((len(keep), len(names)))
    np.add.at(weights, (np.repeat(np.arange(len(keep)), 4), joints[keep].ravel()), shares[keep].ravel())
    return palm(points[keep]) - wrist, faces, bones, weights, names


def section(mesh, origin, normal, near):
    """横切一刀，返回离 near 最近的那一圈。"""
    loops = mesh.section(plane_origin=origin, plane_normal=normal).discrete
    return min(loops, key=lambda loop: np.linalg.norm(loop.mean(0) - near))
