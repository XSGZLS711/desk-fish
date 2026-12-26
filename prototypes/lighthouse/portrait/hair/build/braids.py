"""脑后的两条三股细辫，和扎住它们的蝴蝶结。挂件没有这几样，是画室里另加的。"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d

from head import outward, smooth, unit

# 辫子的路，从耳后到扎点：离正后方多少度，仰角多少度，浮在头上多高。左右对称。
PATH = (np.linspace(92, 4, 10), np.array([20, 22.5, 24.3, 25.2, 25.2, 24.6, 23, 20.5, 17, 12.]),
        np.array([.03, .12, .150, .158, .160, .160, .155, .150, .145, .12]))
# 三股绕多宽、多厚，每股多粗，绕一圈走多长，从头到尾各有几成粗。
HALF, THICK, STRAND, PITCH, TAPER = .070, .042, .060, .46, (.92, 1., 1., .92)
# 去掉多余的行列以后，和原来的面最多差多少，法线最多差多少弧度。
NEAR, TURN = .0045, .09
# 蝴蝶结放大几倍，和发带同色的珍珠白。
BIG, PEARL = 2.05, (.90, .90, .97, 1.)


def tie(head):
    """脑后的扎点。"""
    return head.nape(0, 9, .10)[0]


def tangent(p):
    return unit(np.gradient(p, axis=0))


def frames(points, n):
    """穿过控制点的顺滑中线，和沿程不乱转的截面方向。返回点、朝外、横向和全长。"""
    knots = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1)**.6)]
    line = CubicSpline(knots, points, bc_type='natural')
    u = np.linspace(0, knots[-1], 2000)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line(u), axis=0), axis=1))]
    c = line(np.interp(np.linspace(0, arc[-1], n), arc, u))
    along, out = tangent(c), np.zeros_like(c)
    v = outward(c[:1])[0]
    for i in range(n):
        v = unit(v - (v @ along[i]) * along[i])
        out[i] = v
    return c, out, np.cross(along, out), arc[-1]


def at(a, k):
    """按小数行号取值。"""
    i = np.clip(np.floor(k).astype(int), 0, len(a) - 2)
    f = (k - i)[..., None]
    return a[i] * (1 - f) + a[i + 1] * f


def lattice(p, n):
    """行列排开的点连成三角面，正面朝着法线，挤成一条线的丢掉。"""
    rows, cols = p.shape[:2]
    a = np.arange(rows - 1)[:, None] * cols + np.arange(cols - 1)[None]
    f = np.concatenate([np.stack([a, a + cols, a + 1], -1).reshape(-1, 3),
                        np.stack([a + 1, a + cols, a + cols + 1], -1).reshape(-1, 3)])
    p, n = p.reshape(-1, 3), n.reshape(-1, 3)
    across = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    wrong = (across * n[f].sum(1)).sum(1) < 0
    f[wrong] = f[wrong][:, ::-1]
    return f[np.linalg.norm(across, axis=1) > 1e-9]


def keep(p, n, near, turn):
    """挑出要留的行：从头尾两行开始，哪一行离得最远就加上，直到位置和法线都差不到限度。"""
    chosen, todo = [0, len(p) - 1], [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        k = np.arange(a + 1, b)
        u = ((k - a) / (b - a))[:, None, None]
        off = np.linalg.norm(p[k] - (p[a] * (1 - u) + p[b] * u), axis=-1) / near
        m = unit(n[a] * (1 - u) + n[b] * u)
        bent = np.arccos(np.clip((m * n[k]).sum(-1), -1, 1)) / turn
        worst = np.maximum(np.quantile(off, .95, axis=1), np.quantile(bent, .80, axis=1))
        if worst.max() > 1:
            i = int(k[worst.argmax()])
            chosen.append(i)
            todo += [(a, i), (i, b)]
    return np.array(sorted(chosen))


def rope(points, phase, cols=14):
    """一条三股辫：三条压扁的软绳绕着走。返回每股的点、法线和面。"""
    c, out, across, long = frames(points, 500)
    rows = int(long / .022)
    u = np.linspace(0, 1, rows)
    k = u * (len(c) - 1)
    size = PchipInterpolator(np.linspace(0, 1, len(TAPER)), TAPER)(u)
    th = np.linspace(0, 2 * np.pi, cols + 1)
    for j in range(3):
        turn = 2 * np.pi * (u * long / PITCH) + 2 * np.pi * j / 3 + phase
        end = smooth(u, 0, .03) * (1 - .4 * smooth(u, .97, 1.)) * size
        middle = at(c, k) + at(across, k) * (HALF * np.sin(turn) * end)[:, None] + at(out, k) * (THICK * np.sin(2 * turn) * end)[:, None]
        middle = gaussian_filter1d(middle, 1.5, axis=0, mode='nearest')
        along, up = tangent(middle), at(out, k)
        up = unit(up - (up * along).sum(1)[:, None] * along)
        side = np.cross(along, up)
        fat = (STRAND * (.94 + .14 * np.abs(np.sin(turn))) * size)[:, None, None]
        facing = side[:, None] * np.cos(th)[None, :, None] + up[:, None] * np.sin(th)[None, :, None]
        p = middle[:, None] + fat * (side[:, None] * np.cos(th)[None, :, None] + .84 * up[:, None] * np.sin(th)[None, :, None])
        n = unit(np.cross(tangent(p), np.gradient(p, axis=1)) + 1e-12)
        n = n * np.where((n * facing).sum(-1, keepdims=True) < 0, -1, 1)
        r, s = keep(p, n, NEAR, TURN), keep(p.transpose(1, 0, 2), n.transpose(1, 0, 2), NEAR, 1.6 * TURN)
        p, n = p[r][:, s], n[r][:, s]
        yield p.reshape(-1, 3), n.reshape(-1, 3), lattice(p, n)


def braids(head):
    """左右各一条。返回点、法线和面。"""
    angle, up, lift = PATH
    strands = [g for sign, phase in ((1, 0.), (-1, np.pi)) for g in rope(head.nape(sign * angle, up, lift)[0], phase)]
    start = np.cumsum([0] + [len(p) for p, _, _ in strands[:-1]])
    return tuple(np.concatenate(v) for v in zip(*((p, n, f + k) for (p, n, f), k in zip(strands, start))))


def bow(ribbon, knot):
    """把胸前那只蝴蝶结放大，搬到脑后的扎点上。ribbon 是它原来的点、法线和面。"""
    p, n, f = ribbon
    z = unit(np.array([0, .10, -1]))
    x = unit(np.cross([0, 1, 0], z))
    turn = np.stack([x, np.cross(z, x), z])
    return (p - np.array([0, .03, .92])) * BIG @ turn + knot + np.array([0, .02, -.215]), n @ turn, f
