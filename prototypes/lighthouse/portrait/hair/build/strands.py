"""躺下以后换上的那一副长发：一缕一条线，线上十几个点，发面跟着线弯。

站着时这些点照平时那副骨架摆，和原来看不出差别。往后靠时一个一个落到 lay.py 铺好的位置，见 ../strands/。
发面上每一点记着自己挨着线上哪一处、离线多远：站着一份，每个躺姿各一份。
"""
import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree

import bones
from head import bearing, smooth, unit
from lay import ACROSS, EDGE, FADE, FRONT, LINES, REAR, RING, ROOTED, SIZE, WALL, Cloth, Lock, blur
from mesh import Shade

JOINTS = 14                     # 一条线上几个点
ROOT = 2                        # 头两个点钉在头上
REACH = .3                      # 离线多远存成十六位整数，满格是这么多米。strands/skin.mjs 里是同一个数


def basis(j, n=JOINTS):
    """线上 j 处的位置和走向是各点按多少合起来的。Catmull-Rom，两头各顺着延长一个点。着色器里是同一条式子。"""
    j = np.asarray(j, float)
    k = np.clip(np.floor(j).astype(int), 0, n - 2)
    f = j - k
    place = np.stack([-f + 2 * f**2 - f**3, 2 - 5 * f**2 + 3 * f**3, f + 4 * f**2 - 3 * f**3, -f**2 + f**3], -1) / 2
    slope = np.stack([-1 + 4 * f - 3 * f**2, -10 * f + 9 * f**2, 1 + 8 * f - 9 * f**2, -2 * f + 3 * f**2], -1) / 2
    out = []
    for part in (place, slope):
        m = np.zeros((*j.shape, n + 2))
        for i in range(4):
            np.put_along_axis(m, (k + i)[..., None], part[..., i:i + 1], -1)
        first, last = m[..., :1], m[..., -1:]
        m = m[..., 1:-1].copy()
        m[..., 0:1] += 2 * first
        m[..., 1:2] -= first
        m[..., -1:] += 2 * last
        m[..., -2:-1] -= last
        out.append(m)
    return out


def carried(v, a, b):
    """走向从 a 转到 b，横着的方向 v 跟着转过去。"""
    return v - (v * b).sum(-1, keepdims=True) / np.maximum(1e-3, 1 + (a * b).sum(-1, keepdims=True)) * (a + b)


def inward(axes, v):
    """屋里的方向换成 axes 里横着、朝外、顺着三个方向上各多少。每行一组方向，管这一行的所有点。"""
    return np.einsum('rij,rkj->rki', axes, v)


class Line:
    """一条线：点在哪，横着朝哪。"""

    def __init__(self, points, sides):
        self.points, self.sides = points, sides

    def frame(self, j):
        """j 处的位置，和横着、朝外、顺着三个方向（按行排）。横着的方向在前后两点之间匀着变，再和走向摆正。"""
        p, d = (m @ self.points for m in basis(j))
        t = unit(d)
        k = np.clip(np.floor(j).astype(int), 0, len(self.sides) - 2)
        f = (j - k)[:, None]
        a = self.sides[k] * (1 - f) + self.sides[k + 1] * f
        a = unit(a - (a * t).sum(1, keepdims=True) * t)
        return p, np.stack([a, np.cross(t, a), t], 1)

    def local(self, j, ring):
        """每行一圈点，离线上 j 处多远。"""
        p, axes = self.frame(j)
        return inward(axes, ring - p[:, None])


class Rows:
    """一缕每行的中点，横着、朝外、顺着的方向，半宽和半厚。"""

    def __init__(self, ring, hand):
        left, right = ring[:, 0].copy(), ring[:, FRONT - 1].copy()
        front, back = ring[:, FRONT // 2], ring[:, FRONT + REAR // 2]
        self.p = (left + right + front + back) / 4
        self.t = unit(blur(np.gradient(self.p, axis=0), 1.))
        wide = np.linalg.norm(right - left, axis=1)
        # 梢头收成一个点，量不出朝向，照上面一行的。
        for i in range(1, len(wide)):
            if wide[i] < .04 * wide.max():
                left[i], right[i] = left[i - 1], right[i - 1]
        a = unit(blur(unit(right - left), .8)) * hand
        self.a = unit(a - (a * self.t).sum(1, keepdims=True) * self.t)
        self.half = np.maximum(wide / 2, .06 * wide.max())
        n = np.cross(self.t, self.a)
        deep = np.abs(((front - back) * n).sum(1)) / 2
        self.deep = np.maximum(blur(deep, 1.), .1 * deep.max())

    def local(self, ring):
        return inward(np.stack([self.a, np.cross(self.t, self.a), self.t], 1), ring - self.p[:, None])


def landed(own, laid, side, head, cloth, hand):
    """一缕在某个躺姿里每行的中点、横着的方向，和从站着时翻过来多少。近头的几行从跟着头走慢慢转到贴着布面。"""
    turned = head.matrix[:3, :3] / np.linalg.norm(head.matrix[:3, :3], axis=0)
    free = Rows(laid.free, hand)
    share = laid.share[:, None]
    p = head.carry(own.p / SIZE) * (1 - share) + free.p * share
    low = cloth.look(cloth.clear, p[:, 0], p[:, 2]) + .5 * free.deep + .001
    on = (laid.share > .02) & (p[:, 0] > EDGE)
    p[on, 1] += blur(np.maximum(0, low - p[:, 1]), .8)[on]
    t = unit(blur(np.gradient(p, axis=0), .7))
    a, b = carried(own.a @ turned.T, own.t @ turned.T, t), carried(free.a, free.t, t)
    # 外面那层原来朝下，要翻到朝上。都从床头那一侧翻过来，挨着的几缕才不会各翻各的。
    angle = np.arctan2((np.cross(a, b) * t).sum(1), (a * b).sum(1)) * side
    middle = np.argmin(np.abs(laid.share - .5))
    angle[middle] = (angle[middle] + np.pi / 2) % (2 * np.pi) - np.pi / 2
    for order in (range(middle + 1, LINES), range(middle - 1, -1, -1)):
        for i in order:
            near = angle[i - 1 if i > middle else i + 1]
            angle[i] += 2 * np.pi * np.round((near - angle[i]) / (2 * np.pi))
    roll = (angle * side * laid.share)[:, None]
    return p, unit(a * np.cos(roll) + np.cross(t, a) * np.sin(roll)), free, roll[:, 0]


def place(curves):
    """十几个点放在哪几行最能照顾到每一种样子：先按弯得多急分，再一个个挪着试。返回行号和各样子的点。"""
    y = np.concatenate(curves, 1)
    bent = sum(np.linalg.norm(np.gradient(np.gradient(c, axis=0), axis=0), axis=1)**.5 for c in curves) + .02
    along = np.r_[0, np.cumsum((bent[ROOTED:-1] + bent[ROOTED + 1:]) / 2)]
    at = np.interp(np.linspace(0, along[-1], JOINTS - ROOT + 1)[1:], along, np.arange(ROOTED, LINES))
    rows = np.r_[0, ROOTED - 1, np.maximum(np.round(at), np.arange(JOINTS - ROOT) + ROOTED)].astype(int)
    for i in range(JOINTS - 2, 1, -1):
        rows[i] = min(rows[i], rows[i + 1] - 1)

    def fit(rows):
        j = np.stack([np.interp(np.arange(LINES), r, np.arange(JOINTS)) for r in rows])
        m = basis(j)[0]
        mt = m.transpose(0, 2, 1)
        points = np.linalg.solve(mt @ m + 1e-6 * np.eye(JOINTS), mt @ y)
        off = (m @ points - y).reshape(len(rows), LINES, -1, 3)
        return points, ((off**2).sum(-1)**2).sum((1, 2))
    best = fit(rows[None])[1][0]
    while True:
        tries = []
        for i in range(ROOT, JOINTS - 1):
            for step in (-3, -2, -1, 1, 2, 3):
                if rows[i - 1] < rows[i] + step < rows[i + 1]:
                    tries.append(rows.copy())
                    tries[-1][i] += step
        cost = fit(np.array(tries))[1]
        if cost.min() > best * .995:
            return rows, fit(rows[None])[0][0]
        rows, best = tries[cost.argmin()], cost.min()


def tube(p, slices=40):
    """耳下的一绺没有行列，量出中线，配上前后两面。"""
    level = np.linspace(p[:, 1].max() - .02, p[:, 1].min() + .02, slices)
    mid, near = [], []
    for y in level:
        m = np.abs(p[:, 1] - y) < .09
        mid.append(p[m].mean(0) if m.any() else mid[-1])
        near.append(p[np.abs(p[:, 1] - y).argsort()[:60]])
    mid = blur(np.array(mid), 2)
    t = unit(np.gradient(mid, axis=0))
    out = unit(mid * [1, 0, 1])
    a = unit(np.cross(t, out))
    n = np.cross(a, t)
    n *= np.sign((n * out).sum(1).mean())
    half = np.array([max(.05, np.abs(((q - m) * v).sum(1)).max()) for q, m, v in zip(near, mid, a)])
    thick = np.array([max(.03, np.abs(((q - m) * v).sum(1)).max()) for q, m, v in zip(near, mid, n)])
    front = mid[:, None] + a[:, None] * (np.linspace(-1, 1, 9) * half[:, None])[..., None] + n[:, None] * thick[:, None, None]
    return Lock(front, front - 2 * n[:, None] * thick[:, None, None])


class Threads:
    """铺好的每一缕配一条线。strands 是 lay.spread 返回的，poses 里每个是（头，布面）。"""

    def __init__(self, strands, skeleton, poses):
        self.strands, self.cloths = strands, [cloth for _, cloth in poses]
        # 每一缕：站着时的线，各躺姿的线，每行挨着线上哪一处，每点的半宽，跟着哪几根骨头。
        self.rest, self.laid, self.j, self.half, self.skin = [], [], [], [], []
        # 每点在各躺姿里有几成在布面上，翻过来多少。每行一圈点站着时、各躺姿里离线多远。
        self.share, self.roll, self.still, self.flat = [], [], [], []
        for s in strands:
            own, hand = Rows(s.rest * SIZE, s.grid.hand), s.grid.hand
            lands = [landed(own, laid, s.side, *pose, hand) for laid, pose in zip(s.laid, poses)]
            # 横着的方向也算进去，拧得急的地方点放密一点。
            rows, points = place([own.p, own.a * .012] + [v for p, a, *_ in lands for v in (p, a * .012)])
            j = np.interp(np.arange(LINES), rows, np.arange(JOINTS))
            rest, *lines = (Line(points[:, i:i + 3], unit(points[:, i + 3:i + 6])) for i in range(0, points.shape[1], 6))
            still, flat = rest.local(j, s.rest * SIZE), []
            for line, laid, (_, _, free, _) in zip(lines, s.laid, lands):
                share, near = laid.share[:, None, None], smooth(laid.share, .90, .985)[:, None, None]
                flat.append((still * (1 - share) + free.local(laid.free) * share) * (1 - near) + line.local(j, laid.free) * near)
            half = np.maximum(own.half[rows], .35 * own.half.max())
            self.rest.append(rest)
            self.laid.append(lines)
            self.j.append(j)
            self.half.append(half)
            self.skin.append(weigh(s, skeleton, rest, half))
            self.share.append([laid.share[rows] for laid in s.laid])
            self.roll.append([roll[rows] for *_, roll in lands])
            self.still.append(still)
            self.flat.append(flat)

    def settled(self, c, k=0):
        """第 c 缕在第 k 个躺姿里的样子，和画室里躺稳时一样。"""
        p, axes = self.laid[c][k].frame(self.j[c])
        at = p[:, None] + np.einsum('rij,rki->rkj', axes, self.flat[c][k])
        cloth = self.cloths[k]
        low = cloth.look(cloth.bare, at[..., 0], at[..., 2]) + .002
        at[..., 1] = np.where(at[..., 0] > EDGE, np.maximum(at[..., 1], low), at[..., 1])
        return at


def weigh(s, skeleton, line, half):
    """站着时每个点，和它旁边半个身位的地方，各跟着平时那副骨架的哪几根。"""
    if isinstance(s.lock, str):
        follow = skeleton.ear
    else:
        q = s.grid.front.reshape(-1, 3)
        low = q[:, 1] < .4
        right = np.median(bearing(q[low] if low.any() else q)[0]) > bones.ANGLES[bones.BACK - 1] / 2
        follow = lambda q: skeleton.half(q, 1 if right else -1)
    return [follow(q / SIZE) for q in (line.points, line.points + line.sides * half[:, None])]


def ring_normals(ring):
    n = unit(np.cross(np.gradient(ring, axis=0), np.roll(ring, -1, 1) - np.roll(ring, 1, 1)))
    return n * np.sign(((ring - ring.mean(1, keepdims=True)) * n).sum(-1).mean())


def faces(ring, n):
    """一圈一圈的点连成面，正反和法线对上。"""
    rows, cols = ring.shape[:2]
    i, j = np.arange(rows - 1)[:, None], np.arange(cols)[None]
    a, b = i * cols + j, i * cols + (j + 1) % cols
    f = np.concatenate([np.stack([a, a + cols, b], -1).reshape(-1, 3), np.stack([b, a + cols, b + cols], -1).reshape(-1, 3)])
    p = ring.reshape(-1, 3)
    out = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    return f[:, ::-1] if (out * n.reshape(-1, 3)[f].sum(1)).sum() < 0 else f


def dense(ring):
    """插密一倍，填进一厘米的小格子时不漏。"""
    ring = np.concatenate([ring, (ring[:-1] + ring[1:]) / 2])
    return np.concatenate([ring, (ring + np.roll(ring, -1, 1)) / 2], 1).reshape(-1, 3)


def short(v):
    """存成十六位整数，读出来是 -1 到 1。"""
    return np.round(np.clip(v, -1, 1) * 32767).astype('<i2')


def tiny(v):
    return np.round(np.clip(v, -1, 1) * 127).astype('i1')


def spread(threads, solid):
    """拆开的长发合成一张皮。每点带的数见 strands/skin.mjs 开头。solid 是周围挡光的东西，散成点。"""
    main = [c for c, s in enumerate(threads.strands) if not isinstance(s.lock, str)]
    at = [threads.settled(c) for c in range(len(threads.strands))]
    shade = Shade([solid / SIZE] + [dense(ring) / SIZE for ring in at])
    # 贴着别的发束的地方有多暗，顺着面抹匀。
    smear = lambda v: gaussian_filter1d(blur(v.reshape(LINES, RING), 1.2), 1., axis=1, mode='wrap')
    dark = lambda grid, p, reach: smear(map_coordinates(
        grid, ((p / SIZE + reach - shade.low) / shade.step).reshape(-1, 3).T, order=1, mode='constant'))
    # 躺着时每行从中间往两边鼓起多少，离边多远，背面都是零。
    crest = np.r_[1 - np.abs(ACROSS)**2.2, np.zeros(REAR)][None]
    inside = np.r_[1 - np.abs(ACROSS), np.zeros(REAR)][None]
    out, triangles = [], []
    for i, c in enumerate(main):
        s, laid = threads.strands[c], threads.strands[c].laid[0]
        paint = {key: s.grid.ring(s.left, s.right, s.lines, pair) for key, pair in s.grid.paint.items()}
        paint = {key: v[..., 0] if v.shape[-1] == 1 else v for key, v in paint.items()}
        still, flat = (line.frame(threads.j[c])[1] for line in (threads.rest[c], threads.laid[c][0]))
        n, on, along = ring_normals(at[c]), laid.share[:, None], laid.along[:, None]
        mix = lambda standing, lying: standing * (1 - on) + lying * on
        near = np.clip(dark(shade.near, at[c], n * .10) + smear(laid.near) * 1.1, 0, 1)
        far = np.clip(dark(shade.far, at[c], n * .24) + smear(laid.far) * .6, 0, 1)
        shades = mix(paint['near'], near), mix(paint['far'], far), mix(paint['deep'], .25 * paint['deep'])
        full = lambda v: np.broadcast_to(v, (LINES, RING))[..., None]
        out.append(dict(
            POSITION=s.rest.astype('<f4'),
            _STILL=short(np.concatenate([threads.still[c] / REACH, full(threads.j[c][:, None] / 16)], -1)),
            _STILLN=tiny(np.concatenate([unit(inward(still, paint['n'])), full(c / 127)], -1)),
            _FLATN=tiny(np.concatenate([unit(inward(flat, n)), full(0)], -1)),
            **{f'_FLAT{k}': short(np.concatenate([v / REACH, full(shades[k])], -1)) for k, v in enumerate(threads.flat[c])},
            _HAIR=np.stack([paint['t'], -np.maximum(paint['line'], 0) - 1e-4, paint['crest'], paint['tint']], -1).astype('<f4'),
            _COMB=np.stack([paint['s'], paint['near'], paint['far'], 2 + .4 * paint['deep']], -1).astype('<f4'),
            _FLOW=tiny(np.concatenate([unit(inward(still, paint['flow'])), full(0)], -1)),
            _LAIR=short(np.stack([mix(paint['t'], np.interp(along, [0, 1], [.22, 1.])),
                                  -np.maximum(mix(paint['line'], inside * laid.half[:, None] / SIZE), 0) - 1e-4,
                                  mix(paint['crest'], crest), mix(s.rest[..., 1], np.interp(along, *FADE)) / 4], -1))))
        triangles.append(faces(at[c], n) + i * LINES * RING)
    assert max(np.abs(v).max() for c in main for v in (threads.still[c], *threads.flat[c])) < REACH
    return {k: np.concatenate([g[k] for g in out]).reshape(LINES * RING * len(main), -1) for k in out[0]}, np.concatenate(triangles)


def beside(threads, g, c):
    """耳下的一绺沿着自己的那条线。躺下时收进耳朵底下，不铺开。"""
    p = g['p'] * SIZE
    j = np.linspace(0, JOINTS - 1, 16 * (JOINTS - 1) + 1)
    line, axes = threads.rest[c].frame(j)
    at = cKDTree(line).query(p)[1]
    turn = lambda v: np.einsum('vij,vj->vi', axes[at], v)
    return dict(_STILL=short(np.c_[turn(p - line[at]) / REACH, j[at] / 16]),
                _STILLN=tiny(np.c_[unit(turn(g['n'])), np.full(len(p), c / 127)]))


def riding(threads, pieces):
    """站着时才看得见的细绺、里衬和大卷，骑在离得最近的一缕上，躺下时缩进那一缕里。pieces 每项是（点，法线，走向，整件跟不跟同一缕）。

    不整件跟着的是里衬，挨着线上哪一处记成负的：头发拖在床上时，它只垂到床面，不在几缕之间拉成一张纸。
    """
    j = np.linspace(0, JOINTS - 1, 8 * (JOINTS - 1) + 1)
    lines, axes = (np.stack(v) for v in zip(*(line.frame(j) for line in threads.rest)))
    trees, tree = [cKDTree(line) for line in lines], cKDTree(lines.reshape(-1, 3))
    out = []
    for p, n, flow, whole in pieces:
        p = p * SIZE
        if whole:
            c = min(range(len(trees)), key=lambda c: trees[c].query(p)[0].mean())
            at = c * len(j) + trees[c].query(p)[1]
        else:
            at = tree.query(p)[1]
        turn = lambda v: np.einsum('vij,vj->vi', axes.reshape(-1, 3, 3)[at], v)
        still = turn(p - lines.reshape(-1, 3)[at]) / REACH
        assert np.abs(still).max() < 1
        out.append(dict(_STILL=short(np.c_[still, j[at % len(j)] / 16 * (1 if whole else -1)]),
                        _STILLN=tiny(np.c_[unit(turn(n)), at // len(j) / 127]),
                        _FLOW=tiny(np.c_[unit(turn(flow)), 0 * at])))
    return {k: np.concatenate([g[k] for g in out]) for k in out[0]}


def ways(threads, quilt):
    """每一缕往哪边铺，搭不搭过肩膀，睡着时压不压着被子。quilt 是连折着的一截在内，被子有多高。"""
    out = []
    for s, lines in zip(threads.strands, threads.laid):
        x, _, z = lines[0].points[-1]
        on = s.laid[0].at[s.laid[0].share > .5]
        covered = Cloth.look(quilt, on[..., 0], on[..., 2], order=0) > 0
        out.append(dict(side=int(s.side), over=bool(s.side == WALL and z > -.20 and x < 2.33), quilt=bool(covered.sum() > 6)))
    return out


def joints(threads):
    """每条线上的点：站着时在哪、跟着哪几根骨头；每个躺姿里在哪，有几成在布面上，横着朝哪，翻过去多少。"""
    stack = lambda v: np.concatenate(list(v))
    out = dict(POSITION=stack(r.points for r in threads.rest) / SIZE,
               _SIDE=np.c_[stack(r.sides for r in threads.rest), stack(threads.half) / SIZE])
    for i, key in enumerate(('', 'S')):
        out['_BONE' + key] = stack(w[i][0] for w in threads.skin).astype('u1')
        out['_SHARE' + key] = stack(w[i][1] for w in threads.skin)
    for k in range(len(threads.cloths)):
        out[f'_AT{k}'] = np.c_[stack(v[k].points for v in threads.laid), stack(v[k] for v in threads.share)]
        out[f'_SIDE{k}'] = np.c_[stack(v[k].sides for v in threads.laid), stack(v[k] for v in threads.roll)]
    return {k: v if v.dtype == np.uint8 else v.astype('<f4') for k, v in out.items()}
