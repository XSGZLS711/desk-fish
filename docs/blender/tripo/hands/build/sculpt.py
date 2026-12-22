"""从站姿原件里取出左臂和左手，焊成一整块，重新铺一遍三角面。雕好的指节、横纹、指甲、掌肉都留着。"""
import numpy as np
import pymeshlab
from scipy.spatial import cKDTree

import glb

# 原件里的编号：左臂连着手掌、拇指、食指、小指；中指和无名指是另一块，边界上的点完全重合。
ARM, FINGERTIPS = 'tripo_part_31', 'tripo_part_35'
# 原件高 1，精简模型高 7，脚底在 -3.5。
SCALE, SHIFT = 7., np.array([0, -3.5, 0])


def original(path):
    """返回焊好的 (顶点, 三角面, 法线)，坐标同精简模型。"""
    doc, binary = glb.read(path)
    pieces = []
    for name in (ARM, FINGERTIPS):
        mesh = doc['meshes'][next(node['mesh'] for node in doc['nodes'] if node.get('name') == name)]
        part = mesh['primitives'][0]
        read = lambda k: glb.array(doc, binary, k)
        pieces.append((read(part['attributes']['POSITION']).astype(float), read(part['attributes']['NORMAL']).astype(float),
                       read(part['indices']).reshape(-1, 3).astype(int)))
    (points, normals, faces), (more, more_normals, more_faces) = pieces
    gap, at = cKDTree(points).query(more)
    same = gap < 1e-5
    number = np.where(same, at, len(points) + np.cumsum(~same) - 1)
    np.add.at(normals, at[same], more_normals[same])
    points = np.concatenate([points, more[~same]])
    normals = np.concatenate([normals, more_normals[~same]])
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    return points * SCALE + SHIFT, np.concatenate([faces, number[more_faces]]), normals


def relay(points, faces, fine, coarse, hand):
    """重新铺三角面：手上边长 fine，手臂 coarse。hand 标出哪些点算手。"""
    meshes = pymeshlab.MeshSet(verbose=False)
    meshes.add_mesh(pymeshlab.Mesh(points, faces))
    keep = dict(selectedonly=True, checksurfdist=False, reprojectflag=True)
    for wanted, size in ((lambda p: ~hand(p), coarse), (hand, fine)):
        now = meshes.current_mesh()
        chosen = wanted(now.vertex_matrix())
        now = pymeshlab.Mesh(now.vertex_matrix(), now.face_matrix(), v_scalar_array=chosen.astype(float))
        meshes.clear()
        meshes.add_mesh(now)
        meshes.compute_selection_by_condition_per_face(condselect='(q0+q1+q2)>2.5')
        meshes.meshing_isotropic_explicit_remeshing(iterations=8, targetlen=pymeshlab.PureValue(size), adaptive=False, **keep)
    mesh = meshes.current_mesh()
    return mesh.vertex_matrix(), mesh.face_matrix().astype(int)
