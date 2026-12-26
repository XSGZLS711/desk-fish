"""新头发的骨骼：十一列，每列七节，从后颈一直垂到发梢。跑起来怎么摆，由 springs.mjs 推。"""
import numpy as np
from scipy.ndimage import gaussian_filter1d

from head import HIGH, LOW, bearing, hang, smooth, wide

# 每列的方位角，和背后几列各节的高度。最外两列跟着耳下那两绺走。
ANGLES = np.array([-108, -90, -72, -48, -24, 0, 24, 48, 72, 90, 108.])
HEIGHTS = np.array([1.0, .58, .18, -.22, -.62, -1.04, -1.48, -1.96])
JOINTS = len(HEIGHTS) - 1
BACK = list(ANGLES).index(0)


def across(p):
    """每点归到第几度的列。发面和里层隔着二十来厘米，里层照左右的位置归，和它背后的发面跟着同一列走。两侧照方位角，一直到耳下。"""
    q, side = bearing(p)[0], np.clip(p[:, 0] / wide(np.clip(p[:, 1], LOW, HIGH)), -1, 1)
    level = np.degrees(np.arcsin(side))
    q = np.where(np.abs(q) > 150, level, q)
    return np.clip(level + (q - level) * smooth(np.abs(side), .75, .95), ANGLES[0], ANGLES[-1])


class Bones:
    def __init__(self, p):
        """p 是整头长发的点。每列骨头走在这个方位的发面里头，左右取一样。贴着后背的里层不算。"""
        angle, out = bearing(p)
        angle, y, out = np.abs(angle)[out > -.4], p[out > -.4, 1], out[out > -.4]
        depth = {}
        for c in ANGLES[BACK:]:
            w = np.exp(-((angle - c) / 9)**2 / 2 - ((y - HEIGHTS[:-1, None]) / .10)**2 / 2)
            d = gaussian_filter1d((w @ out - .1) / (w.sum(1) + 1), .8, mode='nearest')
            depth[c] = np.r_[d, d[-1]]
        self.chain = np.array([hang(np.full(len(HEIGHTS), c), HEIGHTS, depth[abs(c)], limit=False)[0] for c in ANGLES])

    def nodes(self, inverse):
        """骨头的节点、静止矩阵的逆，和每列末端再往下多长。inverse 是人物模型里头那一节的，照抄过来，挂上去位置就对得上。"""
        rest = np.linalg.inv(inverse.T.astype(float))
        nodes, binds, local = [dict(name='Head', matrix=rest.T.ravel().tolist(), children=[])], [inverse], np.linalg.inv(rest)
        for c, line in enumerate(self.chain):
            for k in range(JOINTS):
                if k == 0:
                    place = np.eye(4)
                    place[:3, 3] = line[0]
                    nodes[0]['children'].append(len(nodes))
                    node = dict(matrix=(local @ place).T.ravel().tolist())
                else:
                    node = dict(translation=(line[k] - line[k - 1]).tolist())
                node['name'] = f'发{c}·{k}'
                if k < JOINTS - 1:
                    node['children'] = [len(nodes) + 1]
                nodes.append(node)
                bind = np.eye(4)
                bind[3, :3] = -line[k]
                binds.append(bind)
        return nodes, np.array(binds), [(line[-1] - line[-2]).tolist() for line in self.chain]

    def weigh(self, y, pairs):
        """每点跟哪四根骨头、各占多少。pairs 里是（第几列，占多少），最多两项。骨头 0 是头，后颈以上越往上越跟着头。"""
        n = len(y)
        joint, weight = np.zeros((n, 4), int), np.zeros((n, 4))
        for i, (column, share) in enumerate(pairs):
            along = np.zeros(n)
            for c in np.unique(column):
                m, h = column == c, self.chain[c][:, 1]
                along[m] = np.interp(-y[m], -h, np.arange(len(h))) - np.maximum(0, (y[m] - h[0]) / .44)
            along = np.clip(along, -.5, JOINTS - .5)
            k = np.floor(along - .5).astype(int)
            w = along - .5 - k
            for slot, bone, part in ((2 * i, k + 1, 1 - w), (2 * i + 1, np.minimum(k + 2, JOINTS), w)):
                joint[:, slot] = np.where(bone == 0, 0, 1 + column * JOINTS + bone - 1)
                weight[:, slot] = part * share
        # 头可能在两列里各占一份，合起来。
        on = joint == 0
        total, first, has = (weight * on).sum(1), on.argmax(1), on.any(1)
        weight = np.where(on, 0, weight)
        weight[np.flatnonzero(has), first[has]] = total[has]
        return np.where(weight > 0, joint, 0), weight / weight.sum(1, keepdims=True)

    def firm(self, p):
        """只跟着头走。"""
        return np.zeros((len(p), 4), int), np.tile([1., 0, 0, 0], (len(p), 1))

    def sheet(self, p):
        """按方位在挨着的两列之间混合。"""
        q = across(p)
        c = np.clip(np.searchsorted(ANGLES, q, side='right') - 1, 0, len(ANGLES) - 2)
        u = smooth((q - ANGLES[c]) / (ANGLES[c + 1] - ANGLES[c]), 0, 1)
        return self.weigh(p[:, 1], [(c, 1 - u), (c + 1, u)])

    def bow(self, p):
        """蝴蝶结跟着正后方那一列的上两节。"""
        return self.weigh(np.minimum(1.02, p[:, 1] * .75 + .30), [(np.full(len(p), BACK), np.ones(len(p)))])
