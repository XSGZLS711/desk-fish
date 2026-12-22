"""手臂和每根手指在原件上的位置。关节对着雕好的横纹。

手的坐标是手掌自己的：原点在腕关节，+Y 指向指根，+X 是掌心，+Z 是拇指一侧。单位同人物模型。
"""
import numpy as np

# at 第一节骨头的起点，along 手指的指向，seg 三节的长度，palm 指腹朝哪，
# roll 每节的指腹再绕手指转几度，是原件上量出来的。拇指的第一节是掌骨，单独写指向 bone。
FINGERS = {
    'Index': dict(at=(.0102, .3275, .0672), along=(-.045, .994, .096), seg=(.140, .070, .085), roll=(-4, -8, -14)),
    'Middle': dict(at=(-.0265, .3509, -.0177), along=(-.030, .987, -.160), seg=(.132, .066, .102), roll=(-8, -12, -16)),
    'Ring': dict(at=(-.0428, .3099, -.0947), along=(-.057, .938, -.343), seg=(.118, .068, .091), roll=(-6, -6, -6)),
    'Little': dict(at=(-.0497, .2518, -.1440), along=(-.071, .796, -.602), seg=(.108, .060, .068), roll=(-4, 0, 6)),
    'Thumb': dict(at=(.0460, .1050, .0300), along=(.227, .658, .718), seg=(.1640, .0901, .1208), bone=(.0709, .2364, .1251),
                  palm=(.50, .45, -.74), roll=(0, -12, -26)),
}
# 手势为零时拇指的指向和指腹，和手势表里的角度是一套。
THUMB_REST = dict(along=(.20, .66, .72), palm=(.50, .45, -.74))
UPPER, FORE = .7507, .5132


def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def axes(along, palm, roll=0):
    """三个方向按列排：朝掌心、沿手指、朝拇指。"""
    along = unit(along)
    palm = unit(np.asarray(palm, float) - along * np.dot(palm, along))
    side = np.cross(palm, along)
    a = np.radians(roll)
    palm = palm * np.cos(a) + side * np.sin(a)
    return np.stack([palm, along, np.cross(palm, along)], 1)


def phalanges(finger):
    """三节骨头的 (起点, 朝向)，和指尖的位置。"""
    spec = FINGERS[finger]
    at, along, out = np.array(spec['at']), unit(spec['along']), []
    for i, (size, roll) in enumerate(zip(spec['seg'], spec['roll'])):
        way = unit(np.array(spec['bone']) - at) if i == 0 and 'bone' in spec else along
        out.append((at, axes(way, spec.get('palm', (1., 0, 0)), roll)))
        at = at + way * size
    return out, at


class Limb:
    """两臂平伸时左臂的位置，来自人物模型的绑定矩阵。沿臂的距离从肩算起。"""

    def __init__(self, bind):
        self.upper, self.fore, self.hand = bind['UpperArm.L'], bind['Forearm.L'], bind['Hand.L']
        self.shoulder, self.elbow, self.wrist = (m[:3, 3] for m in (self.upper, self.fore, self.hand))
        self.up, self.down = unit(self.elbow - self.shoulder), unit(self.wrist - self.elbow)

    def to_palm(self, points):
        return (np.asarray(points) - self.hand[:3, 3]) @ self.hand[:3, :3]

    def along(self, points):
        lower = UPPER + (points - self.elbow) @ self.down
        upper = (points - self.shoulder) @ self.up
        return np.where(lower > UPPER, lower, np.where(upper < UPPER, upper, UPPER))
