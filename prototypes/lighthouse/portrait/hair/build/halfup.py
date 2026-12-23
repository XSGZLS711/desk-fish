"""背后的半扎长什么样。想改发型，改这里的数。

从上往下：拢到脑后的头顶，耳后两条发辫，扎点垂下的一把，三层发束，左右各三束厚的盖住接缝，发束上再骑几绺细的。

每件有个编号：负数是盖接缝的几束，0 到 4 是最外一层发束，5 到 15 是里面两层，16 到 32 是头顶和发辫，再往后是垂下的一把和细绺。
"""
from dataclasses import replace

import numpy as np
from scipy.ndimage import gaussian_filter1d

from head import smooth
from locks import Style, combed, lining, rope, sheets, slips, tails

# 编号比 OUTER 小的盖在最外面，肩后的大卷钻到它们底下。FIRM 里的只跟着头，不摆动。
OUTER, FIRM = 5, range(16, 33)

LAYERED = Style(width=((0, .25, .45, .62, .78, .89, .96, 1.), (1.05, 1.05, 1.05, 1.0, .80, .47, .19, .0)),
                grooves=((-.42, .42 * .518, .13), (.10, .38 * .518, .12), (.52, .34 * .518, .11)))
SEAM = replace(LAYERED, width=((0, .2, .45, .66, .82, .92, .97, 1.), (.92, 1., 1.05, 1.02, .80, .46, .20, .0)),
               twist=.22, rise=(.10, .40), crown=.10, thin=.15, square=(2.6, 1.9), back=.9, level=.05,
               grooves=((-.30, .34, .15), (.36, .28, .13)))

# 左右摆的幅度（度）、一个来回多长、发尾卷过多少度。
SWING, SPAN, TIP = 27.78, 2.066, 100.16


def tie(head):
    """脑后的扎点。"""
    return head.nape(0, 9, .10)[0]


def phase(angle, later=0.):
    """左右镜像着摆，越靠两侧起得越晚。"""
    return 2.2 + np.abs(angle) / 95 * 1.25 + later + np.where(angle < -3, np.pi, 0.)


def side(angle, middle):
    """两侧的发尾都往外卷，中间几束自己定。"""
    return np.where(np.abs(angle) > 40, np.sign(angle), middle)


def back(head):
    """返回所有零件和衬在里面的底。"""
    rng = np.random.default_rng(6)
    vary = lambda n, much: much * rng.uniform(-1, 1, n)
    # 前后的起伏左右一致，从侧面看是一道连着的波浪。
    turn = lambda angle: np.where(angle < -3, -np.pi, 0.)

    # —— 三层发束，外层长短不一，里层从缝里露出来，越往里越暗 ——
    q = np.array([-54, -27.5, -1, 26, 53.])
    outer = sheets(head, q, half=np.array([14.0, 14.4, 14.0, 14.4, 14.0]), length=np.array([3.26, 2.95, 3.42, 3.00, 3.24]),
                   phase=phase(q) + vary(5, .10), swing=SWING, span=SPAN, side=side(q, np.array([0, -1, 1, 1, 0])), tip=TIP,
                   thick=.25, flare=.26, index=0, style=LAYERED, out=np.array([.05, .07, .04, .07, .05]), turn=turn(q))
    q = np.linspace(-46, 46, 5)
    middle = sheets(head, q, half=12.6, length=3.70 - .30 * (np.abs(q) / 90)**2 + vary(5, .10),
                    phase=phase(q, .42) + vary(5, .14), swing=SWING, span=SPAN,
                    side=side(q, np.where(np.arange(5) % 2, 1, -1)), tip=TIP, thick=.235, flare=.26 * .8, index=5, style=LAYERED,
                    inset=.14, turn=turn(q), skip=20, deep=lambda y: .36 * (1 - smooth(-y, .9, 1.5)))
    q = np.linspace(-54, 54, 6)
    inner = sheets(head, q, half=12.0, length=3.84 - .30 * (np.abs(q) / 90)**2 + vary(6, .10),
                   phase=phase(q, .9) + vary(6, .14), swing=SWING - 1, span=SPAN,
                   side=side(q, np.where(np.arange(6) % 2, -1, 1)), tip=TIP - 8, thick=.2125, flare=.117, index=10,
                   style=LAYERED, inset=.27, turn=turn(q), skip=24, deep=lambda y: 1 - .8 * smooth(-y, 1.1, 1.7))

    # —— 接缝处每边三束厚的：根在发辫底下，往下从发面那一层慢慢收到肩后大卷那一层 ——
    two = np.array([-1., 1.])
    seam = (sheets(head, 70 * two, half=10.8, length=np.array([3.02, 3.12]), phase=phase(70 * two, .15), swing=24., span=1.95,
                   side=two, tip=118., thick=.24, flare=.30, index=-2, style=SEAM, out=.07, sink=.02)
            + sheets(head, 85 * two, half=10., length=np.array([2.62, 2.72]), phase=phase(85 * two, .55), swing=23., span=1.9,
                     side=two, tip=122., thick=.24, flare=.32, index=-4, style=SEAM, out=-.13, sink=-.15, over=(1.85, 2.5))
            # 最靠前的一束贴着原来的大卷走，耳下那绺细的搭在它外面。
            + sheets(head, 98.5 * two, half=9.4, length=np.array([2.86, 2.78]), phase=phase(98.5 * two, 1.15), swing=17.,
                     span=1.95, side=two, tip=74., thick=.22, flare=.16, index=-6, style=replace(SEAM, hook=.55), out=-.38,
                     sink=-.17, over=(1.45, 2.2)))

    # —— 头顶、发辫 ——
    knot = tie(head)
    top = combed(head, knot, index=16)
    braids = []
    for k, sign in enumerate((1, -1)):
        line = head.nape(sign * np.linspace(92, 4, 10), np.array([20, 22.5, 24.3, 25.2, 25.2, 24.6, 23, 20.5, 17, 12.]),
                         np.array([.03, .12, .150, .158, .160, .160, .155, .150, .145, .12]))[0]
        braids += rope(line, half=.070, thick=.042, strand=.060, pitch=.46, index=27 + 3 * k, taper=(.92, 1., 1., .92),
                       phase=np.pi * k)

    # —— 扎点垂下的一把：每个高度先量发面有多靠外，再浮起一点 ——
    skin = np.concatenate([g['p'] for g in outer if g['front'].all()])
    line = knot[:2] + np.array([[0, -.12], [.01, -.50], [-.02, -1.0], [.03, -1.50], [-.01, -1.95], [.03, -2.25]])
    rest = [np.quantile(skin[(np.abs(skin[:, 0] - x) < .16) & (np.abs(skin[:, 1] - y) < .10), 2], .04) for x, y in line]
    rest = (gaussian_filter1d(np.r_[knot[2] + .02, rest], .8, mode='nearest')[1:]
            - np.array([.04, .06, .07, .05, .0, -.06]))
    loose = tails([knot, *np.c_[line, rest]], radius=[.10, .20, .255, .27, .25, .20, .12], index=33,
                  places=[(-.62, .05), (-.16, .42), (.34, .30), (.70, .0), (.05, -.2)], rng=rng, wave=.0605, span=1.75,
                  phase=1.1, up=(0, 0, -1.), curl=.0878)

    big = outer + middle + inner + seam + top + braids + loose
    dice = np.random.default_rng(20)
    for g in big:
        g['tint'] = np.full(len(g['p']), dice.uniform())

    # —— 细绺骑在棱上，不落进沟里，颜色跟着骑的那一束。两侧最靠前的两束，朝脸的那一边不加 ——
    front = [g for g in outer + middle if 'grid' in g]
    left, right, centre = (-.71, .03, .34), (.73, .03, .44), (.31, .02, .40)
    fine = []
    for parents, where in ((front[1:4], (left, right)), (front[:1], (right,)), (front[4:5], (left,)), (front[5:], (centre,))):
        fine += slips(parents, rng, 38 + len(fine), where, away=(.03635, .08724), past=(.01454, .0727), wide=(.050, .074),
                      lift=.012, thick=.85)
    return big + fine, lining(head)
