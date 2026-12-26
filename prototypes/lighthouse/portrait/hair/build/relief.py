"""头发要让开的面：从 scenes.mjs 存的三角形量出高低，陡的边垫成坡。"""
import base64

import numpy as np

EMPTY = -9.                     # 没有东西的地方


def triangles(things, *names):
    """名字以这几样开头的东西，每个三角形三个角。不给名字就是全部。"""
    return np.concatenate([np.frombuffer(base64.b64decode(text), '<f4').reshape(-1, 3, 3).astype(float)
                           for name, text in things.items() if name.startswith(names or '')])


def heights(triangles, u0, v0, step, columns, rows):
    """顺着三角形的第二个坐标往下看，每格最高的一面有多高。第一格的中心在 (u0, v0)，往后每格 step 米。"""
    top = np.full((rows, columns), EMPTY)
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    area = (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2]) - (c[:, 0] - a[:, 0]) * (b[:, 2] - a[:, 2])
    flat = triangles[:, :, [0, 2]]
    low = np.maximum(np.floor((flat.min(1) - [u0, v0]) / step).astype(int), 0)
    high = np.minimum(np.ceil((flat.max(1) - [u0, v0]) / step).astype(int), [columns - 1, rows - 1])
    for i in np.flatnonzero((np.abs(area) > 1e-12) & (low <= high).all(1)):
        x = u0 + np.arange(low[i, 0], high[i, 0] + 1)[None] * step
        z = v0 + np.arange(low[i, 1], high[i, 1] + 1)[:, None] * step
        u = ((x - a[i, 0]) * (c[i, 2] - a[i, 2]) - (c[i, 0] - a[i, 0]) * (z - a[i, 2])) / area[i]
        v = ((b[i, 0] - a[i, 0]) * (z - a[i, 2]) - (x - a[i, 0]) * (b[i, 2] - a[i, 2])) / area[i]
        inside = (u >= -.001) & (v >= -.001) & (u + v <= 1.001)
        y = np.where(inside, a[i, 1] + u * (b[i, 1] - a[i, 1]) + v * (c[i, 1] - a[i, 1]), EMPTY)
        cell = np.s_[low[i, 1]:high[i, 1] + 1, low[i, 0]:high[i, 0] + 1]
        top[cell] = np.maximum(top[cell], y)
    return top


def banked(high, step, steep=1.1):
    """高的地方往四周垫一圈坡，最多这么陡。头发搭在上面是一条线，不会贴着陡边直上直下。"""
    straight, skew = steep * step, steep * step * 2**.5
    out, ramp = high.copy(), straight * np.arange(high.shape[1])
    # 先从头到尾，再从尾到头，每一行从上一行接过来，行里往两边铺。
    for rows in (out, out[::-1]):
        for i, row in enumerate(rows):
            if i:
                last = rows[i - 1]
                row[:] = np.maximum(row, last - straight)
                row[1:] = np.maximum(row[1:], last[:-1] - skew)
                row[:-1] = np.maximum(row[:-1], last[1:] - skew)
            row[:] = np.maximum.accumulate(row + ramp) - ramp
            row[::-1] = np.maximum.accumulate(row[::-1] + ramp) - ramp
    return out


def bed(empty, sleep, turned):
    """床面，每格四个高度：平躺着压下去的，翻过头压下去的，没人压的，没人压又连折着的被子一起算的。

    后两样把陡的边垫成坡。返回存成十六位整数的高度，满格一米，和格子从哪起。
    """
    x, z, step, columns, rows = 1.40, -1.04, .004, 300, 420

    def top(things, *names):
        return heights(triangles(things, *names), x, z, step, columns, rows)
    bare = 'bed_FittedSheet', 'bed_Pillow', 'bed_Case'
    plain = top(empty, *bare)
    high = np.stack([top(sleep, *bare), top(turned, *bare), banked(plain, step), banked(np.maximum(plain, top(empty, 'bed_Fold_')), step)], -1)
    return np.round(np.clip(high, 0, 1) * 65535).astype('<u2').reshape(-1, 4), dict(x=x, z=z, step=step, columns=columns)


def window(seat, rests):
    """坐在飘窗上时头发要让开的两面：坐垫连窗台有多高，靠垫朝屋子的那面在哪。返回每格两个数，和两份格子各从哪起。

    坐垫按 (x, z) 排，靠垫按 (z, y) 排，放在同一张大小的格子里，空着的地方是 EMPTY。
    """
    seat, rests = triangles(seat), triangles(rests)
    columns, rows, pad, back = 86, 86, dict(x=-1.28, z=-2.70, step=.016), dict(z=-2.42, y=.16, step=.012)

    def faced(triangles, u0, v0, step, wide, long, fine, clean=lambda top, u, v: top):
        """每格取里面 fine×fine 个点中最高的，细的棱不漏。"""
        s = step / fine
        u, v = (at - (fine - 1) / 2 * s + s * np.arange(n * fine) for at, n in ((u0, wide), (v0, long)))
        top = clean(heights(triangles, u[0], v[0], s, len(u), len(v)), u[None], v[:, None])
        out = np.full((rows, columns), EMPTY)
        out[:long, :wide] = banked(top.reshape(long, fine, wide, fine).max((1, 3)), step)
        return out

    def sill(top, x, z):
        """窗框那一圈外面当窗台一样高。矮的是坐垫底下的抽屉，不算。"""
        top = np.where((top == EMPTY) & (np.hypot(x, z) > 2.6), .276, top)
        return np.where(top < .12, EMPTY, top)
    faces = np.stack([faced(seat, pad['x'], pad['z'], pad['step'], 82, 86, 4, sill),
                      faced(rests[..., [2, 0, 1]], back['z'], back['y'], back['step'], 86, 50, 3)], -1)
    return faces.astype('<f4').reshape(-1, 2), dict(columns=columns, pad=pad, back=back)
