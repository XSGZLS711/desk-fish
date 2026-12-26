"""桌面挂件那头长发，沿着绺和绺之间的沟剪开。

画室里和挂件是同一头头发：外面一层大卷，里面一层贴着后背，在发梢合到一起。这里不另捏一头，只剪：
每一绺的边上本来就有一道沟，顺着沟剪开，背面补上一片，就能各动各的。站着时拼在一起，和原来分不出来。
"""
import heapq

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

from head import bearing, hang, smooth, unit

# 不同的几块边上，离得这么近、朝向也差不多的点算同一个。
SAME = 2e-3
# 接口两边各匀几圈点。
BLEND = 8
# 算光用的法线照着挨着的几点匀两遍，各匀这么多。朝向差得多的不匀，沟还在，一片片的小面看不见了。
SOFT = (.65, .56)
# 沟平均比这个浅（弧度）就不算沟，两边并成一绺。不到这么大的碎片一定并给邻居。
GROOVE, SCRAP = .30, .02
# 高过这里的是头顶，只跟着头。往下剪开以后，面积、长短不到这两个数的再并进挨得最紧的那一绺。
CROWN, SMALL, SHORT = 1.2, .14, .7
# 背面离正面至少多远。边上是同一条线，往里走过这么远才够厚。
THICK, EDGE = .035, .10
# 往里退得再深，也不超过离边远近的这几成，最多这么多，也不到对面那层的一半。
STEEP, DEEP, HALF = .62, .16, .42
# 中线取这么多个点。根往头上再接一段，到这个高度。
ROWS, ROOT = 64, 1.45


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
    """几块焊成一张网。p、n、c 是焊好以后每点的位置、法线和颜色，lit 是算光用的法线。"""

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
        cross = np.cross(self.p[self.f[:, 1]] - self.p[self.f[:, 0]], self.p[self.f[:, 2]] - self.p[self.f[:, 0]])
        self.area = np.linalg.norm(cross, axis=1) / 2
        self.facing, self.middle = unit(cross), self.p[self.f].mean(1)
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

    def behind(self, reach=.40, step=.02):
        """从每一点往里走，走多远碰到对面的一层。"""
        at, way = np.r_[self.p, self.middle], np.r_[self.n, self.facing]
        web, far = cKDTree(at), np.full(len(self.p), reach)
        for h in np.arange(reach, step, -step):
            gap, near = web.query(self.p - self.n * h)
            far[(gap < 1.3 * step) & ((way[near] * self.n).sum(1) < 0)] = h
        return far

    def seams(self):
        """每条两面共用的边：两面是谁，边多长，沟有多深。沟深抹匀一点，一条沟才连得起来。"""
        f, m = self.f, len(self.f)
        e, face = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1), np.tile(np.arange(m), 3)
        order = np.lexsort((face, e[:, 1], e[:, 0]))
        e, face = e[order], face[order]
        both = (e[1:] == e[:-1]).all(1)
        a, b, e = face[:-1][both], face[1:][both], e[:-1][both]
        long = np.linalg.norm(self.p[e[:, 0]] - self.p[e[:, 1]], axis=1)
        bent = np.arccos(np.clip((self.facing[a] * self.facing[b]).sum(1), -1, 1))
        deep = np.where(((self.middle[b] - self.middle[a]) * self.facing[a]).sum(1) > 0, bent, 0.)
        size = len(self.p)
        total = np.bincount(e.ravel(), np.repeat(deep * long, 2), size) / np.maximum(1e-9, np.bincount(e.ravel(), np.repeat(long, 2), size))
        linked = coo_matrix((np.ones(2 * len(e)), np.r_[e, e[:, ::-1]].T), (size, size)).tocsr()
        soft = (total + diags(1 / np.maximum(1, np.asarray(linked.sum(1)).ravel())) @ linked @ total) / 2
        return a, b, long, .6 * deep + .4 * soft[e].mean(1)


def divide(sheet, groove=GROOVE, scrap=SCRAP):
    """每个面先自成一块，从沟最浅的一对并起，直到剩下的边界都是真的沟。返回每个面是第几块。"""
    owner, size, beside = np.arange(len(sheet.f)), sheet.area.copy(), [{} for _ in sheet.f]
    for a, b, long, deep in zip(*(v.tolist() for v in sheet.seams())):
        edge = beside[a].setdefault(b, [0., 0.])
        edge[0] += long * deep
        edge[1] += long
        beside[b][a] = edge

    def cost(a, b):
        deep, long = beside[a][b]
        # 小碎片先并，不然每一片都自成一绺。
        return deep / long * (.35 + .65 * min(1, (min(size[a], size[b]) / .02)**.5))
    heap = [(cost(a, b), a, b) for a, near in enumerate(beside) for b in near if a < b]
    heapq.heapify(heap)
    while heap:
        was, a, b = heapq.heappop(heap)
        if owner[a] != a or owner[b] != b or b not in beside[a]:
            continue
        now = cost(a, b)
        if now > was + 1e-9:
            heapq.heappush(heap, (now, a, b))
            continue
        if now > groove and min(size[a], size[b]) > scrap:
            continue
        if len(beside[a]) < len(beside[b]):
            a, b = b, a
        owner[b] = a
        size[a] += size[b]
        del beside[a][b]
        for c, edge in beside[b].items():
            if c == a:
                continue
            del beside[c][b]
            if c in beside[a]:
                beside[a][c][0] += edge[0]
                beside[a][c][1] += edge[1]
            else:
                beside[a][c] = beside[c][a] = edge
        beside[b] = {}
        for c in beside[a]:
            heapq.heappush(heap, (cost(a, c), min(a, c), max(a, c)))
    while (owner != owner[owner]).any():
        owner = owner[owner]
    return np.unique(owner, return_inverse=True)[1]


def locks(sheet):
    """剪成一绺一绺。返回头顶的面，和每一绺。"""
    part = divide(sheet)
    top = (sheet.p[sheet.f][..., 1] > CROWN).all(1)
    a, b, long, deep = sheet.seams()
    whole = (part[a] == part[b]) & ~top[a] & ~top[b]
    part = connected_components(coo_matrix((np.ones(whole.sum()), (a[whole], b[whole])), (len(part), len(part))))[1]
    tight = long * np.exp(-deep / .6)
    while True:
        # 头顶不算一绺，也不收碎片。
        part = np.unique(np.where(top, -1, part), return_inverse=True)[1] - 1
        size = np.bincount(part[~top], sheet.area[~top])
        tall = [np.ptp(sheet.p[sheet.f[part == k]].reshape(-1, 3), axis=0).max() for k in range(len(size))]
        little = [k for k in range(len(size)) if size[k] < SMALL or tall[k] < SHORT]
        if not little:
            room = sheet.behind()
            return sheet.f[top], [Lock(sheet, sheet.f[part == k], room) for k in range(len(size))]
        k = min(little, key=size.__getitem__)
        rim = (part[a] == k) ^ (part[b] == k)
        other = np.where(part[a[rim]] == k, part[b[rim]], part[a[rim]])
        part[part == k] = np.bincount(other[other >= 0], tight[rim][other >= 0]).argmax()


class Lock:
    """一绺。p、n、c、f 是正面，back 是背面的点，边上和正面同一处。t 是从根到梢走了几成。"""

    def __init__(self, sheet, faces, room):
        self.ids, f = np.unique(faces, return_inverse=True)
        self.f = f.reshape(-1, 3)
        self.p, self.n, self.c = (v[self.ids] for v in (sheet.p, sheet.n, sheet.c))
        count = len(self.p)
        e, shared = np.unique(np.sort(np.concatenate([self.f[:, [0, 1]], self.f[:, [1, 2]], self.f[:, [2, 0]]]), 1),
                              axis=0, return_counts=True)
        long = np.linalg.norm(self.p[e[:, 0]] - self.p[e[:, 1]], axis=1)
        web = coo_matrix((np.r_[long, long], np.r_[e, e[:, ::-1]].T), (count, count)).tocsr()
        self.rim = np.zeros(count, bool)
        self.rim[e[shared == 1]] = True
        cross = np.cross(self.p[self.f[:, 1]] - self.p[self.f[:, 0]], self.p[self.f[:, 2]] - self.p[self.f[:, 0]])
        self.area = np.bincount(self.f.ravel(), np.repeat(np.linalg.norm(cross, axis=1), 3), count) / 6
        self._lengthen(web)
        self._line_back(web, room[self.ids])
        self._centre()

    def _lengthen(self, web):
        """顺着发面量，离根多远、离梢多远。从别的发束底下钻出来的，最高的一点当根。"""
        cut = np.flatnonzero(self.p[:, 1] > CROWN)
        self.rooted = len(cut) > 2
        far = dijkstra(web, indices=cut if self.rooted else [self.p[:, 1].argmax()], min_only=True)
        self.tip = far.argmax()
        left = dijkstra(web, indices=self.tip)
        self.t = far / np.maximum(1e-9, far + left)
        self.edge = dijkstra(web, indices=np.flatnonzero(self.rim), min_only=True)

    def _line_back(self, web, room):
        """背面从正面往里退。退到两边绷平的那么深，凹着的地方也至少退一点。梢头本来就卷成一根，不用补。"""
        near = (web > 0).astype(float)
        mean = diags(1 / np.asarray(near.sum(1)).ravel()) @ near
        taut, inner = self.p.copy(), np.flatnonzero(~self.rim)
        if len(inner):
            pull = diags(np.ones(len(self.p))) - mean
            taut[inner] = spsolve(pull[inner][:, inner].tocsc(), -pull[inner][:, self.rim] @ self.p[self.rim]).reshape(-1, 3)
        deep = np.clip(((self.p - taut) * self.n).sum(1), THICK * smooth(self.edge, 0, EDGE), STEEP * self.edge)
        way, most = self.n, np.minimum(DEEP, HALF * room)
        for _ in range(6):
            deep = np.where(self.rim, 0, np.minimum(most, (deep + mean @ deep) / 2))
            way = (way + mean @ way) / 2
        self.back = self.p - unit(way) * deep[:, None]
        # 正面有边的地方才要背面。
        self.open = self.f[self.t[self.f].min(1) <= self.t[self.rim].max()]

    def _centre(self):
        """中线，和线上每处朝外的方向。根还在别的发束底下的，顺着头发的外形接到头上。"""
        u = np.linspace(0, 1, ROWS)
        w = np.exp(-((self.t[None] - u[:, None]) / .035)**2 / 2) * (self.area + 1e-9)
        w /= w.sum(1, keepdims=True)
        way = w @ ((self.p + self.back) / 2)
        way[-1] = self.p[self.tip]
        way = gaussian_filter1d(way, 1.5, axis=0, mode='nearest')
        first = way[0]
        angle, out = (v[0] for v in bearing(first[None]))
        y = np.arange(ROOT, first[1] + .02, -.06)
        up = hang(np.full(len(y), angle), y, out + (-.10 - out) * smooth(y, first[1], first[1] + .9))[0]
        self.hidden = len(up)
        self.way = np.r_[up, way]
