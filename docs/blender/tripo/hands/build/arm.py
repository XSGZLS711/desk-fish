"""左手和左臂的外形：手掌、指缝取自样例，手指、手腕、手臂按断面重新接成光滑的管子。

改手的胖瘦长短，只改这里的 FINGERS 和 ARM 两张表。
手的坐标是手掌自己的：原点在腕关节，+Y 指向指根，+X 是掌心，+Z 是拇指一侧。单位同人物模型。
"""
from collections import defaultdict

import numpy as np
import trimesh
from scipy.interpolate import PchipInterpolator, RBFInterpolator

import sample
import subdivide

# at 掌指关节的位置，seg 三节的长度，fan 侧展、lift 背伸（度）。拇指直接写指向 axis 和指腹朝向 palm。
# thick、wide 依次是指缝、近侧关节、远侧关节、指腹处的厚和宽。
FINGERS = {
    'Index': dict(at=(.012, .302, .071), fan=4, lift=1, seg=(.142, .092, .078),
                  thick=(.092, .081, .071, .063), wide=(.085, .077, .069, .062)),
    'Middle': dict(at=(-.006, .334, -.005), fan=-1, lift=1, seg=(.152, .100, .082),
                   thick=(.094, .083, .073, .065), wide=(.087, .079, .071, .063)),
    'Ring': dict(at=(-.012, .311, -.079), fan=-7, lift=1, seg=(.139, .093, .078),
                 thick=(.090, .079, .069, .061), wide=(.083, .075, .067, .060)),
    'Little': dict(at=(-.016, .258, -.142), fan=-15, lift=1, seg=(.114, .073, .068),
                   thick=(.080, .069, .061, .054), wide=(.075, .066, .059, .053)),
    'Thumb': dict(at=(.046, .105, .030), axis=(.20, .66, .72), palm=(.50, .45, -.74), seg=(.162, .100, .090),
                  thick=(.102, .094, .086, .077), wide=(.100, .092, .085, .076)),
}
# 手臂的断面：离肩多远，掌背方向的半厚，拇指方向的半宽。肘在 UPPER，腕在 UPPER + FORE。
UPPER, FORE = .7507, .5132
ARM = np.array([[.36, .150, .152], [.50, .146, .149], [.62, .139, .142], [.72, .139, .142], [.80, .140, .143],
                [.88, .135, .139], [.96, .124, .129], [1.04, .110, .117], [1.12, .0975, .107], [1.19, .0875, .1005],
                [1.2339, .082, .097]])
half_thick, half_wide = PchipInterpolator(ARM[:, 0], ARM[:, 1]), PchipInterpolator(ARM[:, 0], ARM[:, 2])
# 手掌和手腕的断面：样例里的高度，她的高度，背侧、掌侧、小指侧、拇指侧。拇指侧空着时只对前三处。
PALM = ((-.0125, -.030, -.081, .079, -.097, .095), (-.004, .012, -.079, .083, -.100, .098),
        (.012, .075, -.076, .092, -.112, None), (.030, .160, -.072, .092, -.143, None),
        (.048, .242, -.066, .076, -.176, None))


def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def frame(finger):
    """手指的三个方向：沿着手指、朝掌心、朝拇指。"""
    spec = FINGERS[finger]
    if 'axis' in spec:
        along, palm = unit(spec['axis']), np.array(spec['palm'])
    else:
        fan, lift = np.radians(spec['fan']), np.radians(spec['lift'])
        along = unit([-np.sin(lift), np.cos(fan) * np.cos(lift), np.sin(fan) * np.cos(lift)])
        palm = np.array([1., 0, 0])
    palm = unit(palm - along * (palm @ along))
    return along, palm, np.cross(palm, along)


def fingertip(finger):
    """指尖开始收圆的位置，和圆头的半径。"""
    spec = FINGERS[finger]
    radius = spec['thick'][3] * .60
    return np.cumsum(spec['seg'])[-1] - radius, radius


def profile(finger):
    """返回 (断面函数, 各关节到指根的距离)。断面函数给出沿指 x 处的半厚、半宽，和中线往背侧偏多少。"""
    spec = FINGERS[finger]
    joints = np.cumsum(spec['seg'])
    first = [joints[0] * .72, joints[0] * 1.02] if finger == 'Thumb' else [joints[0] * .45, joints[0]]
    places = [-.1, *first, joints[1], joints[1] + spec['seg'][2] * .42, joints[-1]]
    thick, wide = (PchipInterpolator(places, np.r_[row[0], row, row[3] * .98] / 2) for row in (spec['thick'], spec['wide']))
    tip, radius = fingertip(finger)
    root = spec['thick'][0] / 2

    def shape(x):
        cap = np.sqrt(np.clip(1 - (np.clip((x - tip) / radius, 0, 1)) ** 2.15, 0, 1))
        # 指背保持平直，变细主要收在掌侧。
        return thick(x) * cap, wide(x) * cap, -.55 * (root - thick(np.minimum(x, tip)))

    return shape, joints


def warp(path):
    """把样例的手按对应点变成她的比例，返回 (顶点, 三角面, 权重, 权重每一列的骨头名)。"""
    points, faces, bones, weights, names = sample.left_hand(path)
    mesh = trimesh.Trimesh(points, faces, process=False)
    here, there = [], []

    def ring(at, along, new_at, new_along, new_palm, thick, wide, palm=(1, 0, 0), offset=0):
        """样例手指上切一圈，对到新手指同一处的断面。"""
        palm = unit(np.array(palm, float) - np.dot(palm, along) * along)
        side, new_side = np.cross(palm, along), np.cross(new_palm, new_along)
        loop = sample.section(mesh, at, along, at) - at
        low, high = (loop @ palm).min(), (loop @ palm).max()
        left, right = (loop @ side).min(), (loop @ side).max()
        center = at + palm * (low + high) / 2 + side * (left + right) / 2
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1), (.707, .707), (.707, -.707), (-.707, .707), (-.707, -.707), (0, 0)):
            here.append(center + palm * a * (high - low) / 2 + side * b * (right - left) / 2)
            there.append(new_at + new_palm * (a * thick / 2 + offset) + new_side * b * wide / 2)

    for finger, spec in FINGERS.items():
        a, b, c, end = (bones[finger + k] for k in ('1', '2', '3', '3_end'))
        along, palm, _ = frame(finger)
        at = np.array(spec['at'])
        shape, joints = profile(finger)
        b2, c2, end2 = (at + along * x for x in joints)
        thumb = finger == 'Thumb'
        # 每一项是样例的一段、她的同一段，和切在这一段的几成处。
        cuts = [] if thumb else [(a, b, at, b2, .55), (a, b, at, b2, .97)]
        cuts += [(b, c, b2, c2, .5), (b, c, b2, c2, .97), (c, end, c2, end2, .36)]
        for p, q, p2, q2, k in cuts:
            spot = p2 + (q2 - p2) * k
            thick, wide, offset = shape((spot - at) @ along)
            ring(p + (q - p) * k, unit(q - p), spot, along, palm, 2 * thick, 2 * wide,
                 (.55, .30, -.78) if thumb else (1, 0, 0), offset)
        here.append(end)
        there.append(end2 - along * .004)
        if thumb:
            here.append(b)
            there.append(b2)
        else:
            here.extend([a + [-.0062, 0, 0], a + [.0165, 0, 0]])
            there.extend([at + [-.058, 0, 0], at + [.070, 0, 0]])
    for y, y2, back, front, little, thumb in PALM:
        loop = sample.section(mesh, [0, y, 0], [0, 1, 0], np.array([0, y, 0]))
        low, high = loop.min(0), loop.max(0)
        if thumb is None:
            here.extend([[0, y, low[2]], [low[0], y, 0], [.0145, y, -.012]])
            there.extend([[0, y2, little], [back, y2, -.015], [front * .80, y2, -.055]])
            continue
        middle = (low + high) / 2
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1), (.72, .72), (.72, -.72), (-.72, .72), (-.72, -.72)):
            here.append([middle[0] + a * (high[0] - low[0]) / 2, y, middle[2] + b * (high[2] - low[2]) / 2])
            there.append([(back + front) / 2 + a * (front - back) / 2, y2, (little + thumb) / 2 + b * (thumb - little) / 2])
    # 4.3 约是她和样例的大小之比。先放到差不多大，平滑量才有意义。
    move = RBFInterpolator(np.array(here, float) * 4.3, np.array(there, float), kernel='thin_plate_spline', smoothing=3e-4)
    used = [i for i in range(len(names)) if weights[:, i].max() > 1e-4]
    weights = weights[:, used]
    weights /= weights.sum(1, keepdims=True)
    return move(points * 4.3), faces, weights, [names[i].replace('J_Bip_L_', '') for i in used]


def border(faces):
    """沿着缺口走一圈，按三角面的方向返回点的编号。"""
    edges = {(face[a], face[(a + 1) % 3]) for face in faces for a in range(3)}
    after = {a: b for face in faces for a, b in ((face[0], face[1]), (face[1], face[2]), (face[2], face[0])) if (b, a) not in edges}
    return walk(after, next(iter(after)))


def walk(after, start):
    loop = [start]
    while after[loop[-1]] != start:
        loop.append(after[loop[-1]])
    return loop


def bridge(last, now, turn):
    """两圈点之间接一排三角面，斜边左右交替。"""
    count, faces = len(last), []
    for j in range(count):
        a, b, c, d = last[j], last[(j + 1) % count], now[j], now[(j + 1) % count]
        faces += [(a, b, d), (a, d, c)] if (turn + j) % 2 else [(a, b, c), (b, d, c)]
    return faces


def loft_fingers(points, faces, weights, keys):
    """样例的指甲有折边，细分后会起毛刺。从指缝往外按断面重接整根手指，关节处圈数加密。"""
    points, weights = list(points), list(weights)
    faces = np.array(faces)
    for finger, spec in FINGERS.items():
        thumb = finger == 'Thumb'
        at = np.array(spec['at'])
        along, palm, side = frame(finger)
        shape, joints = profile(finger)
        tip, radius = fingertip(finger)
        now, shares = np.array(points), np.array(weights)
        x = (now - at) @ along
        own = sum(shares[:, keys.index(finger + k)] for k in '123') > .5
        near = np.hypot((now - at) @ palm, (now - at) @ side) < (.12 if thumb else .085)
        cut = joints[0] * (1.18 if thumb else .56)
        keep = ~(own & near & (x > cut))[faces].any(1)
        kept = faces[keep]
        gone = {(face[a], face[(a + 1) % 3]) for face in faces[~keep] for a in range(3)}
        left = {(face[a], face[(a + 1) % 3]) for face in kept for a in range(3)}
        after = {b: a for a, b in gone if (b, a) in left and (a, b) not in left}
        loop = np.array(walk(after, min(after)))
        count = len(loop)
        assert count == len(after), (finger, count, len(after))
        rim = now[loop]
        reach = (rim - at) @ along
        middle = shape(np.array([cut]))[2][0]
        angle = np.unwrap(np.arctan2((rim - at) @ side, (rim - at) @ palm - middle))
        even = angle.mean() + np.sign(angle[-1] - angle[0]) * (np.arange(count) - (count - 1) / 2) * 2 * np.pi / count
        second, third = joints[0], joints[1]
        ends = (tip, tip + .55 * radius, tip + .86 * radius)
        if thumb:
            rings = [(reach.mean() + third - .018) / 2, third - .018, third, third + .018, (third + .018 + tip) / 2, *ends]
        else:
            rings = [(reach.max() + second - .019) / 2, second - .019, second, second + .019, (second + third) / 2,
                     third - .016, third, third + .016, (third + .016 + tip) / 2, *ends]
        row = np.zeros(len(keys))
        row[keys.index(finger + '1')] = 1
        last, fresh = loop, []
        for i, q in enumerate(rings):
            # 头几圈从剪开的边慢慢变成均匀的一圈。
            k = smooth((i + 1) / 3)
            turn = angle * (1 - k) + even * k
            thick, wide, offset = (float(v) for v in shape(np.array(min(q, tip))))
            if q > tip:
                shrink = np.sqrt(1 - ((q - tip) / radius) ** 2)
                thick, wide = thick * shrink, wide * shrink
            center = at + along * q + palm * offset
            start = len(points)
            points += list(center + palm * (thick * np.cos(turn))[:, None] + side * (wide * np.sin(turn))[:, None])
            weights += [row.copy() for _ in range(count)]
            ring = start + np.arange(count)
            fresh += bridge(last, ring, i)
            last = ring
        points.append(at + along * joints[-1] + palm * float(shape(np.array(tip))[2]))
        weights.append(row)
        fresh += [(last[j], last[(j + 1) % count], len(points) - 1) for j in range(count)]
        faces = np.concatenate([kept, np.array(fresh)[:, ::-1]])
    points, weights = np.array(points), np.array(weights)
    used = np.unique(faces)
    order = np.full(len(points), -1)
    order[used] = np.arange(len(used))
    return points[used], order[faces], weights[used]


class Limb:
    """两臂平伸时左臂的位置，来自人物模型的绑定矩阵。沿臂的距离 s 从肩算起。"""

    def __init__(self, bind):
        self.upper, self.fore, self.hand = bind['UpperArm.L'], bind['Forearm.L'], bind['Hand.L']
        self.shoulder, self.elbow, self.wrist = (m[:3, 3] for m in (self.upper, self.fore, self.hand))
        self.up, self.down = unit(self.elbow - self.shoulder), unit(self.wrist - self.elbow)

    def to_model(self, points):
        return np.asarray(points) @ self.hand[:3, :3].T + self.hand[:3, 3]

    def to_palm(self, points):
        return (np.asarray(points) - self.hand[:3, 3]) @ self.hand[:3, :3]

    def along(self, points):
        """每个点沿手臂在多远。"""
        lower = UPPER + (points - self.elbow) @ self.down
        upper = (points - self.shoulder) @ self.up
        return np.where(lower > UPPER, lower, np.where(upper < UPPER, upper, UPPER))

    def spine(self, s):
        """手臂中线：上臂、前臂两段直线，在肘部圆滑相接。返回点、沿臂、朝掌心、朝拇指的方向。"""
        s = np.atleast_1d(np.asarray(s, float))
        k = smooth((s - (UPPER - .12)) / .24)[:, None]
        points = (self.shoulder + self.up * s[:, None]) * (1 - k) + (self.elbow + self.down * (s - UPPER)[:, None]) * k
        along = self.up * (1 - k) + self.down * k
        along /= np.linalg.norm(along, axis=1, keepdims=True)
        # 掌心方向从前臂骨过渡到手骨。
        k = smooth((s - (UPPER + .25)) / .27)[:, None]
        palm = self.fore[:3, 0] * (1 - k) + self.hand[:3, 0] * k
        palm = palm - along * (palm * along).sum(1, keepdims=True)
        palm /= np.linalg.norm(palm, axis=1, keepdims=True)
        return points, along, palm, np.cross(palm, along)


def loft_arm(limb, points, faces, weights, keys):
    """从手腕的缺口往上接手臂，一直接进袖子里，再细分一次。"""
    points = limb.to_model(points)
    rim = np.array(border(faces))
    count = len(rim)
    center, _, palm, side = limb.spine([1.2339])
    out = points[rim] - center[0]
    angle = np.unwrap(np.arctan2(out @ side[0], out @ palm[0]))
    even = angle.mean() + np.sign(angle[-1] - angle[0]) * (np.arange(count) - (count - 1) / 2) * 2 * np.pi / count
    rings = [1.175, 1.115, 1.055, .995, .94, .885, .84, .795, .7507, .706, .66, .60, .53, .45, .37]
    row = np.zeros((1, len(keys)))
    row[0, keys.index('LowerArm')] = 1
    all_points, all_faces, last = [points], [faces], rim
    for i, s in enumerate(rings):
        k = smooth((i + 1) / 4)
        turn = angle * (1 - k) + even * k
        center, _, palm, side = limb.spine([s])
        all_points.append(center + palm * (half_thick(s) * np.cos(turn))[:, None] + side * (half_wide(s) * np.sin(turn))[:, None])
        ring = len(points) + i * count + np.arange(count)
        new = []
        for j in range(count):
            a, b, c, d = last[j], last[(j + 1) % count], ring[j], ring[(j + 1) % count]
            new += [[b, a, c], [b, c, d]] if (i + j) % 2 else [[b, a, d], [a, c, d]]
        all_faces.append(np.array(new))
        last = ring
    all_points.append(limb.spine([rings[-1] - .05])[0])
    cap = len(points) + len(rings) * count
    all_faces.append(np.array([[last[(j + 1) % count], last[j], cap] for j in range(count)]))
    points, faces = np.concatenate(all_points), np.concatenate(all_faces)
    weights = np.concatenate([weights, np.repeat(row, len(rings) * count + 1, 0)])
    finer, faces = subdivide.matrix(faces, len(points))
    return finer @ points, faces, finer @ weights


def polish(limb, points, faces, weights, keys):
    """手指按断面收圆，手掌磨平折面，手臂收到中线周围。返回 (顶点, 每根手指收圆的程度)。"""
    even = subdivide.average(faces, len(points))
    hand = limb.to_palm(points)
    fingers = {}
    for finger, spec in FINGERS.items():
        thumb = finger == 'Thumb'
        at = np.array(spec['at'])
        along, palm, side = frame(finger)
        shape, joints = profile(finger)
        x = (hand - at) @ along
        low, high = (1.18, 1.5) if thumb else (.56, .82)
        near = np.hypot((hand - at) @ palm, (hand - at) @ side) < (.10 if thumb else .075)
        if thumb:
            near &= x > joints[0] * .2
        own = sum(weights[:, keys.index(finger + k)] for k in '123' if finger + k in keys)
        fingers[finger] = smooth((x / joints[0] - low) / (high - low)) * near * (own > .45)

    def round_off(hand):
        for finger, amount in fingers.items():
            at = np.array(FINGERS[finger]['at'])
            along, palm, side = frame(finger)
            shape, _ = profile(finger)
            tip, radius = fingertip(finger)
            i = np.flatnonzero(amount > 0)
            r = hand[i] - at
            x = r @ along
            thick, wide, offset = shape(np.minimum(x, tip))
            u, v = r @ palm - offset, r @ side
            g = np.sqrt((u / thick) ** 2 + (v / wide) ** 2) + 1e-9
            tube = at + x[:, None] * along + (u / g + offset)[:, None] * palm + (v / g)[:, None] * side
            # 指尖从指腹中心往外撑成半个椭球。
            z = np.maximum(x - tip, 0) / radius
            e = (np.abs(u / thick) ** 2.2 + np.abs(v / wide) ** 2.2 + z ** 2.2) ** (1 / 2.2) + 1e-9
            ball = at + (tip + np.maximum(x - tip, 0) / e)[:, None] * along + (u / e + offset)[:, None] * palm + (v / e)[:, None] * side
            hand[i] += (np.where((x > tip)[:, None], ball, tube) - hand[i]) * amount[i, None]
        return hand

    rounded = np.max(list(fingers.values()), 0)
    for _ in range(14):
        hand = round_off(hand)
        hand += (even @ hand - hand) * (.5 * rounded)[:, None]
    hand = round_off(hand)
    # 手掌先收再放，去掉折面而不缩小。
    palm_only = (1 - rounded) * smooth((hand[:, 1] + .02) / .05)
    for _ in range(8):
        hand += (even @ hand - hand) * (.50 * palm_only)[:, None]
        hand -= (even @ hand - hand) * (.52 * palm_only)[:, None]
    points = limb.to_model(hand)
    s = limb.along(points)
    amount, inside = 1 - smooth((s - 1.13) / .10), smooth((s - .345) / .02)
    for _ in range(6):
        points = points + (even @ points - points) * (.5 * (1 - smooth((s - 1.26) / .06)) * inside)[:, None]
        s = limb.along(points)
        center, along, palm, side = limb.spine(s)
        out = points - center
        out = out - along * (out * along).sum(1, keepdims=True)
        turn = np.arctan2((out * side).sum(1), (out * palm).sum(1))
        at = np.clip(s, .36, 1.2339)
        goal = center + palm * (half_thick(at) * np.cos(turn))[:, None] + side * (half_wide(at) * np.sin(turn))[:, None]
        points = points + (goal - points) * (amount * inside)[:, None]
    return points, fingers


def build(path, bind):
    """返回 (手臂的位置, 顶点, 三角面, 样例带来的权重, 权重列名, 每根手指收圆的程度)。"""
    limb = Limb(bind)
    points, faces, weights, keys = warp(path)
    points, faces, weights = loft_fingers(points, faces, weights, keys)
    points, faces, weights = loft_arm(limb, points, faces, weights, keys)
    points, fingers = polish(limb, points, faces, weights, keys)
    return limb, points, faces, weights, keys, fingers
