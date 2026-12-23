"""两侧留用房间里原来的头发：肩后的大卷和耳下的两绺。

大卷的后脑一段裁掉，裁口钻到新发面底下。下半截的颜色换成和发束同一条渐变，再配上走向和纹理坐标，画出来就和背后是一头头发。
"""
import numpy as np
import scipy.sparse as sp
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d
from scipy.sparse.linalg import cg

from head import HIGH, LOW, bearing, elevation, smooth, thick, unit, wide
from mesh import around

CURLS, EAR = ('00', '01', '04'), ('11', '14')
# 离正后方这么多度以内的裁掉。贴着身子的里层留着，离外形 INNER 以内的才算里层，收到 HEM 这个高度。
CUT, INNER, HEM = 46, -.55, -.80
# 上沿藏在发辫底下：方位角，仰角。改了发辫的走向，这里要跟着改。
EDGE = ([4, 13.8, 23.5, 33.3, 43, 52.9, 62.7, 72.4, 82.2, 92], [12, 17, 20.5, 23, 24.6, 25.2, 25.2, 24.3, 22.5, 20])
# 发束从上到下的颜色，在画面上量着对齐的：高度，红，绿，蓝。
RAMP = np.array([
    [-2.062, .4017, .9038, 2.9766],
    [-1.834, .353, .8195, 2.7913],
    [-1.606, .3228, .7792, 2.7203],
    [-1.378, .3117, .7801, 2.7203],
    [-1.15, .2932, .7324, 2.4985],
    [-.922, .3037, .6648, 2.0971],
    [-.694, .3145, .582, 1.6695],
    [-.466, .2812, .4664, 1.2698],
    [-.238, .214, .3259, .8773],
    [-.01, .1439, .1935, .5372],
    [.218, .1047, .1205, .3627],
    [.446, .0998, .1036, .3298],
    [.674, .0978, .0984, .3385],
    [.902, .0826, .0838, .333],
    [1.13, .0623, .0641, .2988],
    [1.358, .0487, .0503, .2618],
    [1.586, .0441, .0455, .2459],
])
LUMA = np.array([.2126, .7152, .0722])


def weld(pieces):
    """几块网格在接缝处的点并成一个，法线相加。"""
    p, n, c = (np.concatenate([g[k] for g in pieces]).astype(float) for k in 'pnc')
    start = np.cumsum([0] + [len(g['p']) for g in pieces[:-1]])
    f = np.concatenate([g['f'] + k for g, k in zip(pieces, start)])
    _, first, same = np.unique(np.round(p * 1500).astype(int), axis=0, return_index=True, return_inverse=True)
    f, normal = same.ravel()[f], np.zeros((len(first), 3))
    np.add.at(normal, same.ravel(), n)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return p[first], unit(normal), c[first], f


class Cover:
    """外层发面盖住的地方：（方位角，高度）格子里，发面的里侧离垂落的外形多远。没盖住的是空。"""
    DEGREE, STEP, BOTTOM, TOP = 1., .02, -2.2, 1.7

    def __init__(self, parts):
        cols, rows = int(200 / self.DEGREE) + 1, int((self.TOP - self.BOTTOM) / self.STEP) + 1
        grid = np.full((cols, rows), np.nan)
        t = np.linspace(0, 1, 7)
        within = np.array([(a, b, 1 - a - b) for a in t for b in t if a + b <= 1.0001]).T
        for g in parts:
            f = g['f']
            q, out = bearing(g['p'])
            angle, y, depth = (np.ravel(v[f] @ within) for v in (q, g['p'][:, 1], out))
            ok = np.repeat(q[f].max(1) - q[f].min(1) < 60, within.shape[1])
            ok &= (y > self.BOTTOM) & (y < self.TOP) & (np.abs(angle) < 100)
            i, j = self.cell(angle[ok], y[ok])
            least = np.full(cols * rows, np.inf)
            np.minimum.at(least, i * rows + j, depth[ok])
            least = least.reshape(cols, rows)
            grid = np.where(np.isfinite(least), np.fmin(grid, least), grid)
        bare = ~np.isfinite(grid)
        # 没盖住的格子记下离边沿多远，和最近的边沿有多深。
        self.off, (i, j) = distance_transform_edt(bare, sampling=(1.5 * np.radians(self.DEGREE), self.STEP),
                                                  return_indices=True)
        self.edge = gaussian_filter(grid[i, j], 1.2)

    def cell(self, angle, y):
        return (np.round((angle + 100) / self.DEGREE).astype(int), np.round((y - self.BOTTOM) / self.STEP).astype(int))

    def duck(self, p, gap=.035, slope=1.1, soft=.04):
        """贴近发面边沿的地方慢慢压低，从边沿底下钻进去，接缝看起来是一绺压着一绺。返回新的位置和压低了多少。"""
        q, out = bearing(p)
        i, j = (np.clip(k, 0, n - 1) for k, n in zip(self.cell(q, p[:, 1]), self.edge.shape))
        away = self.off[i, j]
        limit = self.edge[i, j] - gap + slope * np.maximum(away - .01, 0) + .6 * np.maximum(away - .18, 0)
        lower = out - soft * np.logaddexp(0, (out - limit) / soft)
        drop = np.where(np.abs(q) < 100, out - lower, 0)
        return p - outline_normal(p, q) * drop[:, None], drop


def outline_normal(p, angle):
    """垂落的外形在这一点朝外的方向。"""
    y, r = np.clip(p[:, 1], LOW, HIGH), np.radians(angle)
    return unit(np.stack([np.sin(r) / wide(y), np.zeros(len(p)), -np.cos(r) / thick(y)], -1))


def clip(s, f, *values):
    """沿 s=0 把跨线的三角形切开，只留 s>0 的一边，裁口是一条顺的线。values 是跟着点走的数。"""
    inside = s[f] > 0
    count, n = inside.sum(1), len(s)
    middle, ends = {}, []

    def cut(i, j):
        key = (min(i, j), max(i, j))
        if key not in middle:
            middle[key] = n + len(ends)
            ends.append(key)
        return middle[key]
    new, cross = [], (count == 1) | (count == 2)
    for t, m in zip(f[cross], inside[cross]):
        x, y, z = (int(v) for v in np.roll(t, -int(np.argmax(m) if m.sum() == 1 else np.argmin(m))))
        p, q = cut(x, y), cut(x, z)
        new += [(x, p, q)] if m.sum() == 1 else [(p, y, z), (p, z, q)]
    a, b = np.array(ends, int).reshape(-1, 2).T
    w = (s[a] / (s[a] - s[b]))[:, None]
    return (np.concatenate([f[count == 3], np.array(new, int).reshape(-1, 3)]),
            *(np.concatenate([v, v[a] * (1 - w) + v[b] * w]) for v in values))


def tidy(p, n, c, f):
    """去掉没有三角面用到的点。"""
    used, f = np.unique(f, return_inverse=True)
    return dict(p=p[used], n=n[used], c=c[used], f=f.reshape(-1, 3))


def curls(old, outer):
    """肩后的大卷，裁好、压低过边沿。outer 是盖在它外面的发束。"""
    p, n, c, f = weld([old[k] for k in CURLS])
    q, out = bearing(p)
    angle, up = elevation(p)
    lower, drop = Cover(outer).duck(p)
    # 往下慢慢放开，到了发梢不再压低。
    fade = smooth(p[:, 1], -1.15, -.55)
    lower, drop = p + (lower - p) * fade[:, None], drop * fade
    beside = np.radians(np.abs(q) - CUT) * 1.5
    # 里层留着，从手臂和裙子之间看进去是完整的一片。它的下沿本来是撕开的，收在发面后头看不见的地方。
    inner = np.minimum(np.where(p[:, 1] < .9, INNER - out, -1.), p[:, 1] - HEM)
    top = np.maximum(np.radians(np.interp(np.abs(angle), *EDGE) - up) * 1.35, 1.25 - p[:, 1])
    f, p, n, c, drop = clip(np.minimum(np.maximum(beside, inner), top), f, lower, n, c, drop[:, None])
    # 压低过的地方重新算法线，其余保留原来平滑好的。
    n, face = unit(n), np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    fresh = np.zeros_like(p)
    for i in range(3):
        np.add.at(fresh, f[:, i], face)
    w = smooth(drop[:, 0], .01, .05)[:, None]
    return tidy(p, unit(n * (1 - w) + unit(fresh) * w), c, f)


def dye(pieces):
    """下半截的颜色换成和发束同一条渐变，只留原来雕纹的深浅。"""
    y = np.concatenate([g['p'][:, 1] for g in pieces])
    light = np.concatenate([g['c'][:, :3] for g in pieces]) @ LUMA
    edges = np.linspace(-2.2, 1.8, 41)
    band, centre = np.digitize(y, edges), (edges[1:] + edges[:-1]) / 2
    usual = np.array([np.median(light[band == i]) if (band == i).sum() > 30 else np.nan for i in range(1, 41)])
    ok = np.isfinite(usual)
    usual = gaussian_filter1d(np.interp(centre, centre[ok], usual[ok]), 1.5)
    for g in pieces:
        y = g['p'][:, 1]
        depth = np.clip(g['c'][:, :3] @ LUMA / np.interp(y, centre, usual), .35, 2.2)**.7
        ramp = np.stack([np.interp(y, RAMP[:, 0], RAMP[:, i]) for i in (1, 2, 3)], -1)
        w = (1 - smooth(y, .35, 1.25))[:, None]
        g['c'][:, :3] = g['c'][:, :3] * (1 - w) + ramp * depth[:, None] * w


def sides(old, outer):
    """返回肩后的大卷和耳下的两绺。"""
    ears = [tidy(*(old[k][v] for v in 'pnc'), old[k]['f']) for k in EAR]
    both = [curls(old, outer), *ears]
    dye(both)
    return both[0], ears


def comb(g, near, far):
    """给肩后的大卷配上画头发要用的数。

    走向取表面最直的那个方向，也就是沿着卷束。纹理坐标横着数，尽量让细纹顺着卷束走。
    """
    p, n, f = g['p'], g['n'], g['f']
    count, mean = len(p), around(len(p), f)
    i, j = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1), axis=0).T
    d = p[j] - p[i]
    square = np.maximum((d**2).sum(1), 1e-9)
    length = np.sqrt(square)
    # 法线沿哪个方向变得最慢，哪个方向就是卷束的走向。
    bend = ((n[j] - n[i]) * d).sum(1) / square
    along = d / length[:, None]
    pull = (np.abs(bend) * np.minimum(length, .05))[:, None, None] * (along[:, :, None] * along[:, None, :])
    tensor = np.zeros((count, 3, 3))
    np.add.at(tensor, i, pull)
    np.add.at(tensor, j, pull)
    tensor = tensor.reshape(count, 9)
    for _ in range(10):
        tensor = .3 * tensor + .7 * (mean @ tensor)
    tensor = tensor.reshape(count, 3, 3) + 1e-6 * np.eye(3)
    tensor += (np.trace(tensor, axis1=1, axis2=2) * 4)[:, None, None] * (n[:, :, None] * n[:, None, :])
    flat = lambda v: unit(v - n * (v * n).sum(1)[:, None])
    down = unit(np.array([0, -1., 0]) - n * (-n[:, 1:2]) + 1e-6)
    flow = flat(np.linalg.eigh(tensor)[1][:, :, 0])
    flow = flow * np.sign((flow * down).sum(1) + 1e-9)[:, None]
    flow = unit(.65 * flow + .35 * down)
    for _ in range(12):
        flow = flat(.4 * flow + .6 * (mean @ flow))
    # 解出一个横着数的坐标，每条边上的差尽量等于这条边横跨了多宽。
    across, weight = np.cross(n, flow), 1 / length
    rows = np.arange(len(d))
    edges = sp.csr_matrix((np.r_[-weight, weight], (np.r_[rows, rows], np.r_[i, j])), (len(d), count))
    wanted = ((across[i] + across[j]) * .5 * d).sum(1)
    s = cg(edges.T @ edges + 1e-4 * sp.eye(count), edges.T @ (weight * wanted), x0=np.arctan2(p[:, 0], -p[:, 2]) * 1.5,
           maxiter=400, rtol=1e-4)[0]
    # 鼓起处亮，折进去的地方暗。
    bulge, ways = np.zeros(count), np.zeros(count)
    for k in (i, j):
        np.add.at(bulge, k, bend)
        np.add.at(ways, k, 1)
    bulge /= np.maximum(ways, 1)
    for _ in range(3):
        bulge = .4 * bulge + .6 * (mean @ bulge)
    inward = smooth(-(n * outline_normal(p, bearing(p)[0])).sum(1), .0, .7)
    return dict(p=p, n=n, f=f, t=np.clip(.37 + .63 * (1.25 - p[:, 1]) / 2.9, .37, 1.), flow=flow, s=s,
                line=np.full(count, .2), tint=np.full(count, .37), deep=np.clip(.34 + .45 * inward, 0, 1),
                crest=np.clip(.46 + bulge * .09, 0, 1), near=np.clip(.12 + 1.35 * near, 0, 1), far=np.clip(1.2 * far, 0, 1))
