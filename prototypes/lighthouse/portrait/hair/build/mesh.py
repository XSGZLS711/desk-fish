"""量网格和减点：挨着的点取平均，算哪里被挡住，平缓的地方去掉多余的行列。"""
import numpy as np
import scipy.sparse as sp
from scipy.ndimage import gaussian_filter, map_coordinates

from locks import lattice

# 减点以后和原来的面最多差多少，法线最多差多少弧度。
NEAR, TURN = .0045, .09


def around(n, f):
    """稀疏矩阵，乘上每点的数，得到相邻各点的平均。"""
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]
    linked = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n))
    linked = ((linked + linked.T) > 0).astype(float).tocsr()
    return sp.diags(1 / np.maximum(1, np.asarray(linked.sum(1)).ravel())) @ linked


class Shade:
    """里外的明暗：把头发和身子都填进小格子，看每一点朝外的方向上挡着多少东西。"""

    def __init__(self, parts, step=.05, pad=.5):
        p = np.concatenate(parts)
        self.low, self.step = p.min(0) - pad, step
        grid = np.zeros(np.ceil((p.max(0) + pad - self.low) / step).astype(int) + 1, np.float32)
        grid[tuple(np.round((p - self.low) / step).astype(int).T)] = 1
        self.near, self.far = gaussian_filter(grid, 1.3), gaussian_filter(grid, 3.2)

    def __call__(self, g):
        """返回近处和远处各挡住多少，顺着面抹匀过。"""
        values = np.stack([map_coordinates(grid, ((g['p'] + g['n'] * reach - self.low) / self.step).T, order=1,
                                           mode='constant') for grid, reach in ((self.near, .10), (self.far, .24))], -1)
        mean = around(len(g['p']), g['f'])
        for _ in range(14):
            values = .4 * values + .6 * (mean @ values)
        return values.T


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
        m = n[a] * (1 - u) + n[b] * u
        m /= np.linalg.norm(m, axis=-1, keepdims=True) + 1e-9
        bent = np.arccos(np.clip((m * n[k]).sum(-1), -1, 1)) / turn
        worst = np.maximum(np.quantile(off, .95, axis=1), np.quantile(bent, .80, axis=1))
        if worst.max() > 1:
            i = int(k[worst.argmax()])
            chosen.append(i)
            todo += [(a, i), (i, b)]
    return np.array(sorted(chosen))


def thin(g):
    """行列排开的一件去掉多余的行和列。mid 是每行的中点，row 是每点原来在哪一行，骨骼要用。"""
    rows, cols = g['shape']
    p, n = g['p'].reshape(rows, cols, 3), g['n'].reshape(rows, cols, 3)
    slack = 1. if g['front'].any() else 2.2
    r = keep(p, n, NEAR * slack, TURN * slack)
    c = keep(p.transpose(1, 0, 2), n.transpose(1, 0, 2), NEAR * slack, TURN * slack * 1.6)
    ids = (r[:, None] * cols + c[None]).ravel()
    left = {k: v[ids] for k, v in g.items() if isinstance(v, np.ndarray) and len(v) == rows * cols}
    return dict(left, shape=(len(r), len(c)), index=g['index'], f=lattice(left['p'], left['n'], len(r), len(c), 1e-9),
                mid=p.mean(1), row=np.repeat(r, len(c)))
