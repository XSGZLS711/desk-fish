"""新头发的骨骼：十一列，每列七节，从后颈一直垂到发梢。跑起来怎么摆，由 springs.mjs 推。"""
import numpy as np

from head import HIGH, LOW, bearing, hang, smooth, wide

# 每列的方位角，和背后几列各节的高度。最外两列跟着耳下那两绺走。
ANGLES = np.array([-108, -90, -72, -48, -24, 0, 24, 48, 72, 90, 108.])
HEIGHTS = np.array([1.0, .56, .12, -.32, -.78, -1.24, -1.72, -2.24])
JOINTS = len(HEIGHTS) - 1
BACK = list(ANGLES).index(0)


def middle(p):
    """耳下一绺的中线，从上到下八个点，都按她左手那边算。"""
    line = []
    for y in np.linspace(1.30, -.72, len(HEIGHTS)):
        q = p[np.abs(p[:, 1] - y) < .10]
        x = np.abs(q[:, 0])
        if y < .75:
            q = q[x > np.quantile(x, .35)]
        line.append([np.abs(q[:, 0]).mean(), y, q[:, 2].mean()])
    line = np.array(line)
    line[1:-1] = .25 * line[:-2] + .5 * line[1:-1] + .25 * line[2:]
    return line


class Bones:
    def __init__(self, ears):
        beside = sum(middle(g['p']) for g in ears) / len(ears)
        self.chain = np.array([beside * [np.sign(q), 1, 1] if abs(q) > 100
                               else hang(np.full(len(HEIGHTS), q), HEIGHTS, -.10, limit=False)[0] for q in ANGLES])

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

    def half(self, p, sign, inner=0.):
        """按方位角在挨着的两列之间混合，只用这一边的几列。inner 是有几成算里衬。

        躺下时头发从正中偏右分开，往两边铺，跨着两边的面会被扯长。
        """
        q, y = np.clip(bearing(p)[0], -90, 90), p[:, 1]
        # 里衬按左右位置归到正后面的几列，再往下也只跟着上面三节。
        across = np.degrees(np.arcsin(np.clip(p[:, 0] / wide(np.clip(y, LOW, HIGH)), -1, 1)))
        q, y = q + (across - q) * inner, y + (np.maximum(y, -.12) - y) * inner
        q = np.clip(q, *((ANGLES[BACK], 90) if sign > 0 else (-90, ANGLES[BACK - 1])))
        c = np.clip(np.searchsorted(ANGLES, q, side='right') - 1, 0, len(ANGLES) - 2)
        u = smooth((q - ANGLES[c]) / (ANGLES[c + 1] - ANGLES[c]), 0, 1)
        return self.weigh(y, [(c, 1 - u), (c + 1, u)])

    def lock(self, p):
        """整束归一边。"""
        low = p[:, 1] < .4
        return self.half(p, 1 if np.median(bearing(p[low] if low.any() else p)[0]) > ANGLES[BACK - 1] / 2 else -1)

    def sheet(self, p):
        """左右连着的一片，从正后方分成两半。

        里头横着的一层是里衬，贴着后背，离最外侧的发骨有三十厘米。跟着那一列走的话，发尾一弯，它就像一块布甩到身前。
        """
        q, out = bearing(p)
        left, joint, weight = q < 0, np.zeros((len(p), 4), int), np.zeros((len(p), 4))
        inner = smooth(-out, .45, .95) * smooth(p[:, 1], -1.15, -.85)
        for sign, m in ((-1, left), (1, ~left)):
            joint[m], weight[m] = self.half(p[m], sign, inner[m])
        return joint, weight

    def ear(self, p):
        """耳下那绺往下多跟着旁边厚的那束走，跑起来不会单独飘开一根。"""
        sign, n = np.sign(p[:, 0].mean()), len(p)
        share = .8 * (1 - smooth(p[:, 1], -.15, .65))
        column = lambda angle: np.full(n, list(ANGLES).index(angle * sign))
        return self.weigh(p[:, 1], [(column(108), 1 - share), (column(90), share)])

    def bow(self, p):
        """蝴蝶结跟着正后方那一列的上两节。"""
        return self.weigh(np.minimum(1.02, p[:, 1] * .75 + .30), [(np.full(len(p), BACK), np.ones(len(p)))])
