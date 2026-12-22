"""Loop 细分。返回稀疏矩阵，顶点、权重都乘同一张表。"""
from collections import defaultdict

import numpy as np
import scipy.sparse as sp


def matrix(faces, count):
    """返回 (新顶点 = 矩阵 @ 旧顶点, 新的三角面)。"""
    edges, opposite = {}, defaultdict(list)
    for a, b, c in faces:
        for i, j, k in ((a, b, c), (b, c, a), (c, a, b)):
            edge = (min(i, j), max(i, j))
            edges.setdefault(edge, len(edges))
            opposite[edge].append(k)
    around, border = defaultdict(set), defaultdict(set)
    for (i, j), tips in opposite.items():
        around[i].add(j)
        around[j].add(i)
        if len(tips) == 1:
            border[i].add(j)
            border[j].add(i)
    rows, columns, values = [], [], []

    def put(row, column, value):
        rows.append(row)
        columns.append(column)
        values.append(value)

    for v in range(count):
        if border[v]:
            put(v, v, .75)
            for other in border[v]:
                put(v, other, .25 / len(border[v]))
        elif not around[v]:
            put(v, v, 1)
        else:
            n = len(around[v])
            share = 3 / 16 if n == 3 else 3 / (8 * n)
            put(v, v, 1 - n * share)
            for other in around[v]:
                put(v, other, share)
    for (i, j), e in edges.items():
        tips = opposite[(i, j)]
        side = 3 / 8 if len(tips) == 2 else .5
        put(count + e, i, side)
        put(count + e, j, side)
        if len(tips) == 2:
            put(count + e, tips[0], 1 / 8)
            put(count + e, tips[1], 1 / 8)
    split = []
    for a, b, c in faces:
        x, y, z = (count + edges[(min(p, q), max(p, q))] for p, q in ((a, b), (b, c), (c, a)))
        split += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
    return sp.csr_matrix((values, (rows, columns)), shape=(count + len(edges), count)), np.array(split)


def average(faces, count):
    """每个点换成邻居平均值的矩阵，磨平用。"""
    pairs = np.unique(np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0)
    links = sp.coo_matrix((np.ones(len(pairs) * 2), (np.r_[pairs[:, 0], pairs[:, 1]], np.r_[pairs[:, 1], pairs[:, 0]])),
                          shape=(count, count)).tocsr()
    return sp.diags(1 / np.maximum(1, np.asarray(links.sum(1)).ravel())) @ links
