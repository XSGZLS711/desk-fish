"""手上的颜色，线性值。底色照原来的手，掌纹、指节横纹、指甲都描在雕刻的凹处。"""
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

from limb import FINGERS, smooth
from rig import average, coordinates

# 从浅到深：手臂，手上鼓起来的地方，手的底色，指尖和掌心凹处，横纹的影子，横纹本身。
TONES = np.array([[1., .730, .617], [1., .625, .510], [.995, .560, .448], [.965, .445, .350], [.850, .325, .245], [.580, .190, .145]])
NAIL, TIP, SHINE = np.array([1., .640, .570]), np.array([1., .810, .760]), np.array([1., .930, .910])
# 掌面上三道纹的走向 (朝拇指, 朝指尖)，从原件的凹处描下来的。
PALM = {
    '横纹': [(.100, .2935), (.0634, .2943), (.027, .2844), (-.004, .2725), (-.0406, .2621), (-.077, .2532), (-.108, .2454), (-.139, .2361), (-.176, .2262)],
    '大鱼际': [(.090, .2790), (.0374, .2647), (.0062, .2413), (-.0146, .2179), (-.030, .1919), (-.0416, .1659), (-.0458, .1399), (-.0468, .1087), (-.0484, .0790)],
    '腕纹': [(.1076, .0463), (.0686, .0447), (.0218, .0463), (-.025, .0525), (-.051, .0541), (-.0874, .0463), (-.1238, .0395)],
}
# 每根手指掌侧的横纹：离起点多远，绕手指从几度到几度，朝拇指一侧偏多少，多深。
FOLDS = {
    'Index': [(.0565, -88, 44, -.004, 1.), (.1405, -72, 62, .003, .8), (.2085, -74, 60, .008, .6)],
    'Middle': [(.0365, -60, 60, -.006, 1.), (.1310, -64, 58, .002, .8), (.1975, -62, 62, .006, .6)],
    'Ring': [(.0385, -62, 34, .006, 1.), (.1180, -66, 60, .002, .8), (.1865, -60, 66, .001, .6)],
    'Little': [(.0510, -80, 34, .008, .9), (.1085, -60, 56, .002, .8), (.1680, -60, 74, .001, .6)],
    'Thumb': [(.1650, -44, 70, -.004, .9), (.2560, -84, 50, .008, .5)],
}
# 指甲：甲根和指尖那头离起点多远，中线在几度，两边各多宽（度）。
NAILS = {'Index': (.2275, .2890, 169, 53), 'Middle': (.2270, .2930, 178, 56), 'Ring': (.2185, .2710, 176, 54),
         'Little': (.1930, .2310, 180, 54), 'Thumb': (.2990, .3680, 161, 62)}


def hollows(points, faces, normals, rounds):
    """每个点比周围低多少，凹进去为正。"""
    even, soft = average(faces, len(points)), points.copy()
    for _ in range(rounds):
        soft = even @ soft
    return ((soft - points) * normals).sum(1)


def bell(x):
    return np.exp(-x * x)


def curve(points):
    """过这些点的平滑曲线，返回密排的点和各自走到了几成。"""
    points = np.array(points)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    t = np.linspace(0, 1, 600)
    return CubicSpline(run / run[-1], points)(t), t


def stroke(gap, along, wide, fine):
    """一笔：gap 是离线多远，along 从 0 到 1，两头收尖。返回 (宽的影子, 细的线)。"""
    ends = np.clip(np.minimum(along, 1 - along) / .30, 0, 1) ** .7
    inside = (along >= 0) & (along <= 1)
    return bell(gap / wide) * ends * inside, bell(gap / (fine * (.45 + .55 * ends))) * ends * inside


def lines(hand, normal):
    """掌纹和指节横纹。只比旁边深一点点，雕刻本身的凹凸已经有影子，画重了就像刻上去的。"""
    soft, crisp = np.zeros(len(hand)), np.zeros(len(hand))
    front = smooth((normal[:, 0] + .05) / .35)
    for name, points in PALM.items():
        path, t = curve(points)
        gap, at = cKDTree(path).query(hand[:, [2, 1]])
        wide, fine = (.16, .11) if name == '腕纹' else (.26, .18)
        a, b = stroke(gap, t[at], .0125, .0030)
        soft, crisp = np.maximum(soft, a * front * wide), np.maximum(crisp, b * front * fine)
    for finger, folds in FOLDS.items():
        x, up, side = coordinates(hand, finger)
        angle = np.degrees(np.arctan2(side, up))
        near = np.hypot(up, side) < .066
        for at, low, high, lean, depth in folds:
            middle = (low + high) / 2
            bend = (angle - middle) / (high - low) * 2
            a, b = stroke(x - at - lean * angle / 60 + .003 * bend ** 2, (angle - low) / (high - low), .0095, .0025)
            soft, crisp = np.maximum(soft, .45 * a * near * depth), np.maximum(crisp, .42 * b * near * depth)
    return soft, crisp


def nail(hand, finger):
    """返回 (甲面, 甲沟, 甲尖, 高光)。"""
    root, tip, middle, wide = NAILS[finger]
    x, up, side = coordinates(hand, finger)
    near = np.hypot(up, side) < .075
    angle = (np.degrees(np.arctan2(side, up)) - middle + 180) % 360 - 180
    a, b = (x - (root + tip) / 2) / (tip - root) * 2, angle / wide
    # 甲根一头圆，指尖一头平些。
    power = np.where(a < 0, 2.2, 3.2)
    d = (np.abs(a) ** power + np.abs(b) ** power) ** (1 / power)
    plate = (1 - smooth((d - .93) / .10)) * near
    rim = np.where(d > 1, bell((d - 1) / .12), bell((d - 1) / .06)) * near * smooth((.95 - a) / .6)
    edge = plate * smooth((a - .52 - .16 * b * b) / .16)
    shine = bell((a + .10) / .44) * bell((b - .36) / .15) * plate
    return plate, rim, edge, shine


def around(hand, finger):
    """沿手指走了多远、朝掌心多少、朝拇指多少，和离手指多近（1 在手指上，离开后渐渐到 0）。"""
    x, up, side = coordinates(hand, finger)
    return x, up, side, 1 - smooth((np.hypot(up, side) - .046) / .040)


def paint(hand, normal, base, dent, groove, hidden):
    """base 旧手底色的绿色分量。dent 大片的凹凸，-1 到 1，凹为正。groove 细沟，hidden 被旁边挡住多少，都是 0 到 1。"""
    y, normal = hand[:, 1], normal / np.linalg.norm(normal, axis=1, keepdims=True)
    # 色阶：0 手臂，1 鼓起，2 底色，3 凹处，4 横纹的影子，5 横纹。旧手的底色落在 0 到 2.3 之间。
    tone = np.interp(base, TONES[3::-1, 1], [3, 2, 1, 0])
    on = smooth((y + .05) / .10)
    # 手背上的凹凸画得明显些，骨节才看得出来。掌心摊开时正对着人，要淡得多。
    front = smooth((normal[:, 0] + .05) / .35)
    shade, bump = .55 - .36 * front, .62 - .26 * front
    tone += on * np.where(dent > 0, shade * dent, bump * dent) + shade * on * hidden
    soft, crisp = lines(hand, normal)
    for finger in FINGERS:
        x, up, side, near = around(hand, finger)
        joints = np.cumsum(FINGERS[finger]['seg'])
        # 手指处处是鼓的，上面那一步把它们冲淡了，这里补回旧手的深浅，指尖再红一点。
        root = joints[0] - .05 if finger == 'Thumb' else .01
        tone += near * (.30 * smooth((x - root) / .05) + .30 * smooth((x - (joints[2] - .085)) / .070))
        # 手背：指根的骨节和中间的骨节泛红，正中鼓起来的一点稍亮，中间的骨节上有两道浅弯。
        back = smooth(-up / .03) * near
        if finger != 'Thumb':
            tone += back * (.55 * bell((x - .008) / .030) * bell(side / .034) - .40 * bell((x - .004) / .013) * bell(side / .015))
        knuckle = joints[0] - .004
        tone += back * (.55 * bell((x - knuckle) / .024) - .30 * bell((x - knuckle) / .008) * bell(side / .014))
        for shift in (-.0075, .0065):
            wrinkle = back * bell((x - knuckle - shift - np.sign(shift) * -6. * side ** 2) / .0022) * (1 - smooth((np.abs(side) - .010) / .014))
            crisp, soft = np.maximum(crisp, .30 * wrinkle), np.maximum(soft, .25 * wrinkle)
    groove = groove * on
    tone = np.clip(tone, 0, 3.3)
    tone += np.maximum(soft, shade * groove) * .68
    tone += (4.75 - tone) * np.clip(.54 * crisp, 0, 1)
    out = np.stack([np.interp(tone, np.arange(6), TONES[:, k]) for k in range(3)], 1)
    for finger in FINGERS:
        plate, rim, edge, shine = nail(hand, finger)
        root = smooth((coordinates(hand, finger)[0] - NAILS[finger][0]) / .022)
        for color, amount in ((TONES[2] * .35 + NAIL * .65, .92 * plate), (NAIL, .8 * plate * root), (TIP, .75 * edge), (SHINE, .85 * shine), (TONES[4], .62 * rim)):
            out += (color - out) * amount[:, None]
    return np.clip(out, 0, 1)
