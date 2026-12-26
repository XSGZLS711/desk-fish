"""躺下以后每一绺往哪边铺、铺成什么样。想改躺着的发型就改这里。

她枕着枕头有三个姿势。头和身子这时在哪，枕头、床单、被子是什么形状，由 scenes.mjs 从画室里量来。
"""
import base64

import numpy as np

from lay import COLS, GRID, ROOM, STEP, WALL, X, Z, Cloth, Head, Spot, rad
from relief import banked, heights

# 平躺着睡，朝屋里侧着睡，仰着看平板。头一个是主要的。
POSES = ('sleep', 'turned', 'tablet')

# 绕着头心定落点：角度从正往外量起，朝床头为正；离头心多远。
around = lambda angle, far=.16: (1.90 - far * np.cos(rad(angle)), -.555 - far * np.sin(rad(angle)))

# 靠屋子的一边从枕头淌过床沿，像扇子一样从床头铺到肩旁。先写的压在下面。
NEAR = [
    Spot(12, ROOM, around(50), 40, -32, .50, .115, .05, 80),
    Spot(11, ROOM, around(8), 8, -10, .50, .115, .12, 80),
    Spot(10, ROOM, around(-26), -6, 14, .44, .105, .20, -60),
    Spot(7, ROOM, around(30), 28, -24, .50, .120, .02, 80),
    Spot(6, ROOM, around(-8), -4, 4, .50, .120, .12, -80),
    Spot(5, ROOM, around(62), 54, -58, .45, .100, .00, 60),
    Spot(2, ROOM, around(42), 34, -26, .46, .110, .10, 90),
    Spot(1, ROOM, around(14), 12, -14, .48, .115, .16, 90),
    Spot(0, ROOM, around(-14), -6, 12, .42, .105, .24, -70),
    Spot(-2, ROOM, around(24, .18), 22, -20, .38, .080, .10, 95, 2, 1.2),
    Spot(-4, ROOM, around(2, .18), 4, -4, .38, .080, .18, -95, 2, 1.2),
    Spot(-6, ROOM, around(-18, .18), -6, 10, .34, .070, .26, -70, 2, 1.2),
]
# 靠墙的一边顺着枕头外侧往下铺。
FAR = [
    Spot(13, WALL, (2.12, -.44), -4, -50, .50, .115, .05, -50),
    Spot(8, WALL, (2.14, -.425), -14, -48, .48, .115, .08, -55),
    Spot(3, WALL, (2.15, -.41), -24, -42, .47, .110, .11, -55),
    Spot(14, WALL, (2.15, -.39), -34, -36, .48, .110, .14, -55),
    Spot(9, WALL, (2.15, -.37), -40, -26, .42, .110, .17, -55),
]
# 刚睡着时最后五绺搭过左肩，散在被子上，从屋里看过去两边都有头发。
SHOULDER = [
    Spot(15, WALL, (2.14, -.35), -55, -24, .45, .105, .20, 55),
    Spot(4, WALL, (2.12, -.335), -67, -14, .45, .105, .22, 60),
    Spot(-1, WALL, (2.09, -.32), -84, -2, .43, .085, .10, 70, 2, 1.2),
    Spot(-3, WALL, (2.055, -.30), -98, 4, .42, .085, .16, -70, 2, 1.2),
    Spot(-5, WALL, (2.02, -.285), -104, 10, .38, .075, .24, 70, 2, 1.2),
]
# 捧着平板时胳膊在外面，肩上搭不住，靠墙的十绺都从枕头和被头之间的空当里往墙边淌，过了被角再往下弯。
# 侧着睡时也落在这一边，翻回来以后留着不动。睡醒要掀被子的时候也先退到这里，所以睡着时被子盖着的地方一缕都不能沾。
CLEAR = [
    Spot(13, WALL, (2.12, -.44), -5, -20, .50, .110, .05, -50, swing=24),
    Spot(8, WALL, (2.14, -.425), 0, -30, .48, .110, .08, -55, swing=24),
    Spot(3, WALL, (2.15, -.41), -2, -38, .47, .105, .11, -55, swing=22),
    Spot(14, WALL, (2.15, -.395), -2, -46, .48, .100, .14, -55, swing=20),
    Spot(9, WALL, (2.15, -.385), -2, -34, .43, .095, .17, 50, swing=20),
    Spot(15, WALL, (2.15, -.38), -2, -52, .45, .090, .20, -55, swing=16),
    Spot(4, WALL, (2.15, -.375), 0, -56, .43, .090, .05, -40, swing=16),
    Spot(-1, WALL, (2.15, -.37), 0, -30, .40, .075, .12, 60, 2, 1.2, 18),
    Spot(-3, WALL, (2.15, -.365), 0, -54, .38, .075, .18, 40, 2, 1.2, 14),
    Spot(-5, WALL, (2.15, -.36), 0, -44, .33, .070, .24, -50, 2, 1.2, 12),
]
# 耳下的两绺细，压在旁边几绺底下。
RIGHT, LEFT = '右耳', '左耳'
EARS = [Spot(RIGHT, ROOM, around(-20, .19), -6, 8, .33, .050, .18, 60, 1, 1.05),
        Spot(LEFT, WALL, (2.13, -.345), -62, -14, .33, .050, .18, 60, 1, 1.05)]
EARS_CLEAR = [EARS[0], Spot(LEFT, WALL, (2.15, -.36), -3, -22, .33, .050, .18, -50, 1, 1.05, 16)]
SPOTS = dict(sleep=EARS + NEAR + FAR + SHOULDER, turned=EARS_CLEAR + NEAR + CLEAR, tablet=EARS_CLEAR + NEAR + CLEAR)

# 搭过肩膀的几绺要垫在这些东西上面。编号是人物模型里原来的。
BODY = ('02', '05', '06', '08', '19', '21', '23', '24', '25', '31', '33', '34', '颈部', '前襟')
ARM = ('19', '31')


def triangles(text):
    """scenes.mjs 存的三角形，每个三个角。"""
    return np.frombuffer(base64.b64decode(text), '<f4').reshape(-1, 3, 3).astype(float)


class Scene:
    """画室里量来的一个时刻：她的头和身子，这时的枕头、床单和被子。"""

    def __init__(self, read):
        soup = lambda group: {name: triangles(text) for name, text in read.get(group, {}).items()}
        self.things, self.body, self.cover = soup('things'), soup('body'), read.get('cover')
        self.head = Head(np.array(read['head']).reshape(4, 4).T) if 'head' in read else None

    def top(self, *names):
        """这几样东西最高的一面。"""
        return heights(np.concatenate([t for name, t in {**self.things, **self.body}.items() if name.startswith(names)]), *GRID)

    def bare(self):
        """枕头和床单。"""
        return self.top('bed_FittedSheet', 'bed_Pillow', 'bed_Case')

    def quilt(self):
        return self.top('bed_Fold_')

    def cloth(self, tablet=False):
        """头发要铺在什么上面：枕头、床单、被子、靠墙的条纹靠枕，左肩那边还有身子。"""
        beside = self.top('bed_StripedCase', *(k for k in BODY if not (tablet and k in ARM)))
        high = np.maximum(self.bare(), self.quilt())
        return Cloth(np.maximum(high, np.where(X + np.arange(COLS)[None] * STEP > 1.86, beside, -1.)), self.bare())

    def solid(self):
        """枕头周围的身子和东西，散成点。算头发哪里被挡住时用。"""
        t = np.concatenate([*self.things.values(), *self.body.values()])
        t = t[(t.min(1)[:, [0, 2]] > [1.2, -1]).all(1) & (t.max(1)[:, 1:] < [1, .15]).all(1)]
        p = np.concatenate([t.mean(1), t.reshape(-1, 3), (t + np.roll(t, -1, 1)).reshape(-1, 3) / 2])
        return p[(p > [1.25, .1, -.98]).all(1) & (p[:, 1:] < [.98, .12]).all(1)]


def surface(scenes, empty):
    """画室里托住头发的床面，每格四个高度：平躺着压下去的，侧着头压下去的，没人压的，没人压又连折着的被子一起算的。

    后两样把陡的边垫成坡。返回存成十六位整数的高度，满格一米，和格子从哪起。
    """
    plain = empty.bare()
    four = [scenes['sleep'].bare(), scenes['turned'].bare(), banked(plain, STEP), banked(np.maximum(plain, empty.quilt()), STEP)]
    rows, columns = slice(15, 435), slice(75, 375)
    high = np.stack([h[rows, columns] for h in four], -1)
    return (np.round(np.clip(high, 0, 1) * 65535).astype('<u2').reshape(-1, 4),
            dict(x=X + columns.start * STEP, z=Z + rows.start * STEP, step=STEP, columns=high.shape[1]))
