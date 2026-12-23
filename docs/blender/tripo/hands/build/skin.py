"""把手臂的皮肤展开成一张图，照每个像素落在手上的位置上色。"""
import numpy as np
import xatlas
from scipy.ndimage import distance_transform_edt

SIZE = 1024


def unwrap(hand, faces):
    """hand 是手掌坐标。返回 (每个新点取自哪个旧点, 新三角面, 图上的坐标)。手臂缩小，大部分面积留给手。"""
    y = np.linspace(-3, 1, 4001)
    size = 1 - .72 * np.clip((-.03 - y) / .12, 0, 1)
    length = np.concatenate([[0], np.cumsum((size[1:] + size[:-1]) / 2 * np.diff(y))])
    here = np.interp(hand[:, 1], y, size)
    small = np.stack([hand[:, 0] * here, np.interp(hand[:, 1], y, length), hand[:, 2] * here], 1)
    atlas = xatlas.Atlas()
    atlas.add_mesh(small.astype('f4'), faces.astype('u4'))
    chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    chart.max_cost, chart.normal_deviation_weight, chart.max_iterations = 5., 1., 4
    pack.resolution, pack.padding = SIZE, 5
    atlas.generate(chart, pack)
    source, triangles, place = atlas[0]
    print(f'展开成 {atlas.chart_count} 片，{atlas.width}×{atlas.height}，利用率 {atlas.utilization:.0%}')
    place = place * [atlas.width, atlas.height] / max(atlas.width, atlas.height)
    return source.astype(int), triangles.astype(int), place


def raster(place, triangles):
    """每个像素落在哪个三角面、三个角各占多少。没盖到的像素编号是 -1。"""
    owner = np.full((SIZE, SIZE), -1)
    share = np.zeros((SIZE, SIZE, 3))
    corner = place[triangles] * SIZE - .5
    low = np.maximum(np.floor(corner.min(1)).astype(int), 0)
    high = np.minimum(np.ceil(corner.max(1)).astype(int), SIZE - 1)
    for k, ((ax, ay), (bx, by), (cx, cy)) in enumerate(corner):
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if not area:
            continue
        x, y = np.meshgrid(np.arange(low[k, 0], high[k, 0] + 1), np.arange(low[k, 1], high[k, 1] + 1))
        b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
        c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
        inside = (b >= -1e-6) & (c >= -1e-6) & (b + c <= 1 + 1e-6)
        x, y, b, c = x[inside], y[inside], b[inside], c[inside]
        owner[y, x] = k
        share[y, x] = np.stack([1 - b - c, b, c], 1)
    return owner, share


def bake(place, triangles, fields, paint):
    """fields 是每个点上的数据，paint 把它们变成线性颜色。返回 8 位的 sRGB 图。"""
    owner, share = raster(place, triangles)
    drawn = owner >= 0
    corner, weight = triangles[owner[drawn]], share[drawn]
    color = paint(*[(f[corner] * weight.reshape(weight.shape + (1,) * (f.ndim - 1))).sum(1) for f in fields])
    image = np.zeros((SIZE, SIZE, 3))
    image[drawn] = np.where(color <= .0031308, color * 12.92, 1.055 * np.clip(color, 0, 1) ** (1 / 2.4) - .055)
    # 空白处填上最近的颜色，缩小显示时边上不透出别的颜色。
    near = distance_transform_edt(~drawn, return_distances=False, return_indices=True)
    return np.round(image[tuple(near)] * 255).astype(np.uint8)
