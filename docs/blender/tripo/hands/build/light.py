"""每个点周围有多开阔：朝外撒一圈射线，近处被挡住得越多越暗。"""
import numpy as np
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh


def openness(points, faces, normals, reach, rays=128):
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, points.astype('f4'), faces.astype('i4'))
    # 半球上均匀铺开的方向，正对外的多些。
    k = np.arange(rays) + .5
    height, turn = np.sqrt(1 - k / rays), np.pi * (1 + 5 ** .5) * k
    flat = np.sqrt(1 - height ** 2)
    side = np.cross(normals, np.where(np.abs(normals[:, :1]) < .7, [[1., 0, 0]], [[0, 1., 0]]))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(normals, side)
    seen = np.zeros(len(points))
    start = (points + normals * .0015).astype('f4')
    for h, f, a in zip(height, flat, turn):
        way = (normals * h + side * f * np.cos(a) + up * f * np.sin(a)).astype('f4')
        far = scene.run(start, way, np.full(len(points), reach, 'f4'), query='DISTANCE')
        seen += np.clip(far / reach, 0, 1)
    return seen / rays
