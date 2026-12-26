"""躺下以后长发往哪铺。

站着时一大绺有十几厘米宽，整片放平像几片鱼鳍。这里顺着纹路把每绺拆成两三缕，各走各的路：从头底下出来，
并着往外淌，到后半段才分开，带波浪，梢头收尖往上卷。

路是一步步走出来的：给出从哪出来、朝哪走、中途怎么弯，长短不会变，弯得也匀。高低照枕头、床单、被子的真实形状，
先铺的压在下面，后铺的骑在上面。长度用米，坐标是屋里的：x 朝墙，y 朝上，z 朝床尾。
"""
from dataclasses import dataclass, field

import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates, maximum_filter, maximum_filter1d

from head import smooth, unit
from relief import heights

SIZE = .2                       # 建模的一格合多少米
UP = np.array([0, 1., 0])
ROOM, WALL = -1, 1              # 靠屋子的一边，靠墙的一边
# 量床面高低的格子：第一格在哪，每格多大，几列几行。
GRID = X, Z, STEP, COLS, ROWS = 1.10, -1.10, .004, 400, 520
# 每缕分多少行，其中几行还在头上；一圈正面几点，背面几点。
LINES, ROOTED, FRONT, REAR = 42, 4, 9, 5
RING = FRONT + REAR
ACROSS = np.linspace(-1, 1, FRONT)
BEHIND = np.linspace(1, -1, REAR + 2)[1:-1]
# 从头到梢多宽。
TAPER = (0, .12, .35, .60, .74, .85, .93, .975, 1.), (.92, 1., 1., .97, .84, .62, .36, .16, 0.)
# 站着时紫到蓝是按高矮变的，躺下以后按离头多远变：走到这几处，各相当于站着时的多高。
FADE = (0, .30, .62, 1.), (.78, .30, -.60, -1.70)

rad = np.radians
blur = lambda v, sigma, axis=0: gaussian_filter1d(v, sigma, axis=axis, mode='nearest')


# 床沿。铺的时候当床面一直平着伸出去，铺完把伸出 EDGE 的部分折下来：先贴床垫的圆角，再搭过木沿，垂在抽屉前面。
EDGE = 1.52


def _rim():
    corner = np.array([(1.52, .318), (1.50, .3165), (1.485, .312), (1.470, .302), (1.456, .287), (1.443, .268), (1.431, .250),
                       (1.421, .236), (1.412, .219), (1.408, .195), (1.407, .16), (1.407, -.05)])
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(corner, axis=0), axis=1))]
    u = np.linspace(0, along[-1], 600)
    line = blur(np.stack([np.interp(u, along, corner[:, i]) for i in (0, 1)], -1), 10)
    t = unit(np.gradient(line, axis=0))
    return u, line, np.stack([t[:, 1], -t[:, 0]], -1)


RIM = _rim()


class Cloth:
    """布面有多高，头发一层层往上加。base 是布面，top 是加上头发以后。"""

    def __init__(self, height, bare=None):
        # 只有枕头和床单的那一份，动起来时着色器照它托住头发。
        self.bare = height if bare is None else bare
        base = height.copy()
        j = int(round((EDGE - X) / STEP))
        made = base[:, j] > 0
        base[made, :j] = base[made, j][:, None]
        bare = base < 0
        far, (row, col) = distance_transform_edt(bare, return_indices=True)
        self.base = np.where(bare, base[row, col] - .9 * np.maximum(0, far * STEP - .004), base)
        self.top = self.base.copy()
        # 离陡的边沿远一点，免得一行跨过去时切到角。
        self.clear = np.maximum(self.base, gaussian_filter(maximum_filter(self.base, 5), 1.))
        self._thick = None

    @staticmethod
    def look(field, x, z, order=1):
        x, z = np.asarray(x), np.asarray(z)
        return map_coordinates(field, [(z.ravel() - Z) / STEP, (x.ravel() - X) / STEP], order=order, mode='nearest').reshape(x.shape)

    def thick(self):
        """底下已经压着多厚的头发，匀过。细的梢也要算足，不然会从上面冒出来。"""
        if self._thick is None:
            h = self.top - self.base
            self._thick = np.maximum(gaussian_filter(h, 2.5), gaussian_filter(maximum_filter(h, 3), 1.3))
        return self._thick

    def add(self, grid):
        a, b, c, d = grid[:-1, :-1], grid[1:, :-1], grid[1:, 1:], grid[:-1, 1:]
        faces = np.concatenate([np.stack([a, b, c], -2).reshape(-1, 3, 3), np.stack([a, c, d], -2).reshape(-1, 3, 3)])
        self.top = np.maximum(self.top, heights(faces, *GRID))
        self._thick = None

    def fold(self, p):
        """伸出床沿的点折下来，离布面多高还是多高。"""
        q, out = p.copy(), p[..., 0] < EDGE
        if out.any():
            u, line, normal = RIM
            z = p[out][:, 2]
            y = self.look(self.base, np.full(len(z), EDGE), z)
            high, gone = p[out][:, 1] - y, EDGE - p[out][:, 0]
            at = lambda v: np.interp(gone, u, v)
            # 床头那边的床垫高一两厘米，折下去以后慢慢并到一样高。
            q[out] = np.stack([at(line[:, 0]) + at(normal[:, 0]) * high,
                               at(line[:, 1]) + (y - .318) * (1 - smooth(gone, .075, .14)) + at(normal[:, 1]) * high, z], -1)
        return q


class Head:
    """枕着的头：建模的坐标到屋里。"""

    def __init__(self, matrix):
        self.matrix = matrix
        self.centre = matrix[:3, :3] @ [0, 1.25, .2] + matrix[:3, 3]

    def carry(self, p):
        return p @ self.matrix[:3, :3].T + self.matrix[:3, 3]


class Lock:
    """站着时的一大绺，正反两面各是行×列的格子。paint 是画法要用的数，也按格子排。"""

    def __init__(self, front, back, paint=None):
        self.front, self.back, self.paint = front, back, paint or {}
        self.rows, self.cols = front.shape[:2]
        e = np.linspace(-1, 1, self.cols)
        self.e = np.sign(e) * np.abs(e)**.8
        self.mid = (front + back).mean(1) / 2
        self.arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.mid, axis=0), axis=1))]
        t = unit(blur(np.gradient(self.mid, axis=0), 2))
        out = np.cross(t, unit(front[:, -1] - front[:, 0] + 1e-9))
        # 顺着往下看，格子从左往右排还是从右往左排。
        self.hand = np.sign(((front - back).mean(1) * out).sum(1).mean())

    def cut(self, grid, e, r):
        """格子上横向 e、第 r 行（可以是小数）的值。"""
        j = np.clip(np.searchsorted(self.e, e, side='right') - 1, 0, self.cols - 2)
        f = ((e - self.e[j]) / (self.e[j + 1] - self.e[j]))[None, :, None]
        across = grid[:, j] * (1 - f) + grid[:, j + 1] * f
        i = np.clip(np.floor(r).astype(int), 0, self.rows - 2)
        g = (r - i)[:, None, None]
        return across[i] * (1 - g) + across[i + 1] * g

    def ring(self, left, right, r, pair=None):
        """从 left 到 right 这一条，每行绕一圈的点：正面一段弧，再从背面绕回来。"""
        front, back = pair or (self.front, self.back)
        return np.concatenate([self.cut(front, np.linspace(left, right, FRONT), r),
                               self.cut(back, np.linspace(right, left, REAR + 2)[1:-1], r)], 1)


@dataclass
class Spot:
    """一绺怎么摆。角度从正往外量起，朝床头为正，用度。"""
    lock: object                # 第几绺
    side: int                   # 往屋子那边还是往墙那边
    start: tuple                # 在哪落到布面上（x, z）
    turn: float                 # 起头朝哪
    bow: float                  # 一路慢慢多转多少
    long: float                 # 落到布面以后还有多长
    wide: float                 # 整绺多宽
    phase: float                # 波浪从第几拍起
    curl: float                 # 梢头往哪边卷，卷多少
    parts: int = 3              # 拆成几缕
    leave: float = 1.25         # 从头上哪个高度离开（建模的坐标）
    swing: float = 36           # 波浪左右摆多少
    wave: float = .30           # 一个波多长


@dataclass
class Strand:
    """拆出来的一缕。"""
    lock: object
    side: int
    grid: Lock
    left: float
    right: float
    longer: float               # 比整绺长几倍
    more: float                 # 卷得比整绺多几倍
    since: float                # 从多远处开始卷
    dice: float                 # 每绺自己的编号，深浅按它掷
    leave: int = 0              # 哪一行离开头
    arcs: np.ndarray = None     # 每行在站着的那条中线上的位置
    lines: np.ndarray = None    # 每行落在格子的第几行
    rest: np.ndarray = None     # 站着时每行一圈点
    laid: list = field(default_factory=list)

    @property
    def middle(self):
        return (self.left + self.right) / 2


class Route:
    """一缕在平面上走的路：先从头上弯到落点，再照着朝向一步步走。"""

    def __init__(self, head, spot, strand):
        lock, side = strand.grid, spot.side
        i = strand.leave
        root = lock.ring(strand.middle, strand.middle, np.array([float(i)]))[0]
        self.root = head.carry(((root[0] + root[-1]) / 2)[None])[0][[0, 2]]
        toward = np.array([side * np.cos(rad(spot.turn)), 0, -np.sin(rad(spot.turn))])
        across = np.cross(UP, toward)[[0, 2]] * lock.hand
        landing = np.array(spot.start) + across * strand.middle * spot.wide / 2
        long = spot.long * strand.longer
        s = np.linspace(0, long, 260)
        left = np.sign(across @ [-side * np.sin(rad(spot.turn)), -np.cos(rad(spot.turn))])
        heading = (rad(spot.turn) + rad(spot.bow) * np.clip(s / spot.long, 0, 1.2)**1.2
                   + rad(spot.swing) * smooth(s, .02, .16) * np.sin(2 * np.pi * (s / spot.wave + spot.phase))
                   # 后半段各缕慢慢分开，梢头再各自多卷一点。
                   + left * strand.middle * rad(14) * smooth(s, .55 * long, long)
                   + rad(spot.curl * strand.more) * smooth(s, strand.since * long, long * 1.02)**1.4)
        d = np.stack([side * np.cos(heading), -np.sin(heading)], -1)
        walked = landing + np.r_[np.zeros((1, 2)), np.cumsum((d[1:] + d[:-1]) / 2 * np.diff(s)[:, None], 0)]
        lead = _bend(self.root, landing, unit(landing - self.root), toward[[0, 2]])
        self.way = np.r_[lead, walked[1:]]
        self.at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.way, axis=0), axis=1))]
        self.long = self.at[-1]
        self.lead = np.linalg.norm(np.diff(lead, axis=0), axis=1).sum()

    def crowd(self, cloth):
        """一路上该排多密的行：直的地方疏，弯的地方密，每行转过的角度差不多，梢头再多几行。"""
        y = blur(cloth.look(cloth.clear, self.way[:, 0], self.way[:, 1]), 2)
        t = unit(np.gradient(blur(np.c_[self.way[:, 0], y, self.way[:, 1]], 2), axis=0))
        turned = np.r_[0, np.cumsum(np.linalg.norm(np.diff(t, axis=0), axis=1))]
        return self.at / .022 + turned / rad(11) + 3 * smooth(self.at / self.long, .86, 1.)

    def point(self, s):
        s = np.clip(s, 0, self.long)
        pick = lambda v: np.stack([np.interp(s, self.at, v[:, i]) for i in (0, 1)], -1)
        return pick(self.way), unit(pick(unit(blur(np.gradient(self.way, axis=0), 3))))


def _bend(a, b, da, db, n=40):
    """两点之间的一段弯，两头朝向给定。"""
    t = np.linspace(0, 1, n)[:, None]
    far = np.linalg.norm(b - a)
    return ((2 * t**3 - 3 * t**2 + 1) * a + (t**3 - 2 * t**2 + t) * far * da
            + (3 * t**2 - 2 * t**3) * b + (t**3 - t**2) * far * db)


def _taut(b, sigma, n=3):
    """一根绷着的线搭在 b 上面。"""
    v = b.copy()
    for _ in range(n):
        v = np.maximum(b, blur(np.maximum(b, v), sigma))
    return blur(v, sigma * .35)


@dataclass
class Laid:
    """一缕在某个姿势里铺成什么样，都是行×圈。"""
    route: Route
    free: np.ndarray            # 假如整条都在布面上
    flat: np.ndarray            # 连着头的那几行跟着头走，还没折过床沿
    at: np.ndarray              # 折过床沿，最后的样子
    share: np.ndarray           # 每行有几成在布面上，零是还跟着头
    along: np.ndarray           # 落到布面以后走了几成
    half: np.ndarray            # 每行的半宽
    near: np.ndarray = None     # 贴着别的发束，暗多少
    far: np.ndarray = None


HIGH = .46                      # 多高：是宽的几倍
OVERLAP = 1.28                  # 比分到的宽一点，和旁边的压住
DOME = .45                      # 整绺中间拱起来多少
SINK = .55                      # 往底下的头发里陷进去自己高度的几成，和站着时一样连成一片
PILE = .05                      # 底下叠得再厚，也只抬高这么多
RIDE = .02                      # 底下的要从中间冒出来时，最多整条再抬高这么多
SPAN = .05                      # 从头底下出来的那一截，最多再抬高这么多
CLIMB = .3                      # 梢头往上爬最多这么陡


def settle(head, cloth, spot, strand, route):
    """照走好的路把一缕放到布面上。"""
    walked = (strand.arcs - strand.grid.arc[strand.leave]) / (strand.grid.arc[-1] - strand.grid.arc[strand.leave]) * route.long
    p, t = route.point(walked)
    across = np.cross(np.broadcast_to(UP, (len(t), 3)), np.c_[t[:, 0], 0 * t[:, 0], t[:, 1]])[:, [0, 2]] * strand.grid.hand
    along = np.clip((walked - route.lead) / (route.long - route.lead), 0, 1)
    full = spot.wide * (strand.right - strand.left) / 4 * OVERLAP
    half = np.maximum(.0008, full * np.interp(along, *TAPER))
    # 宽的那缕后半段收得早一点，免得孤零零一大片。
    half = half * (1 - .38 * smooth(along, .30, .85) * np.clip((full - .022) / .012, 0, 1))
    high = HIGH * 2 * np.minimum(half, .024) * np.interp(along, [0, .8, 1], [1., .95, .8])
    look = lambda field, q: cloth.look(field, q[..., 0], q[..., 1])
    # 布面顺着路绷成一条匀的线，不跟着沟沟坎坎走。
    fine = np.linspace(0, route.long, 300)
    under = look(cloth.clear, route.point(fine)[0])
    bridge = look(cloth.clear, p) + np.interp(np.clip(walked, 0, route.long), fine, _taut(under, 7.) - under)
    # 底下几绺有多厚，横着也匀过。
    thick = np.stack([look(cloth.thick(), p + across * (half * e * .95)[:, None]) for e in ACROSS], -1) - SINK * high[:, None]
    thick = PILE * np.tanh(np.maximum(0, thick) / PILE)
    thick = blur(blur(thick, 1.6 * LINES / 34), 1.6, axis=1)
    thick = np.concatenate([thick, np.stack([np.interp(BEHIND * .92, ACROSS, row) for row in thick])], 1)
    u = np.concatenate([ACROSS, BEHIND * .92])
    round_ = np.concatenate([np.maximum(0, 1 - np.abs(ACROSS)**2.5)**.52, np.full(REAR, -.05)])
    dome = DOME * HIGH * spot.wide * .36 * (1 - strand.middle**2) * (1 - smooth(along, .55, 1.))
    q = p[:, None] + across[:, None] * (half[:, None] * u)[..., None]
    y = np.maximum(look(cloth.clear, q), bridge[:, None]) + .0012
    y += np.maximum(0, thick + dome[:, None] * (1 - .5 * u**2) * (round_ >= 0)) + round_ * high[:, None]
    # 除了两边，都要压在底下的头发上面。
    inner = q[:, 1:FRONT - 1]
    pile = look(cloth.top, inner)
    short = np.where(pile - look(cloth.base, inner) > .0015, pile + .0010 - y[:, 1:FRONT - 1], 0).max(1)
    short = np.clip(short, 0, RIDE) * (walked > 0)
    y += np.maximum(short, blur(maximum_filter1d(short, 3, mode='nearest'), 1.1))[:, None]
    # 梢头不许翘起来：往上爬得太陡就压低，陷进底下的头发里，但不低过布面。
    ground = (look(cloth.clear, q) + .0012 - y).max(1)
    for i in range(int(np.searchsorted(along, .6)), LINES):
        rise = y[i].mean() - y[i - 1].mean() - CLIMB * np.linalg.norm(p[i] - p[i - 1])
        if rise > 0:
            y[i] -= min(rise, max(0, -ground[i]))
    free = np.stack([q[..., 0], y, q[..., 1]], -1)
    # 还没离开头的几行跟着头走，被头压住的地方不许低过布面。
    share = smooth(walked, -.02, max(.05, route.lead))
    lift = lambda v, field, gap: np.stack([v[..., 0], np.maximum(v[..., 1], cloth.look(field, v[..., 0], v[..., 2]) + gap), v[..., 2]], -1)
    pressed = lift(head.carry(strand.rest), cloth.base, .002)
    flat = pressed * (1 - share)[:, None, None] + free * share[:, None, None]
    flat = np.where((share > .02)[:, None, None], lift(flat, cloth.clear, .001), lift(flat, cloth.base, .001))
    # 从头底下出来的那一截也要骑在先铺的上面，不然先铺的会从中间穿出来。
    x, y, z = (flat[:, 1:FRONT - 1, i] for i in range(3))
    pile = cloth.look(cloth.top, x, z)
    short = np.clip(np.where(pile - cloth.look(cloth.base, x, z) > .0015, pile + .0010 - y, 0).max(1), 0, SPAN)
    short = np.maximum(short, blur(maximum_filter1d(short, 3, mode='nearest'), 1.1)) * smooth(share, .2, .5)
    flat[..., 1] += short[:, None]
    free[..., 1] += (short / np.maximum(share, .2))[:, None]
    return Laid(route, free, flat, None, share, along, half)


def contact(laid, cloth):
    """贴着别的发束的地方有多暗：看周围一圈比自己高出多少，或者上面压着别的。"""
    x, y, z = laid.flat[..., 0], laid.flat[..., 1], laid.flat[..., 2]
    turns = np.linspace(0, 2 * np.pi, 12, endpoint=False)
    ring = lambda r, soft: np.mean([np.clip((cloth.look(cloth.top, x + r * np.cos(a), z + r * np.sin(a)) - y) / soft, 0, 1)
                                    for a in turns], 0)
    cover = np.clip((cloth.look(cloth.top, x, z) - y - .002) / .008, 0, 1)
    laid.near, laid.far = np.maximum(ring(.007, .007), cover * .8), np.maximum(ring(.018, .022), cover)


def split(spots, locks, seed=5):
    """照第一个姿势的摆法把每绺拆开。随机数只在这里掷，几个姿势用同一套。"""
    dice, strands = np.random.default_rng(seed), []
    for spot in spots:
        grid = locks[spot.lock]
        leave = int(np.argmin(abs(grid.mid[:, 1] - spot.leave)))
        if spot.parts == 1:
            strands.append(Strand(spot.lock, spot.side, grid, -1, 1, 1., 1., .68, .5, leave))
            continue
        cuts = np.array({3: [-1, -.50, .42, 1], 2: [-1, .18, 1]}[spot.parts], float)
        cuts[1:-1] += dice.uniform(-.06, .06, len(cuts) - 2)
        thrown = [(dice.uniform(.84, 1.04), dice.uniform(.5, 1.4), dice.uniform(.62, .74)) for _ in cuts[1:]]
        shade = dice.uniform()
        strands += [Strand(spot.lock, spot.side, grid, a, b, *t, shade, leave) for a, b, t in zip(cuts, cuts[1:], thrown)]
    return strands


def spread(poses, locks, seed=5):
    """poses 里每个是（头，布面，摆法）。返回每一缕，各姿势铺好的样子按次序放在 laid 里。"""
    strands = split(poses[0][2], locks, seed)
    routes = []
    for head, cloth, spots in poses:
        owner = {spot.lock: spot for spot in spots}
        routes.append([Route(head, owner[s.lock], s) for s in strands])
    for i, s in enumerate(strands):
        # 行要照顾到每个姿势，也要照顾到站着时自己的弯。
        k, own = np.linspace(0, 1, 81), s.grid.arc[s.leave:] - s.grid.arc[s.leave]
        t = unit(np.gradient(blur(s.grid.mid, 2), axis=0))[s.leave:]
        still = own * SIZE / .022 + np.r_[0, np.cumsum(np.linalg.norm(np.diff(t, axis=0), axis=1))] / rad(11)
        dense = [np.interp(k, r[i].at / r[i].long, (c := r[i].crowd(cloth)) / c[-1]) for r, (_, cloth, _) in zip(routes, poses)]
        dense = np.mean(dense + [np.interp(k, own / own[-1], still / still[-1])], 0)
        rows = np.interp(np.linspace(0, 1, LINES - ROOTED), dense, k)
        s.arcs = np.r_[np.linspace(0, s.grid.arc[s.leave], ROOTED + 1)[:-1], s.grid.arc[s.leave] + rows * own[-1]]
        s.lines = np.interp(s.arcs, s.grid.arc, np.arange(s.grid.rows))
        s.rest = s.grid.ring(s.left, s.right, s.lines)
    for (head, cloth, spots), ways in zip(poses, routes):
        for spot in spots:
            mine = [i for i, s in enumerate(strands) if s.lock == spot.lock]
            # 两边的先放，中间的压在上面。
            for i in sorted(mine, key=lambda i: -abs(strands[i].middle)):
                laid = settle(head, cloth, spot, strands[i], ways[i])
                strands[i].laid.append(laid)
                on = np.flatnonzero(laid.share > .93)
                if len(on) > 1:
                    cloth.add(laid.flat[on[0]:, :FRONT])
        for s in strands:
            contact(s.laid[-1], cloth)
            s.laid[-1].at = cloth.fold(s.laid[-1].flat)
            s.laid[-1].free = cloth.fold(s.laid[-1].free)
    return strands
