"""做头发用的几种零件：成片的发束、拢起来的头顶、发辫、垂下来的一把、骑在束上的细绺，还有衬在里面的底。

每件都是行列排开的点，行从发根到发梢，列横着数。除了点、法线和三角面，还带着画头发要用的数：

    t      从发根到发梢的进度
    s      横着数过去的位置，细纹按它排
    line   离束边多远
    crest  鼓起多少
    deep   往里多深
    flow   发丝的走向
    front  朝外的一面，还是背着人的一面

每束还有一个随机数 tint，让颜色错开一点，在 halfup.py 里发。
"""
from dataclasses import dataclass

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d

from head import CENTRE, HIGH, elevation, girth, hang, outward, smooth, unit


@dataclass(frozen=True)
class Style:
    """一排发束共用的样子。"""
    width: tuple                 # 从根到梢的宽窄：（进度，几倍宽）
    wave: float = .12            # 前后起伏多少
    start: float = .35           # 垂下多长开始弯
    full: float = 1.5            # 垂下多长弯到最足
    hook: float = .80            # 发尾最后多长一段往外卷
    twist: float = .12           # 弯的时候束面跟着扭多少
    rise: tuple = (.16, .52)     # 从哪里到哪里慢慢变厚
    crown: float = .07           # 头顶那一段是最厚处的几成
    thin: float = .18            # 发尾薄掉几成
    square: tuple = (2.5, 1.75)  # 截面：前一个数大，两边更方。后一个数大，顶上更平
    back: float = .85            # 背面的厚度是正面的几成
    grooves: tuple = ()          # 束面上的浅沟：（横向位置，深浅，粗细）
    level: float = .12           # 正面的法线往外形靠多少，靠得多就显得平顺


def lattice(p, n, rows, cols, least=None):
    """行列排开的点连成三角面，正面朝着法线，比 least 还小的面丢掉。"""
    i, j = np.arange(rows - 1)[:, None], np.arange(cols - 1)[None]
    a = i * cols + j
    f = np.concatenate([np.stack([a, a + cols, a + 1], -1).reshape(-1, 3),
                        np.stack([a + 1, a + cols, a + cols + 1], -1).reshape(-1, 3)])
    across = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    wrong = (across * n[f].sum(1)).sum(1) < 0
    f[wrong] = f[wrong][:, ::-1]
    return f if least is None else f[np.linalg.norm(across, axis=1) > least]


def spread(v, n):
    return np.broadcast_to(np.asarray(v, float), (n,)).astype(float)


def tangent(p):
    return unit(np.gradient(p, axis=0))


def piece(p, facing, index, s, line, crest, t, settle=None, mix=0.):
    """行列排开的点做成一件。facing 是大致朝外的方向，settle 和 mix 让法线往给定的方向靠一些。"""
    rows, cols = p.shape[:2]
    flow = tangent(p)
    n = unit(np.cross(flow, np.gradient(p, axis=1)) + 1e-12)
    n = n * np.where((n * facing).sum(-1, keepdims=True) < 0, -1, 1)
    if settle is not None:
        n = unit(n * (1 - mix) + settle * mix)
    p, n = p.reshape(-1, 3), n.reshape(-1, 3)
    every = lambda v: np.broadcast_to(np.asarray(v, float), (rows, cols)).reshape(-1).copy()
    return dict(shape=(rows, cols), index=index, p=p, n=n, f=lattice(p, n, rows, cols, 1e-11), t=every(t),
                s=every(s), line=every(line), crest=np.clip(every(crest), 0, 1), deep=every(0.),
                flow=flow.reshape(-1, 3), front=np.ones(rows * cols, bool))


# —— 成片的发束 ——

ROWS, COLS = 120, 19
# 头顶那一段每行的仰角，从发旋到耳朵的高度。
CROWN = np.linspace(89, 2, 28)


def fall(angles, length, phase, swing, span, style, side, tip):
    """一排发束垂下来的中线：左右摆着往下走，发尾往外卷。返回方位角、高度、垂了多长、摆到哪。"""
    n = len(angles)
    q, y = angles.astype(float).copy(), np.full(n, HIGH)
    s, step = np.linspace(0, 1, ROWS)[None] * length[:, None], length / (ROWS - 1)
    beat = 2 * np.pi * s / span[:, None] + phase[:, None]
    lean = swing[:, None] * smooth(s, style.start, style.full) * np.sin(beat)
    end = smooth(s, (length - style.hook)[:, None], (length + .10)[:, None])
    lean = lean * (1 - .6 * end) + side[:, None] * np.broadcast_to(tip, (n,))[:, None] * end
    angle, height = np.zeros((n, ROWS)), np.zeros((n, ROWS))
    for j in range(ROWS):
        angle[:, j], height[:, j] = q, y
        k = np.radians(lean[:, j])
        around = girth(q, y)
        y = y - np.cos(k) * step
        q = q + np.degrees(np.sin(k) * step / around)
    return angle, height, s, beat


def crowned(head, angle, lift, base, inset):
    """头顶那一段：贴着头壳，从发旋下来接到垂落的一段。lift 是垂落那一段第一行离外形多远，base 是其中整束的部分。"""
    ease = lambda *at: np.interp(CROWN, *at)[:, None]
    lift = ((lift - base) * ease([2, 45, 89], [1., .8, .55])
            + (-inset + (base + inset) * ease([2, 30, 60, 89], [1., .6, .15, 0.])) - .03 * smooth(CROWN, 50, 86)[:, None])
    shape = len(CROWN), COLS
    return head.dome(np.broadcast_to(angle, shape), np.broadcast_to(CROWN[:, None], shape), lift)


def sheets(head, angles, half, length, phase, swing, span, side, tip, thick, flare, index, style,
           inset=0., out=0., sink=0., over=(.25, 1.7), turn=0., deep=None, skip=0):
    """并排的几束，每束是贴着头壳和垂落外形的一片，正反两面。上半截边挨着边合成一整面，下半截各自收窄。

    angles 是每束的方位角，half 是根部半宽占多少度，length 是垂多长，phase、swing、span 是左右摆的起点、幅度和一个来回多长。
    side 是发尾往哪边卷，tip 是卷过多少度，flare 是发尾往外翘多少。index 是第一束的编号。
    inset 是整层往里收多少，out 是每束再往外多少，sink 是垂下来以后陷进去多少，over 是在哪一段陷完。
    turn 是前后起伏的先后，deep 给出画的时候要暗多少，skip 是省掉头顶几行（盖在外层底下看不见）。
    """
    n = len(angles)
    half, length, phase, swing, span, out, turn = (spread(v, n) for v in (half, length, phase, swing, span, out, turn))
    angle, height, s, beat = fall(angles, length, phase, swing, span, style, side, tip)
    v, e = np.linspace(0, 1, ROWS), np.linspace(-1, 1, COLS)
    e = np.sign(e) * np.abs(e)**.8
    bent = smooth(s, style.start, style.full)
    base = (-inset + out[:, None] + style.wave * bent * np.cos(beat + turn[:, None])
            + flare * smooth(v, .78, 1.)[None] - spread(sink, n)[:, None] * smooth(s, *over))
    done = []
    for c in range(n):
        around = girth(angle[c], height[c])
        dx = np.gradient(gaussian_filter1d(angle[c], 2, mode='nearest')) * np.pi / 180 * around
        dy = np.gradient(gaussian_filter1d(height[c], 2, mode='nearest'))
        k = np.hypot(dx, dy)
        dx, dy = dx / k, dy / k
        root = np.radians(half[c]) * around[0]
        width = np.maximum(np.radians(half[c]) * around * np.interp(v, *style.width), .004)
        body = (thick * (style.crown + (1 - style.crown) * smooth(v, *style.rise))
                * np.clip(width / (.55 * np.radians(half[c]) * around), 0, 1)**.9 * (1 - style.thin * smooth(v, .60, .97)))
        for front in (True, False):
            x = e[None] * width[:, None]
            bulge = (np.maximum(0, 1 - np.abs(e)**style.square[0])**(1 / style.square[1]))[None] * np.ones((ROWS, 1))
            for place, depth, wide in style.grooves if front else ():
                bulge = bulge * (1 - depth * np.exp(-((e - place) / wide)**2)[None] * smooth(v, .10, .45)[:, None]
                                 * (1 - smooth(v, .9, 1.))[:, None])
            tilt = style.twist * bent[c] * np.sin(beat[c])
            lift = (base[c][:, None] + (1 if front else -1) * bulge * body[:, None] * (1 if front else style.back)
                    + tilt[:, None] * x)
            q = angle[c][:, None] + np.degrees(x * (-dy)[:, None] / around[:, None])
            p, n0 = hang(q, height[c][:, None] + x * dx[:, None], lift)
            top, n1 = crowned(head, q[:1], lift[:1], base[c][0], inset)
            p, n0 = np.concatenate([top, p[1:]]), np.concatenate([n1, n0[1:]])
            arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p[:, COLS // 2], axis=0), axis=1))]
            t = arc / arc[-1]
            # 两段的接头抹平，光泽不在这里折一道。
            p = gaussian_filter1d(p, 1.2, axis=0, mode='nearest')
            seam = np.exp(-((np.arange(len(p)) - len(CROWN)) / 9.)**2)[:, None, None]
            p = p + (gaussian_filter1d(p, 6, axis=0, mode='nearest') - p) * seam
            n0 = unit(n0 + (gaussian_filter1d(n0, 7, axis=0, mode='nearest') - n0) * seam)
            p, n0, t = p[skip:], n0[skip:], t[skip:]
            rows = len(p)
            flow = tangent(p)
            n2 = unit(np.cross(flow, np.gradient(p, e, axis=1)))
            n2 *= np.sign((n2 * n0).sum(-1).mean()) * (1 if front else -1)
            if front:
                mix = style.level + (1 - style.level) * smooth(p[..., 1], .6, 1.5)[..., None]
                n2 = unit(n2 * (1 - mix) + n0 * mix)
            grid = (p, n2, e)
            p, n2, t = p.reshape(-1, 3), n2.reshape(-1, 3), np.repeat(t, COLS)
            u = np.broadcast_to(e, (rows, COLS)).reshape(-1)
            edge = np.repeat(np.r_[np.full(rows - ROWS, root), width] if rows > ROWS else width, COLS)
            crest = 1 - u * u
            for place, depth, wide in style.grooves if front else ():
                crest = crest * (1 - .55 * depth * np.exp(-((u - place) / wide)**2) * smooth(t, .2, .5))
            done.append(dict(shape=(rows, COLS), index=index + c, p=p, n=n2, f=lattice(p, n2, rows, COLS, 1e-10), t=t,
                             s=u * np.radians(half[c]) * 1.5 + 3.1 * (index + c),
                             line=np.where(front, (1 - np.abs(u)) * edge, 0.) + .030 * smooth(p[:, 1], .55, 1.5),
                             crest=np.clip(crest, 0, 1) * (1 if front else .45),
                             deep=np.zeros(rows * COLS) if deep is None else deep(p[:, 1]),
                             flow=flow.reshape(-1, 3), front=np.full(rows * COLS, front),
                             **({'grid': grid} if front else {})))
    return done


# —— 拢起来的头顶 ——

def combed(head, knot, index, n=11, rows=44, cols=13):
    """上半头发从发带后沿拢到脑后的扎点 knot：合起来是一整片，梳齿留下浅浅几道起伏。"""
    tilt = np.radians(13.)

    def root(v):
        k = np.radians((90 - 22.) * v)
        return unit(np.stack([np.sin(k), np.cos(k) * np.cos(tilt), np.cos(k) * np.sin(tilt)], -1))
    goal = unit(knot - CENTRE)
    cuts = np.cumsum(np.r_[0, 1 + .42 * np.sin(np.arange(n) * 2.4 + .6)])
    cuts = cuts / cuts[-1] * 2 - 1
    e, u = np.linspace(-1, 1, cols), np.linspace(0, 1, rows)[:, None]
    e = np.sign(e) * np.abs(e)**.85
    done = []
    for i in range(n):
        a, b = cuts[i], cuts[i + 1]
        v = (a + b) / 2 + (b - a) / 2 * e * 1.04
        d0 = root(np.clip(v, -1.02, 1.02))
        turn = np.arccos(np.clip(d0 @ goal, -1, 1))[None]
        d = unit(np.sin((1 - u) * turn)[..., None] * d0[None] + np.sin(u * turn)[..., None] * goal)
        bulge = np.maximum(0, 1 - np.abs(e)**2.4)**(1 / 1.5)
        r = (head.wrap(d) + .03 + (.08 - .03) * u - .085 * (1 - smooth(u, .0, .17)) + .078 * np.sin(np.pi * u)
             + .016 * bulge[None] * (.25 + .75 * smooth(u, .08, .6)) * (1 - .4 * smooth(u, .85, 1.)))
        p = CENTRE + d * r[..., None]
        ring = knot + unit(d0 - (d0 @ goal)[:, None] * goal) * .12 * (1 + .18 * bulge[:, None])
        q = smooth(u, .68, 1.)[..., None]
        p = p * (1 - q) + ring[None] * q
        half = np.linalg.norm(p[:, -1] - p[:, 0], axis=1)[:, None] / 2
        done.append(piece(p, d, index + i, (v * 1.9)[None],
                          (1 - np.abs(e))[None] * half + .030 * (1 - smooth(u, .35, .85)),
                          (1 - np.abs(e)**2)[None] * .42 + .58, .10 + .45 * u, settle=d, mix=.62))
    return done


# —— 沿着一条线走的零件 ——

def frames(points, n=220, up=None):
    """穿过控制点的顺滑中线，和沿程不乱转的截面方向。返回点、走向、朝外、横向和全长。"""
    p = np.asarray(points, float)
    knots = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1)**.6)]
    line = CubicSpline(knots, p, bc_type='natural')
    u = np.linspace(0, knots[-1], 2000)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line(u), axis=0), axis=1))]
    c = line(np.interp(np.linspace(0, arc[-1], n), arc, u))
    along, out = tangent(c), np.zeros_like(c)
    v = np.array(up if up is not None else outward(c[:1])[0], float)
    for i in range(n):
        v = v - (v @ along[i]) * along[i]
        v /= np.linalg.norm(v)
        out[i] = v
    return c, along, out, np.cross(along, out), arc[-1]


def at(a, k):
    """按小数行号取值。"""
    i = np.clip(np.floor(k).astype(int), 0, len(a) - 2)
    f = (k - i)[..., None] if a.ndim > 1 else k - i
    return a[i] * (1 - f) + a[i + 1] * f


def section(along, out):
    """中线上每一点的截面方向：垂直于走向的朝外和横向。"""
    out = unit(out - (out * along).sum(1)[:, None] * along)
    return out, np.cross(along, out)


def rope(points, half, thick, strand, pitch, index, taper, phase=0., cols=14):
    """三股辫：三条压扁的软绳绕着走。half、thick 是绕多宽多厚，strand 是每股多粗，pitch 是绕一圈走多长。"""
    c, _, out, across, long = frames(points, n=500)
    rows = int(long / .022)
    u = np.linspace(0, 1, rows)
    k = u * (len(c) - 1)
    size = PchipInterpolator(np.linspace(0, 1, len(taper)), taper)(u)
    th = np.linspace(0, 2 * np.pi, cols + 1)
    done = []
    for j in range(3):
        turn = 2 * np.pi * (u * long / pitch) + 2 * np.pi * j / 3 + phase
        end = smooth(u, 0, .03) * (1 - .4 * smooth(u, .97, 1.))
        middle = (at(c, k) + at(across, k) * (half * np.sin(turn) * end * size)[:, None]
                  + at(out, k) * (thick * np.sin(2 * turn) * end * size)[:, None])
        middle = gaussian_filter1d(middle, 1.5, axis=0, mode='nearest')
        n, b = section(tangent(middle), at(out, k))
        fat = strand * (.94 + .14 * np.abs(np.sin(turn))) * size
        facing = b[:, None] * np.cos(th)[None, :, None] + n[:, None] * np.sin(th)[None, :, None]
        p = (middle[:, None] + b[:, None] * (np.cos(th)[None] * fat[:, None])[..., None]
             + n[:, None] * (np.sin(th)[None] * fat[:, None] * .84)[..., None])
        done.append(piece(p, facing, index + j, th[None] * fat[:, None] * 1.3, .2, smooth(np.sin(th), -.45, .80)[None],
                          .30 + .3 * u[:, None]))
    return done


def tails(points, radius, index, places, rng, wave, span, phase, up, curl, rows=80, cols=15):
    """扎点垂下来的一把：几绺一起起伏，梢上各自收尖。places 是每一绺在截面里的位置。"""
    c, _, out, across, long = frames(points, up=up)
    size = PchipInterpolator(np.linspace(0, 1, len(radius)), radius)
    th = np.linspace(0, 2 * np.pi, cols + 1)
    done = []
    for i, (x, y) in enumerate(places):
        reach = 1 - .14 * rng.uniform(0, 1)
        u = np.linspace(0, 1, rows) * reach
        k, r, v = u * (len(c) - 1), size(u), u / reach
        apart = .55 + (1. - .55) * smooth(v, .1, .6)
        beat = 2 * np.pi * u * long / span + phase + rng.uniform(-.25, .25)
        bent = smooth(u * long, .15, .9)
        middle = (at(c, k) + at(across, k) * (r * x * apart + wave * bent * np.sin(beat)
                                              + np.sign(x + .01) * curl * smooth(v, .8, 1.)**2)[:, None]
                  + at(out, k) * (r * y * .85 * apart + .6 * wave * bent * np.cos(beat))[:, None])
        n, b = section(tangent(middle), at(out, k))
        w = r * .52 * np.interp(v, [0, .45, .7, .86, .95, 1.], [1., 1.06, .90, .55, .24, .0])
        w = np.maximum(w, .0015)
        facing = b[:, None] * np.cos(th)[None, :, None] + n[:, None] * np.sin(th)[None, :, None]
        sx = np.sign(np.cos(th)) * np.abs(np.cos(th))**.9
        p = (middle[:, None] + b[:, None] * (sx[None] * w[:, None])[..., None]
             + n[:, None] * (np.sin(th)[None] * w[:, None] * .85)[..., None])
        done.append(piece(p, facing, index + i, (th * .9)[None] * w[:, None], np.abs(np.sin(th))[None] * w[:, None] + .004,
                          smooth(np.sin(th), -.2, .75)[None], .30 + (1 - .30) * v[:, None]))
    return done


def slant(p):
    """细绺搭着的方向。照理要用沿程的走向，试做时取错了轴，细绺因此斜搭着，露出来的比算的窄一些。

    点头定下来的就是这个样子，换成 tangent 样子会变。
    """
    return unit(np.gradient(p, axis=1))


def slips(parents, rng, index, where, away, past, wide, lift, thick, rows=70, cols=13):
    """骑在大束上的细绺：半道从面里浮出来，顺着大束走，梢上各自收成一个尖。

    where 里每一项是（横向位置，横向漂移，从哪里浮出来）。away、past 是梢上往旁边、往下多走多少，wide 是半宽，都给范围。
    """
    done = []
    for g in parents:
        p, n, e = g['grid']
        m, w = p.shape[:2]
        u = np.linspace(0, 1, rows)
        for x, drift, start in where:
            a = np.clip(x + rng.uniform(-.05, .05), -.86, .86)
            sign, start = np.sign(a), start + rng.uniform(-.06, .06)
            r = (start + (1 - start) * u) * (m - 1)
            col = np.interp(np.clip(a - sign * drift * smooth(u, .35, 1.), -1, 1), e, np.arange(w))
            i, j = np.clip(np.floor(r).astype(int), 0, m - 2), np.clip(np.floor(col).astype(int), 0, w - 2)
            fi, fj = (r - i)[:, None], (col - j)[:, None]
            on = lambda v: ((v[i, j] * (1 - fj) + v[i, j + 1] * fj) * (1 - fi)
                            + (v[i + 1, j] * (1 - fj) + v[i + 1, j + 1] * fj) * fi)
            q = on(p)
            out = unit(gaussian_filter1d(on(n), 3, axis=0, mode='nearest'))
            along = slant(q)
            across = np.cross(along, out)
            side = np.sign((across[-1] * (p[-1 - m // 6, -1] - p[-1 - m // 6, 0])).sum()) * sign
            half = rng.uniform(*wide) * np.interp(u, [0, .12, .34, .58, .78, .91, 1.], [.0, .42, .95, 1., .72, .34, .0])
            half = np.maximum(half, .0012)
            k = smooth(u, .55, 1.)**1.6
            q = (q + out * (-.012 + (.012 + lift) * smooth(u, .0, .30) + .030 * k)[:, None]
                 + across * (side * rng.uniform(*away) * k)[:, None] + along * (rng.uniform(*past) * k)[:, None])
            q = gaussian_filter1d(q, 1.5, axis=0, mode='nearest')
            out, across = section(slant(q), out)
            x = np.linspace(-1, 1, cols)
            x = np.sign(x) * np.abs(x)**.85
            bulge = np.maximum(0, 1 - np.abs(x)**2.2)**(1 / 1.6)
            body = (q[:, None] + across[:, None] * (x[None] * half[:, None])[..., None]
                    + out[:, None] * ((bulge - .35)[None] * half[:, None] * thick)[..., None])
            own = lambda key: np.interp(r, np.arange(m), g[key].reshape(m, w)[:, w // 2])
            s = np.interp(col.mean(), np.arange(w), g['s'].reshape(m, w)[m // 2])
            slip = piece(body, out[:, None] * np.ones((1, cols, 1)), index + len(done), (s + x * half.max() * .9)[None],
                         (1 - np.abs(x))[None] * half[:, None] + .0035 + .012 * (1 - smooth(u, .05, .30))[:, None],
                         ((1 - np.abs(x)**2) * .62 + .38)[None], own('t')[:, None])
            done.append(dict(slip, deep=np.repeat(own('deep'), cols), tint=np.full(rows * cols, g['tint'][0])))
    return done


# —— 衬在里面的底 ——

def lining(head):
    """垂帘上面再扣一个头顶的底，发带后沿和发缝里不透光。颜色很深，只从缝里露出一点。"""
    inset, low, span, n, up, down = .34, -.80, 84, 127, 22, 36
    q, el = np.linspace(-span, span, n), np.linspace(86, 2, up)
    p = np.zeros((n, up + down, 3))
    for i, a in enumerate(q):
        p[i, :up] = head.dome(np.full(up, a), el, -inset)[0]
        # 下沿是一个个尖，跟着外面的发束分开。
        teeth = low - .5 * (1 - abs((abs(a) / 13.26 + .5) % 1 - .5) * 2)**.75 + .12 * (a / span)**2 + .10 * np.sin(a * .31)
        p[i, up:] = hang(np.full(down, a), np.linspace(1.2, teeth, down), -inset + .018 * np.sin(a * .42))[0]
    along = np.gradient(p, axis=1)
    normal = unit(np.cross(along, np.gradient(p, axis=0))).reshape(-1, 3)
    points = p.reshape(-1, 3)
    normal *= np.where((normal * outward(points)).sum(1, keepdims=True) < 0, -1, 1)
    curtain = dict(p=points, n=normal, f=lattice(points, normal, n, up + down), flow=unit(along).reshape(-1, 3),
                   t=np.tile(np.linspace(.2, .95, up + down), n), s=np.repeat(np.radians(q) * 1.6, up + down))
    q, el = np.linspace(-97, 97, 91), np.linspace(86, 12, 52)
    p, d = head.nape(*np.meshgrid(q, el, indexing='ij'), -.012)
    points, normal = p.reshape(-1, 3), d.reshape(-1, 3)
    cap = dict(p=points, n=normal, f=lattice(points, normal, 91, 52), flow=unit(np.gradient(p, axis=1)).reshape(-1, 3),
               t=np.full(len(points), .2), s=np.repeat(np.radians(q) * 1.6, 52))
    both = {k: np.concatenate([curtain[k], cap[k]]) for k in ('p', 'n', 'flow', 't', 's')}
    both['f'] = np.r_[curtain['f'], cap['f'] + len(curtain['p'])]
    # 耳后发辫底下那一块会露在肩后的大卷前面，去掉。
    q, el = elevation(both['p'])
    bare = (np.abs(q) > 54) & (el < 21) & (np.linalg.norm(both['p'] - CENTRE, axis=1) > 1.2)
    both['f'] = both['f'][~bare[both['f']].any(1)]
    z = np.zeros(len(both['p']))
    return dict(both, line=z + .2, crest=z + .35, deep=z + 1, tint=z + .5)
