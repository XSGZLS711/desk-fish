"""桌面挂件那头长发原来是几块，焊成一张网。

画室里和挂件是同一头头发：外面一层大卷，里面一层贴着后背，在发梢合到一起。这里不另捏一头，只把接口缝上，
骨头推着摆、躺下时照格子弯，都当一整片来动，不会从接口裂开。
"""
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from head import unit

# 不同的几块边上，离得这么近、朝向也差不多的点算同一个。
SAME = 2e-3
# 接口两边各匀几圈点。
BLEND = 8
# 算光用的法线照着挨着的几点匀两遍，各匀这么多。朝向差得多的不匀，沟还在，一片片的小面看不见了。
SOFT = (.65, .56)


def around(n, f):
    """稀疏矩阵，乘上每点的数，得到相邻各点的平均。"""
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]
    linked = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n))
    linked = ((linked + linked.T) > 0).astype(float).tocsr()
    return diags(1 / np.maximum(1, np.asarray(linked.sum(1)).ravel())) @ linked


def highest(web, v):
    """每点相邻各点里最大的数。"""
    web = web.tocoo()
    out = np.zeros(len(v))
    np.maximum.at(out, web.row, v[web.col])
    return out


class Sheet:
    """几块焊成一张网。p、n、c 是焊好以后每点的位置、法线和颜色，lit 是算光用的法线，f 是每个面的三个点。"""

    def __init__(self, pieces):
        raw, p, n, c = (np.concatenate([g[k] for g in pieces]).astype(float) for k in ('raw', 'p', 'n', 'c'))
        start = np.cumsum([0] + [len(g['p']) for g in pieces])
        f = np.concatenate([g['f'] + k for g, k in zip(pieces, start)])
        near = cKDTree(raw).query_pairs(SAME, output_type='ndarray')
        near = near[(n[near[:, 0]] * n[near[:, 1]]).sum(1) > .2]
        one = connected_components(coo_matrix((np.ones(len(near)), near.T), (len(p), len(p))))[1]
        count = np.bincount(one)
        mean = lambda v: np.stack([np.bincount(one, v[:, i]) / count for i in range(v.shape[1])], 1)
        self.n, self.c, move = unit(mean(n)), mean(c), mean(p - raw)
        f = one[f]
        self.f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0])]
        # 几块梳开的多少不一样，接口处会错开。在接口两边匀一匀。
        apart = np.bincount(one, np.linalg.norm(p - raw - move[one], axis=1), len(count))
        spot, web = mean(raw), around(len(count), self.f)
        blend = np.zeros(len(count))
        blend[apart > SAME] = 1
        for _ in range(BLEND):
            blend = np.maximum(blend, .8 * highest(web, blend))
        for _ in range(3 * BLEND):
            move += blend[:, None] * (web @ move - move)
        self.p = spot + move
        self.lit = self._soften()

    def _soften(self):
        n, size = self.n, len(self.p)
        e = np.r_[self.f[:, [0, 1]], self.f[:, [1, 2]], self.f[:, [2, 0]]]
        for much in SOFT:
            w = np.maximum(0, (n[e[:, 0]] * n[e[:, 1]]).sum(1))
            web = coo_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (size, size)).tocsr()
            total = np.asarray(web.sum(1)).ravel()
            mean = (web @ n) / np.maximum(1e-9, total)[:, None]
            n = unit(np.where(total[:, None] > 0, n + (mean - n) * much, n))
        return n
