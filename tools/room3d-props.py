"""在 Blender 5.2 离线精修小屋的 Tripo H3.5 原稿。原稿只读，允许逐件重建。

blender -b --factory-startup --offline-mode --python-exit-code 1 --python tools/room3d-props.py -- \
    --plush /path/to/room-whale-h35.glb --low-cabinet /path/to/room-low-cabinet-h35.glb \
    --monstera /path/to/room-monstera-h35.glb

本次原稿只有位置与法线。分色直接附着在原网格，三个方向沿用挂件的 X、Y、Z。
默认在当前目录的 out/room3d/props-* 下另存 room-*.glb，不带下载路径、贴图或账户信息。
可在 -- 后用 --output-dir 指定尚不存在的目录，原稿和已有精修件保持不变。
"""

from argparse import ArgumentParser
from functools import lru_cache
import json
from math import cos, hypot, sin, tau
from pathlib import Path
import sys
from tempfile import mkdtemp

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


# 名称、原稿分件数、三角面数。原稿换版时重新核对分件和分色，避免误覆盖成品。
SOURCES = {
    "plush": ("蓝鲸布偶", 1, 4_922_832),
    "low-cabinet": ("橡木矮柜", 29, 4_959_148),
    "monstera": ("龟背竹", 1, 4_999_850),
}


def geometry(path, kind):
    # 逐个部件只读映射原稿，避免把近五百万面、法线和副本一起放进编辑器。
    with path.open("rb") as stream:
        header = stream.read(20)
        if header[:4] != b"glTF" or header[16:] != b"JSON":
            raise ValueError("需要原始 GLB 文件")
        asset = json.loads(stream.read(int.from_bytes(header[12:16], "little")))
        base = stream.tell() + 8
    if asset.get("images") or len(asset["buffers"]) != 1 or "uri" in asset["buffers"][0]:
        raise ValueError("需要无贴图的单文件原稿")

    def read(index):
        accessor = asset["accessors"][index]
        view = asset["bufferViews"][accessor["bufferView"]]
        if "byteStride" in view or "sparse" in accessor:
            raise ValueError("原稿的顶点布局已改变")
        offset = base + view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        count = accessor["count"] * {"VEC3": 3, "SCALAR": 1}[accessor["type"]]
        dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[accessor["componentType"]]
        return np.memmap(path, offset=offset, dtype=dtype, mode="r", shape=(count // 3, 3))

    parts = []
    for node in asset["nodes"]:
        if node.keys() & {"translation", "rotation", "scale", "matrix"}:
            raise ValueError("原稿的坐标系已改变")
        if "mesh" not in node:
            continue
        if kind == "low-cabinet" and node["name"] != f"tripo_part_{len(parts)}":
            raise ValueError("矮柜的分件顺序已改变")
        primitive, = asset["meshes"][node["mesh"]]["primitives"]
        if primitive.get("mode", 4) != 4 or set(primitive["attributes"]) != {"POSITION", "NORMAL"}:
            raise ValueError("原稿的属性已改变，请重新核对材质")
        parts.append((read(primitive["attributes"]["POSITION"]), read(primitive["indices"])))
    if (len(parts), sum(len(f) for _, f in parts)) != SOURCES[kind][1:]:
        raise ValueError("原稿的几何数量不符")
    return parts


def cluster(vertices, triangles, resolution):
    # 先按局部网格合并极密的顶点。极薄的左右侧板仍保留独立正反面。
    low = vertices.min(0)
    extent = vertices.max(0) - low
    cells = np.maximum(extent * resolution, 6)
    # 分批建立格点索引，并原地替换为紧凑编号。五百万个三角面也只展开一小批。
    step = 131_072
    remap = np.empty(len(vertices), dtype="int32")
    packing = np.array([1, 1024, 1024**2], dtype="int32")
    for i in range(0, len(vertices), step):
        grid = np.floor((vertices[i:i+step] - low) * (cells / extent)).astype("int32")
        remap[i:i+step] = grid @ packing
    keys = np.unique(remap)
    for i in range(0, len(remap), step):
        remap[i:i+step] = np.searchsorted(keys, remap[i:i+step])
    sizes = np.bincount(remap)
    points = np.array([np.bincount(remap, axis) / sizes for axis in vertices.T]).T
    chunks = []
    for i in range(0, len(triangles), step):
        faces = remap[triangles[i:i+step]]
        a, b, c = faces.T
        chunks.append(faces[(a != b) & (a != c) & (b != c)])
    faces = np.concatenate(chunks)
    # 极小薄片折回同一三角形时去掉重叠面。
    i, j, k = np.sort(faces).astype("int64").T
    _, indices, counts = np.unique((i * len(points) + j) * len(points) + k,
                                   return_index=True, return_counts=True)
    return points, faces[indices[counts % 2 == 1]]


def piece(label, vertices, triangles, budget, smooth=0, voxel=.008):
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata(vertices[:, [0, 2, 1]] * [1, -1, 1], [], triangles.tolist())
    mesh.validate()
    mesh.update()
    obj = bpy.data.objects.new(label, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    if smooth:
        # 修复原稿的局部折叠和细孔。叶片比布偶薄，采样更密，减少平滑次数。
        obj.select_set(True)
        mesh.remesh_voxel_size = voxel
        bpy.ops.object.voxel_remesh()
        mod = obj.modifiers.new("表面去噪", "SMOOTH")
        mod.factor = .76
        mod.iterations = smooth
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.calc_loop_triangles()
    count = len(obj.data.loop_triangles)
    if count > budget:
        mod = obj.modifiers.new("保留轮廓", "DECIMATE")
        mod.ratio = budget / count
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.validate()
    return obj.data


@lru_cache(None)
def rgb(code):
    return tuple(int(code[i:i+2], 16) / 255 for i in (0, 2, 4)) + (1.,)


def mix(color, other, amount):
    t = min(1., max(0., amount))
    return tuple(a + (b-a)*t for a, b in zip(color, other))


def plush(x, y, z):
    # 原稿仰卧，按绣花凸起的位置在正面分色，眼睛和鳍随布偶一起转动。
    u = abs(x)
    v = .994 * (y-.425) - .112 * z
    depth = .994 * z + .112 * (y-.425)
    base = mix(rgb("485db9"), rgb("79d8fb"), .48 + .82*v + .91*depth)
    if u > .335 or v < -.289:
        return mix(base, rgb("3875ca"), .39)
    if depth < -.045:
        return base
    edge = hypot(u/.256, (v+.022)/.266)
    milk = mix(rgb("ffefd5"), rgb("fffbec"), .5+1.85*v)
    return mix(base, milk, .5+7*(1-edge))


def embroider(mesh):
    # 小眼和绣线在减面后会落在一两个顶点间。在原有起伏上投射圆形针脚，
    # 让高光、腮红和嘴角贴住布面，不依赖相机朝向或额外贴图。
    bm = bmesh.new()
    bm.from_mesh(mesh)
    skin = BVHTree.FromBMesh(bm)
    toward = Vector((0, -.994, .112)).normalized()
    marks = []

    def stitch(x, v, lift, color):
        origin = Vector((x, .112*v, .425+.994*v)) + toward*.62
        position = skin.ray_cast(origin, -toward)[0]
        if position is None:
            raise ValueError("请按当前布偶正脸重新校准绣线")
        vertex = bm.verts.new(position+toward*lift)
        marks.append((vertex, color))
        return vertex

    def patch(cx, cy, rx, ry, height, color, count):
        center = stitch(cx, cy, height+.003, color)
        previous = None
        for radius in (.50, .84, 1.):
            ring = [stitch(cx+rx*radius*cos(tau*i/count), cy+ry*radius*sin(tau*i/count),
                           height+.003*(1-radius**2), color) for i in range(count)]
            for i, vertex in enumerate(ring):
                if previous is None:
                    bm.faces.new((center, ring[i-1], vertex))
                else:
                    bm.faces.new((previous[i-1], ring[i-1], vertex))
                    bm.faces.new((previous[i-1], vertex, previous[i]))
            previous = ring

    for sign in (-1, 1):
        x = sign*.161
        patch(x, .272, .037, .039, .0040, "14234c", 24)
        patch(x-.010, .285, .010, .010, .0095, "fffdf6", 12)
        patch(sign*.209, .218, .042, .023, .003, "ff9fb0", 20)
    line = []
    for i in range(25):
        x = .16 * (i/24-.5)
        v = .264 + 2.28*x*x
        line.append([stitch(x, v+dy, .005, "162750") for dy in (-.009, .009)])
        if i:
            a, b = line[-2]
            c, d = line[-1]
            bm.faces.new((a, c, d))
            bm.faces.new((a, d, b))
    for x in (-.08, .08):
        patch(x, .2785, .009, .009, .0053, "162750", 10)
    bm.verts.index_update()
    embroidery = {vertex.index: rgb(color) for vertex, color in marks}
    bm.to_mesh(mesh)
    bm.free()
    return embroidery


def oak(index, x, y, z):
    # 四块门芯、立柱、面框、四颗圆钮均沿用原稿的独立部件。
    if index >= 25:
        return mix(rgb("bf743d"), rgb("ffce77"), (y-.221)*65)
    if 11 <= index <= 14:
        primary, light = "a0654c", "d6986a"
    elif index == 0 or 15 <= index <= 18 or 21 <= index <= 24:
        primary, light = "ad7051", "dc9f72"
    else:
        primary, light = "7c4940", "ae7050"
    grain = sin(189*(z if index == 0 else y) + 1.63*sin(17*x))
    return mix(rgb(primary), rgb(light), .18 + 1.64*y + .096*grain)


def monstera(x, y, z):
    # 原稿是一整件网格，陶盆轴心在叶冠后方。按实际盆沿和土面划分。
    radius = hypot(x-.0065, z+.085)
    if y < .245 and radius < .215:
        if radius < .158 and y > .173:
            if y > .235 and radius < .097:
                return rgb("4b7f52")
            return mix(rgb("483532"), rgb("98755b"), .42+.28*sin(220*x)*cos(182*z))
        if y < .023:
            return rgb("b48867")
        if y > .178:
            return mix(rgb("639ab5"), rgb("b1deea"), (y-.178)*17)
        return mix(rgb("c79977"), rgb("fff0cf"), .19+5.8*y)
    # 五片主叶的嫩绿程度略有不同，枝条从盆沿的阴影里渐亮。
    light = .16 + .44*y + .13*sin(14*x-3*y) + .23*sin(9*z+6*x)
    if z < -.04 and abs(x) < .105 and y < .61:
        return mix(rgb("326352"), rgb("92b974"), .27+.59*y)
    return mix(rgb("14524f"), rgb("8dc879"), light)


def paint(mesh, kind, index):
    embroidery = embroider(mesh) if kind == "plush" else {}
    layer = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    for vertex, swatch in zip(mesh.vertices, layer.data):
        x, depth, y = vertex.co
        z = -depth
        if vertex.index in embroidery:
            color = embroidery[vertex.index]
        elif kind == "plush":
            color = plush(x, y, z)
        elif kind == "low-cabinet":
            color = oak(index, x, y, z)
            # 原顶板有约 5 毫米的起伏，校平承托区，四周保留圆角。
            if index == 0 and y > .309:
                y = .312
            # 矮柜紧贴前墙，柜门从原稿的 +Z 转向室内的 -Z。
            vertex.co = (-x, z, y)
        elif kind == "monstera":
            color = monstera(x, y, z)
            # 绕竖轴转向室内。最长的两片叶子沿墙角展开，避开西墙和画框。
            angle = tau*52/360
            vertex.co = (x*cos(angle)+z*sin(angle), x*sin(angle)-z*cos(angle), y)
        swatch.color_srgb = color
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    if kind == "low-cabinet":
        mesh.set_sharp_from_angle(angle=.68)
    title = SOURCES[kind][0]
    mat = bpy.data.materials.get(title)
    if not mat:
        mat = bpy.data.materials.new(title)
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = .89 if kind == "plush" else .71
        ink = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        ink.layer_name = layer.name
        ink.location.x = -350
        mat.node_tree.links.new(ink.outputs["Color"], bsdf.inputs["Base Color"])
    mesh.materials.append(mat)


def refine(kind, path, output_dir):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    title, _, before = SOURCES[kind]
    for index, (vertices, triangles) in enumerate(geometry(path, kind)):
        if kind == "plush":
            vertices, triangles = cluster(vertices, triangles, 148)
            mesh = piece(title, vertices, triangles, 8_100, smooth=8)
        elif kind == "low-cabinet":
            if len(triangles) > 120_000:
                vertices, triangles = cluster(vertices, triangles, 346)
            budget = 1100 if index == 0 else 142 if index >= 25 else 470
            mesh = piece(f"{title}_{index:02}", vertices, triangles, budget)
        elif kind == "monstera":
            vertices, triangles = cluster(vertices, triangles, 176)
            mesh = piece(title, vertices, triangles, 12_800, smooth=3, voxel=.006)
        paint(mesh, kind, index)
    target = output_dir / f"room-{kind}.glb"
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB", export_yup=True,
                              export_apply=True, export_animations=False, export_vertex_color="ACTIVE",
                              export_texcoords=False, export_lights=False, export_cameras=False)
    total = sum(len(obj.data.polygons) for obj in bpy.context.scene.objects)
    print(f"{title} {before:,} → {total:,} 个三角面，{target.stat().st_size:,} 字节")


if __name__ == "__main__":
    parser = ArgumentParser(description="离线精修道具的独立副本。默认在 out/room3d 下新建目录。")
    parser.add_argument("--output-dir", type=Path, help="指定尚不存在的输出目录，已有目录会被拒绝")
    for name in SOURCES:
        parser.add_argument("--" + name, dest=name, type=Path)
    files = vars(parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []))
    output_dir = files.pop("output_dir")
    if not any(files.values()):
        parser.error("请指定本地原稿")
    # 一次运行的全部单件共享同一新目录，防止后一个部件覆盖以前的手工修改。
    if output_dir is None:
        parent = Path.cwd() / "out/room3d"
        parent.mkdir(parents=True, exist_ok=True)
        output_dir = Path(mkdtemp(prefix="props-", dir=parent))
    else:
        output_dir = output_dir.absolute()
        try:
            output_dir.mkdir(mode=0o700, parents=True, exist_ok=False)
        except FileExistsError:
            parser.error(f"输出位置已存在，未覆盖任何文件。请另选新目录（{output_dir}）")
    print(f"本次道具副本写入 {output_dir}", flush=True)
    for name, path in files.items():
        if path:
            refine(name, path, output_dir)
