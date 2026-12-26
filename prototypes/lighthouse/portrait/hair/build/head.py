"""头壳和长发垂落的外形。量头发在哪个方位、离外形多远，都照它们算；辫子贴着头壳走。

坐标和人物模型一致：一个单位合二十厘米，+Y 朝上，+Z 朝前，+X 是她的左手边。
方位角从正后方量起，往她左手边为正。仰角从头心的水平面量起，往上为正。角度都用度。
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

# 头心。头发到了这个高度不再贴着头，改成往下垂。
CENTRE = np.array([0, 1.25, .2])
LOW, HIGH = -2.2, 1.25

# 垂落的外形，一行一个高度：半宽，前后厚度的一半，中线的前后位置。
# 越往下越宽，也越往后收，正面看得见两侧的卷。
OUTLINE = np.array([
    [-2.2, 1.98, .84, -.68],
    [-1.5, 1.94, .87, -.65],
    [-1.0, 1.80, .90, -.57],
    [-.5, 1.62, .96, -.42],
    [0, 1.52, 1.05, -.22],
    [.5, 1.53, 1.13, -.02],
    [.9, 1.52, 1.18, .12],
    [1.25, 1.44, 1.19, .20],
])
wide, thick, middle = (PchipInterpolator(OUTLINE[:, 0], OUTLINE[:, i]) for i in (1, 2, 3))


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))


def outward(p):
    """朝外的方向：头上从头心往外，头以下从身子的竖轴往外。"""
    q = p - CENTRE
    k = smooth(p[..., 1], .4, 1.5)[..., None]
    return unit(k * q + (1 - k) * (q * np.array([1, 0, 1.])))


def hang(angle, y, out=0., limit=True):
    """方位角、高度、离外形的距离 → 空间点和朝外的方向。limit 为假时，最低处再往下顺着外形的趋势延长。"""
    h = np.clip(y, LOW, HIGH) if limit else y
    r = np.radians(angle)
    a, b = wide(h), thick(h)
    n = unit(np.stack([np.sin(r) / a, 0 * r, -np.cos(r) / b], -1))
    p = np.stack([a * np.sin(r), np.broadcast_to(y, r.shape).astype(float), middle(h) - b * np.cos(r)], -1)
    return p + n * np.asarray(out)[..., None], n


def girth(angle, y):
    """在这个方位和高度，方位角转一弧度走多远。"""
    h, r = np.clip(y, LOW, HIGH), np.radians(np.clip(angle, -120, 120))
    return np.hypot(wide(h) * np.cos(r), thick(h) * np.sin(r))


def bearing(p):
    """点的方位角，和它在外形外面多少。"""
    y = np.clip(p[:, 1], LOW, HIGH)
    a, b, z = wide(y), thick(y), middle(y)
    q = np.arctan2(p[:, 0] / a, -(p[:, 2] - z) / b)
    out = (np.hypot(p[:, 0] / a, (p[:, 2] - z) / b) - 1) * np.hypot(a * np.sin(q), b * np.cos(q))
    return np.degrees(q), out


def elevation(p):
    """从头心看出去的方位角和仰角。"""
    d = unit(p - CENTRE)
    return np.degrees(np.arctan2(d[:, 0], -d[:, 2])), np.degrees(np.arcsin(np.clip(d[:, 1], -1, 1)))


def direction(angle, up):
    a, e = np.radians(180 - np.asarray(angle, float)), np.radians(np.asarray(up, float))
    return np.stack([np.cos(e) * np.sin(a), np.sin(e), np.cos(e) * np.cos(a)], -1)


class Head:
    """从原来的头发拟合一个光滑的头壳。"""

    def __init__(self, hair):
        p = np.concatenate(hair) - CENTRE
        r = np.linalg.norm(p, axis=1)
        d = p / r[:, None]
        up, around = np.degrees(np.arcsin(d[:, 1])), np.degrees(np.arctan2(d[:, 0], d[:, 2]))
        rays, reach = [], []
        for e in range(-5, 90, 6):
            narrow = max(.2, np.cos(np.radians(e)))
            for a in range(-180, 180, int(12 / narrow)):
                near = (abs(up - e) < 4) & (abs((around - a + 180) % 360 - 180) < 6 / narrow)
                if near.sum() > 4:
                    y, x = np.radians(e), np.radians(a)
                    rays.append([np.cos(y) * np.sin(x), np.sin(y), np.cos(y) * np.cos(x)])
                    reach.append(min(1.52, np.percentile(r[near], 92)))
        a = self._terms(np.array(rays))
        self.fit = np.linalg.solve(a.T @ a + 1e-3 * np.eye(a.shape[1]), a.T @ np.array(reach))

    @staticmethod
    def _terms(d):
        x, y, z = d[..., 0], d[..., 1], d[..., 2]
        return np.stack([np.ones_like(x), y, z, y * y, z * z, y * z, x * x * y, y**3, z**3, y * y * z, z * z * y,
                         y**4, z**4, y * y * z * z, x * x * z * y], -1)

    def radius(self, d):
        return np.clip(self._terms(d) @ self.fit, 1.1, 1.6)

    def wrap(self, d):
        """头心水平面以下慢慢收进去，一直包到后颈。"""
        e = np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1)))
        level = unit(np.stack([d[..., 0], np.maximum(d[..., 1], 0), d[..., 2]], -1))
        return self.radius(level) * (1 - .13 * smooth(-e, 0, 62))

    def dome(self, angle, up, lift=0.):
        """头顶上的点和朝外的方向。"""
        d = direction(angle, up)
        return CENTRE + d * (self.radius(d) + lift)[..., None], d

    def nape(self, angle, up, lift=0.):
        """同 dome，可以一直量到后颈。"""
        d = direction(angle, up)
        return CENTRE + d * (self.wrap(d) + lift)[..., None], d
