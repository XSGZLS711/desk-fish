"""手臂的骨头和权重。只算左边，右边由 graft.py 镜像。"""
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
from scipy.spatial.transform import Rotation, Slerp

import web
from limb import FINGERS, UPPER, phalanges, smooth, unit

FOUR = ('Index', 'Middle', 'Ring', 'Little')
BONES = ['UpperArm', 'UpperArmTwist', 'Elbow', 'Forearm', 'ForearmTwist.01', 'ForearmTwist.02', 'Hand']
BONES += [f'{finger}.0{i}' for finger in FINGERS for i in (1, 2, 3)]


def matrix(rotation=np.eye(3), place=(0, 0, 0)):
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = rotation, place
    return m


def skeleton(limb):
    """名字 -> (父骨, 绑定时的世界矩阵)。手指 +Y 沿着指节，+X 朝掌心，+Z 朝拇指。"""
    half = Slerp([0, 1], Rotation.from_matrix(np.array([limb.upper[:3, :3], limb.fore[:3, :3]])))(.5).as_matrix()
    bones = {
        'UpperArm': ('Clavicle', limb.upper), 'Forearm': ('UpperArm', limb.fore), 'Hand': ('Forearm', limb.hand),
        'UpperArmTwist': ('UpperArm', limb.upper @ matrix(place=(0, .50, 0))),
        'Elbow': ('UpperArm', matrix(half, limb.elbow)),
        'ForearmTwist.01': ('Forearm', limb.fore @ matrix(place=(0, .17, 0))),
        'ForearmTwist.02': ('Forearm', limb.fore @ matrix(place=(0, .36, 0))),
    }
    for finger in FINGERS:
        for i, (at, turn) in enumerate(phalanges(finger)[0]):
            bones[f'{finger}.0{i + 1}'] = (f'{finger}.0{i}' if i else 'Hand', limb.hand @ matrix(turn, at))
    return bones


def average(faces, count):
    """每个点换成邻居平均值的矩阵。"""
    pairs = np.unique(np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0)
    a, b = np.r_[pairs[:, 0], pairs[:, 1]], np.r_[pairs[:, 1], pairs[:, 0]]
    near = sp.csr_matrix((np.ones(len(a)), (a, b)), shape=(count, count))
    return sp.diags(1 / np.maximum(np.asarray(near.sum(1)).ravel(), 1)) @ near


def spread(even, fixed, values):
    """定死一部分点的数值，其余沿着皮肤均匀过渡。"""
    count, free = len(fixed), ~fixed
    out = np.zeros((count, values.shape[1]))
    out[fixed] = values[fixed]
    system = sp.identity(count, format='csr') - even
    out[free] = spsolve(system[free][:, free].tocsc(), -(system[free][:, fixed] @ values[fixed])).reshape(free.sum(), -1)
    return out


def coordinates(hand, finger):
    """每个点沿手指走了多远（从第一节起点算）、朝掌心多少、朝拇指多少。"""
    spec, along = FINGERS[finger], unit(FINGERS[finger]['along'])
    first, turn = phalanges(finger)[0][1]
    r = hand - first
    return r @ along + spec['seg'][0], r @ turn[:, 0], r @ turn[:, 2]


def weights(limb, points, faces):
    """返回每个点跟哪四根骨头、各占多少。"""
    column = {name: i for i, name in enumerate(BONES)}
    out = np.zeros((len(points), len(BONES)))
    hand, even = limb.to_palm(points), average(faces, len(points))
    at = {finger: coordinates(hand, finger) for finger in FINGERS}
    # 四指：过了指缝各归各的，掌骨那头按左右远近分，中间沿皮肤过渡。
    off = np.stack([np.hypot(at[f][1], at[f][2]) for f in FOUR], 1)
    ahead = np.stack([at[f][0] for f in FOUR], 1)
    nearest = off.argmin(1)
    mine = np.eye(4)[nearest]
    past = np.take_along_axis(ahead, nearest[:, None], 1)[:, 0]
    tube = (past > .105) & (np.take_along_axis(off, nearest[:, None], 1)[:, 0] < .075)
    close = np.exp(-(np.stack([at[f][2] for f in FOUR], 1) / .046) ** 2) + 1e-9
    close /= close.sum(1, keepdims=True)
    behind = past < .005
    share = spread(even, tube | behind, np.where(tube[:, None], mine, close))
    # 拇指：过了掌指关节全归拇指，食指、手心中间、手腕不动。虎口像扇子一样，从食指到拇指一点点跟着张开。
    start, turn = phalanges('Thumb')[0][0]
    r = hand - start
    m, u, w = r @ turn[:, 1], r @ turn[:, 0], r @ turn[:, 2]
    toward, forward, _ = web.plane().T
    fan = np.degrees(np.arctan2(r @ toward, r @ forward))
    x, up, side = at['Thumb']
    outer = ((x > .205) & (np.hypot(up, side) < .085)) | ((m > .115) & (np.hypot(u, w) < .085) & (fan > 32))
    x, up, side = at['Index']
    index = (x > 0) & (np.abs(side) < .055) & (up > -.07) & ~outer
    still = (hand[:, 2] < -.050) | (hand[:, 1] < .012) | tube | index
    thumb = spread(even, outer | still, outer[:, None].astype(float))[:, 0]
    thumb = (thumb + smooth(thumb)) / 2
    palm = smooth((hand[:, 1] + .075) / .15)
    for i, finger in enumerate(FOUR):
        x, up, _ = at[finger]
        joints = np.cumsum(FINGERS[finger]['seg'])
        # 掌面的皮肤在横纹处才弯，手背一侧绕着关节弯。
        inner = smooth((up / .036 + 1) / 2)
        reach = smooth((x - (-.034 + .034 * inner)) / .072)
        second = smooth((x - joints[0] + (.031 - .009 * inner)) / (.062 - .018 * inner))
        third = smooth((x - joints[1] + (.028 - .008 * inner)) / (.056 - .016 * inner))
        part = share[:, i] * reach * (1 - thumb) * palm
        out[:, column[finger + '.01']] = part * (1 - second)
        out[:, column[finger + '.02']] = part * second * (1 - third)
        out[:, column[finger + '.03']] = part * second * third
    x = at['Thumb'][0]
    joints = np.cumsum(FINGERS['Thumb']['seg'])
    second, third = smooth((x - joints[0] + .038) / .076), smooth((x - joints[1] + .032) / .064)
    out[:, column['Thumb.01']] = thumb * palm * (1 - second)
    out[:, column['Thumb.02']] = thumb * palm * second * (1 - third)
    out[:, column['Thumb.03']] = thumb * palm * second * third
    out[:, column['Hand']] = np.clip(palm - out.sum(1), 0, 1)
    # 手臂：肘弯用只转一半的骨头撑住，翻掌的转动沿小臂逐段加上去。
    s = limb.along(points)
    k = smooth((s - (UPPER - .15)) / .30)
    upper, elbow, fore = (1 - k) ** 2, 2 * k * (1 - k), k ** 2
    twist = smooth((s - .50) / .20)  # 袖口里面的一段不跟着转，胳膊和袖口之间才不会露缝
    out[:, column['UpperArm']] = upper * (1 - twist) * (1 - palm)
    out[:, column['UpperArmTwist']] = upper * twist * (1 - palm)
    out[:, column['Elbow']] = elbow * (1 - palm)
    turned = np.clip((s - .82) / (1.20 - .82), 0, 1) * .85
    for i, name in enumerate(('Forearm', 'ForearmTwist.01', 'ForearmTwist.02')):
        out[:, column[name]] = fore * np.interp(turned, np.array([0, .40, .85]), np.eye(3)[i]) * (1 - palm)
    for _ in range(4):
        out = out + .5 * (even @ out - out)
    top = np.argsort(-out, 1)[:, :4]
    kept = np.take_along_axis(out, top, 1)
    kept[kept < .004] = 0
    kept /= kept.sum(1, keepdims=True)
    return top, kept
