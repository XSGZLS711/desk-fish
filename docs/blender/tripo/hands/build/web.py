"""拇指和食指之间的那片皮肤。原件雕成一个尖的缺口，拇指一张开就撑出一个角，这里改成一道圆弧。"""
import numpy as np

from limb import FINGERS, unit

# 圆弧的圆心和半径，写在虎口自己的平面里：第一个数朝拇指，第二个数朝食指尖。
CENTER, RADIUS = np.array([.1165, .3365]), .0305
# 食指一侧接到指侧的这条直线上，拇指一侧顺着原来的边。
SIDE = np.array([[.0868, .430], [.0868, .395], [.0862, .360]])
# 离边多深以后就不动了。
DEPTH = .055


def plane():
    """虎口所在平面的三个方向，按列排：朝拇指、朝食指尖、垂直。"""
    index, thumb = unit(FINGERS['Index']['along']), unit(FINGERS['Thumb']['along'])
    out = unit(np.cross(index, thumb))
    up = unit(index - out * (index @ out))
    return np.stack([np.cross(out, up), up, out], 1)


def first(way, a, b):
    """从圆心朝 way 这些方向出发，最先碰到线段 a-b 的距离，碰不到是无穷大。"""
    out = np.full(len(way), np.inf)
    edge = b - a
    for k, w in enumerate(way):
        cross = w[0] * edge[:, 1] - w[1] * edge[:, 0]
        with np.errstate(divide='ignore', invalid='ignore'):
            far = (a[:, 0] * edge[:, 1] - a[:, 1] * edge[:, 0]) / cross
            at = (a[:, 0] * w[1] - a[:, 1] * w[0]) / cross
        hit = (far > 0) & (at >= -1e-9) & (at <= 1 + 1e-9)
        if hit.any():
            out[k] = far[hit].min()
    return out


def round_off(hand, faces):
    """hand 是手掌坐标，返回挪好的点。"""
    axes = plane()
    flat = hand @ axes[:, :2] - CENTER
    near = np.abs(hand @ axes[:, 2] - (hand @ axes[:, 2])[np.linalg.norm(flat, axis=1).argmin()]) < .12
    angle, far = np.arctan2(flat[:, 1], flat[:, 0]), np.linalg.norm(flat, axis=1)
    # 从正左上方的食指一侧，逆时针经过下面，到右上方的拇指一侧。
    turn = np.mod(angle - np.radians(80), 2 * np.pi)
    ways = np.linspace(0, np.radians(330), 331)
    way = np.stack([np.cos(ways + np.radians(80)), np.sin(ways + np.radians(80))], 1)
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = edges[(far[edges] < .16).all(1) & near[edges].all(1)]
    now = first(way, flat[edges[:, 0]], flat[edges[:, 1]])
    side = SIDE - CENTER
    arc = np.radians(np.linspace(180, 315, 60))
    path = np.concatenate([side, RADIUS * np.stack([np.cos(arc), np.sin(arc)], 1)])
    want = first(way, path[:-1], path[1:])
    # 两边都碰得到的方向才挪。
    both = np.isfinite(now) & np.isfinite(want)
    move = np.zeros(len(ways))
    move[both] = want[both] - now[both]
    move[np.abs(move) > .05] = 0
    for _ in range(12):
        move[1:-1] = (move[:-2] + 2 * move[1:-1] + move[2:]) / 4
    deep = np.clip((far - np.interp(turn, ways, np.where(np.isfinite(now), now, 9))) / DEPTH, 0, 1)
    amount = np.interp(turn, ways, move, 0, 0) * (1 - deep * deep * (3 - 2 * deep)) * near * (far < .16)
    step = flat / np.maximum(far, 1e-6)[:, None] * amount[:, None]
    return hand + step @ axes[:, :2].T


def turned(before, normals, after, faces):
    """面挪动以后，法线跟着转同样的角度，雕刻的细节不丢。"""
    def smooth_normals(points):
        corner = points[faces]
        face = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
        out = np.zeros_like(points)
        for k in range(3):
            np.add.at(out, faces[:, k], face)
        return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
    a, b = smooth_normals(before), smooth_normals(after)
    # 把 a 转到 b 的最短旋转，用在原来的法线上。
    axis, dot = np.cross(a, b), (a * b).sum(1, keepdims=True)
    out = normals * dot + np.cross(axis, normals) + axis * (axis * normals).sum(1, keepdims=True) / (1 + dot)
    out = np.where(np.linalg.norm(after - before, axis=1, keepdims=True) + np.linalg.norm(axis, axis=1, keepdims=True) > 1e-9, out, normals)
    return out / np.linalg.norm(out, axis=1, keepdims=True)
