"""手臂的骨头、权重、法线和颜色。只算左边，右边由 graft.py 镜像。"""
import numpy as np
from scipy.spatial.transform import Rotation, Slerp

import subdivide
from arm import FINGERS, UPPER, fingertip, frame, profile, smooth

FOUR = ('Index', 'Middle', 'Ring', 'Little')
BONES = ['UpperArm', 'UpperArmTwist', 'Elbow', 'Forearm', 'ForearmTwist.01', 'ForearmTwist.02', 'Hand']
BONES += [f'{finger}.0{i}' for finger in FINGERS for i in (1, 2, 3)]


def matrix(rotation=np.eye(3), place=(0, 0, 0)):
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = rotation, place
    return m


def skeleton(limb):
    """名字 -> (父骨, 两臂平伸时的世界矩阵)。手指 +Y 沿着指节，+X 朝掌心，+Z 朝拇指。"""
    half = Slerp([0, 1], Rotation.from_matrix(np.array([limb.upper[:3, :3], limb.fore[:3, :3]])))(.5).as_matrix()
    bones = {
        'UpperArm': ('Clavicle', limb.upper), 'Forearm': ('UpperArm', limb.fore), 'Hand': ('Forearm', limb.hand),
        'UpperArmTwist': ('UpperArm', limb.upper @ matrix(place=(0, .50, 0))),
        'Elbow': ('UpperArm', matrix(half, limb.elbow)),
        'ForearmTwist.01': ('Forearm', limb.fore @ matrix(place=(0, .17, 0))),
        'ForearmTwist.02': ('Forearm', limb.fore @ matrix(place=(0, .36, 0))),
    }
    for finger, spec in FINGERS.items():
        along, palm, side = frame(finger)
        at = limb.hand @ matrix(np.stack([palm, along, side], 1), spec['at'])
        for i in range(3):
            bones[f'{finger}.0{i + 1}'] = (f'{finger}.0{i}' if i else 'Hand', at)
            at = at @ matrix(place=(0, spec['seg'][i], 0))
    return bones


def weights(limb, points, faces, sampled, keys):
    """返回每个点跟哪四根骨头、各占多少。"""
    column = {name: i for i, name in enumerate(BONES)}
    out = np.zeros((len(points), len(BONES)))
    hand, even = limb.to_palm(points), subdivide.average(faces, len(points))
    own = {finger: sum(sampled[:, keys.index(finger + k)] for k in '123') for finger in FINGERS}
    # 指根：按离各指中线的远近分，指缝由两边平分，过了指缝只跟自己那根。
    reach, close, x = {}, {}, {}
    for finger in FOUR:
        along, _, side = frame(finger)
        r = hand - np.array(FINGERS[finger]['at'])
        x[finger] = r @ along
        reach[finger] = smooth((x[finger] + .050) / .130)
        close[finger] = np.exp(-(np.abs(r @ side) / .047) ** 2)
    total = sum(close.values()) + 1e-9
    past = np.max([smooth((x[finger] - .078) / .022) * (own[finger] > .5) for finger in FOUR], 0)
    share = {finger: reach[finger] * (close[finger] / total * (1 - past) + (own[finger] > .5).astype(float) * past) for finger in FOUR}
    # 拇指根取样例的权重，磨匀。
    along, _, _ = frame('Thumb')
    x = (hand - np.array(FINGERS['Thumb']['at'])) @ along
    thumb = own['Thumb'].copy()
    for _ in range(10):
        thumb = thumb + .6 * (even @ thumb - thumb)
    thumb = np.where(own['Thumb'] > .98, np.maximum(thumb, smooth((x - .05) / .11)), thumb)
    thumb = np.clip(np.maximum(thumb, smooth((x - .12) / .06) * (own['Thumb'] > .5)), 0, 1)
    for finger in FOUR:
        share[finger] = share[finger] * (1 - thumb * (1 - (own[finger] > .9)))
    share['Thumb'] = thumb
    palm = smooth((hand[:, 1] + .080) / .16)
    for finger, spec in FINGERS.items():
        along, _, _ = frame(finger)
        x = (hand - np.array(spec['at'])) @ along
        joints = np.cumsum(spec['seg'])
        soft = .040 if finger == 'Thumb' else .034
        second = smooth((x - (joints[0] - soft)) / (2 * soft))
        third = smooth((x - (joints[1] - soft * .86)) / (1.72 * soft))
        part = share[finger] * palm
        out[:, column[finger + '.01']] = part * (1 - second)
        out[:, column[finger + '.02']] = part * second * (1 - third)
        out[:, column[finger + '.03']] = part * second * third
    out[:, column['Hand']] = np.clip(palm - out.sum(1), 0, 1)
    # 手臂：肘弯用只转一半的骨头撑住，翻掌的转动沿小臂逐段加上去。
    s = limb.along(points)
    k = smooth((s - (UPPER - .15)) / .30)
    upper, elbow, fore = (1 - k) ** 2, 2 * k * (1 - k), k ** 2
    twist = smooth((s - .38) / .26)
    out[:, column['UpperArm']] = upper * (1 - twist) * (1 - palm)
    out[:, column['UpperArmTwist']] = upper * twist * (1 - palm)
    out[:, column['Elbow']] = elbow * (1 - palm)
    turned = np.clip((s - .82) / (1.20 - .82), 0, 1) * .85
    for i, name in enumerate(('Forearm', 'ForearmTwist.01', 'ForearmTwist.02')):
        out[:, column[name]] = fore * np.interp(turned, np.array([0, .40, .85]), np.eye(3)[i]) * (1 - palm)
    for _ in range(3):
        out = out + .5 * (even @ out - out)
    top = np.argsort(-out, 1)[:, :4]
    kept = np.take_along_axis(out, top, 1)
    kept[kept < .004] = 0
    kept /= kept.sum(1, keepdims=True)
    return top, kept


def normals(points, faces):
    a, b, c = (points[faces[:, i]] for i in range(3))
    each = np.cross(b - a, c - a)
    out = np.zeros_like(points)
    for i in range(3):
        np.add.at(out, faces[:, i], each)
    out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-12
    even = subdivide.average(faces, len(points))
    for _ in range(2):
        out = out + .6 * (even @ out - out)
        out /= np.linalg.norm(out, axis=1, keepdims=True)
    return out


def colors(limb, points):
    """沿用原来的肤色（线性值）。指尖、指节、掌心略红，指甲点一层淡粉。"""
    skin, rose, nail = np.array([.998, .700, .585]), np.array([.990, .560, .455]), np.array([1., .60, .555])
    hand = limb.to_palm(points)
    red = .10 * smooth((hand[:, 1] - .02) / .2)
    layers = []
    for finger, spec in FINGERS.items():
        along, palm, side = frame(finger)
        shape, joints = profile(finger)
        r = hand - np.array(spec['at'])
        x, up, across = r @ along, r @ palm, r @ side
        near = np.hypot(up, across) < .075
        if finger == 'Thumb':
            near &= x > joints[0]
        red = np.maximum(red, near * (.75 * smooth((x - (joints[-1] - .075)) / .07)))
        red = np.maximum(red, ((-up > 0) & near) * .32 * np.exp(-((x - joints[0]) / .022) ** 2))
        if finger != 'Thumb':
            red = np.maximum(red, (-up > 0) * (np.abs(across) < .05) * .30 * np.exp(-((x + .004) / .030) ** 2 - (across / .030) ** 2))
        thick, wide, offset = (float(v) for v in shape(np.array(fingertip(finger)[0])))
        z = np.sqrt(((x - (joints[-1] - .040)) / .030) ** 2 + (across / (wide * .72)) ** 2)
        layers.append((1 - smooth((z - .82) / .30)) * smooth((-(up - offset) / thick - .45) / .25) * .9)
    out = skin + (rose - skin) * red[:, None]
    for layer in layers:
        out = out + (nail - out) * layer[:, None]
    return np.c_[out, np.ones(len(out))]
