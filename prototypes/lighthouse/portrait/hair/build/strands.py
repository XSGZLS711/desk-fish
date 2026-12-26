"""坐下、躺下时换上的那一副：每一绺一条线，线上十几个点，发面跟着线弯。

站着时这些点照平时那副骨架摆，和原来看不出差别。靠着、躺着时一个一个挪到别处，见 ../strands/。
发面上每一点记着自己挨着线上哪一处、离线多远。
"""
import numpy as np

from bones import across
from head import HIGH, LOW, smooth, thick, unit, wide

SIZE = .2                       # 建模的一格合多少米
LINES, ROOTED = 42, 4           # 找点时每条线分多少行，其中几行在头上
JOINTS = 14                     # 一条线上几个点，头两个钉在头上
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


def place(curves):
    """十几个点放在哪几行最能照顾到弯的地方：先按弯得多急分，再一个个挪着试。返回行号和各样子的点。"""
    y = np.concatenate(curves, 1)
    bent = sum(np.linalg.norm(np.gradient(np.gradient(c, axis=0), axis=0), axis=1)**.5 for c in curves) + .02
    along = np.r_[0, np.cumsum((bent[ROOTED:-1] + bent[ROOTED + 1:]) / 2)]
    at = np.interp(np.linspace(0, along[-1], JOINTS - 1)[1:], along, np.arange(ROOTED, LINES))
    rows = np.r_[0, ROOTED - 1, np.maximum(np.round(at), np.arange(JOINTS - 2) + ROOTED)].astype(int)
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
        for i in range(2, JOINTS - 1):
            for step in (-3, -2, -1, 1, 2, 3):
                if rows[i - 1] < rows[i] + step < rows[i + 1]:
                    tries.append(rows.copy())
                    tries[-1][i] += step
        cost = fit(np.array(tries))[1]
        if cost.min() > best * .995:
            return rows, fit(rows[None])[0][0]
        rows, best = tries[cost.argmin()], cost.min()


def facing(p):
    """头发的外形在这里朝哪。里外两层都照外形算，不照自己的发面算，挨着的两绺才朝同一边。"""
    q, h = np.radians(across(p)), np.clip(p[:, 1], LOW, HIGH)
    return unit(np.stack([np.sin(q) / wide(h), 0 * h, -np.cos(q) / thick(h)], -1))


def sideways(p):
    """中线上每处横着的方向，和走向、朝外的方向都垂直。梢头卷起来以后照前一处的转过去，不会忽然翻面。"""
    t, out = unit(np.gradient(p, axis=0)), facing(p)
    want = np.cross(out, t)
    sure = smooth(np.linalg.norm(want, axis=1), .45, .85)
    a = [unit(want[0])]
    for i in range(1, len(p)):
        next_ = unit(carried(a[-1], t[i - 1], t[i]))
        aim = unit(want[i])
        a.append(unit(next_ + (aim - next_) * .35 * sure[i] * ((aim * next_).sum() > 0)))
    a = np.array(a)
    return unit(a - (a * t).sum(1, keepdims=True) * t)


class Threads:
    """每一绺配一条线。lines 是各条线，j 是每绺的点挨着线上哪一处，half 是线上每点的半宽。"""

    def __init__(self, locks, skeleton):
        self.locks, self.lines, self.j, self.half, self.skin = locks, [], [], [], []
        for lock in locks:
            way = lock.way * SIZE
            far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(way, axis=0), axis=1))]
            even = np.linspace(0, far[-1], LINES)
            p = np.stack([np.interp(even, far, way[:, i]) for i in range(3)], -1)
            rows, points = place([p, sideways(p / SIZE) * .012])
            line = Line(points[:, :3], unit(points[:, 3:]))
            # 每点走到中线的哪一处，换成线上第几点。
            at = np.interp(lock.hidden + lock.t * (len(way) - 1 - lock.hidden), np.arange(len(way)), far)
            j = np.interp(at / far[-1] * (LINES - 1), rows, np.arange(JOINTS))
            off = np.abs(self.local(line, j, lock.p * SIZE)[:, 0])
            near = np.exp(-((j[None] - np.arange(JOINTS)[:, None]) / .6)**2)
            half = np.maximum((near @ off**2 / np.maximum(1e-6, near.sum(1)))**.5 * 1.6, .01)
            self.lines.append(line)
            self.j.append(j)
            self.half.append(half)
            self.skin.append([skeleton.sheet(q / SIZE) for q in (line.points, line.points + line.sides * half[:, None])])

    @staticmethod
    def local(line, j, p):
        """每点离线上 j 处多远，横着、朝外、顺着各多少。"""
        at, axes = line.frame(j)
        return np.einsum('vij,vj->vi', axes, p - at)

    def joints(self):
        """每条线上的点：站着时在哪，跟着哪几根骨头。"""
        stack = lambda v: np.concatenate(list(v))
        out = dict(POSITION=stack(line.points for line in self.lines) / SIZE,
                   _SIDE=np.c_[stack(line.sides for line in self.lines), stack(self.half) / SIZE])
        for i, key in enumerate(('', 'S')):
            out['_BONE' + key] = stack(w[i][0] for w in self.skin).astype('u1')
            out['_SHARE' + key] = stack(w[i][1] for w in self.skin)
        return {k: v if v.dtype == np.uint8 else v.astype('<f4') for k, v in out.items()}

    def spread(self, normals):
        """剪开的各绺合成一张皮，正面在前，背面在后。normals 是整张网上每点的法线。"""
        out, faces, start = [], [], 0
        for c, (lock, line, j) in enumerate(zip(self.locks, self.lines, self.j)):
            _, axes = line.frame(j)
            turn = lambda v: np.einsum('vij,vj->vi', axes, v)
            cross = np.cross(lock.back[lock.open[:, 1]] - lock.back[lock.open[:, 0]], lock.back[lock.open[:, 2]] - lock.back[lock.open[:, 0]])
            behind = np.stack([np.bincount(lock.open.ravel(), np.repeat(cross[:, i], 3), len(lock.p)) for i in range(3)], 1)
            for p, n, f in ((lock.p, normals[lock.ids], lock.f), (lock.back, -unit(behind), lock.open[:, ::-1])):
                off = self.local(line, j, p * SIZE) / REACH
                assert np.abs(off).max() < 1
                used, f = np.unique(f, return_inverse=True)
                part = dict(POSITION=p.astype('<f4'), COLOR_0=np.c_[lock.c[:, :3], np.ones(len(p))].astype('<f4'),
                            _STILL=short(np.c_[off, j / 16]), _STILLN=tiny(np.c_[unit(turn(n)), np.full(len(p), c / 127)]))
                out.append({k: v[used] for k, v in part.items()})
                faces.append(f.reshape(-1, 3) + start)
                start += len(used)
        return {k: np.concatenate([g[k] for g in out]) for k in out[0]}, np.concatenate(faces)


def short(v):
    """存成十六位整数，读出来是 -1 到 1。"""
    return np.round(np.clip(v, -1, 1) * 32767).astype('<i2')


def tiny(v):
    return np.round(np.clip(v, -1, 1) * 127).astype('i1')
