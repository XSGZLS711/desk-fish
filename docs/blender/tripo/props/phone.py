"""在 Blender 5.2 后台精修 Tripo H3.5 双机原稿。用法见下。
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python phone.py -- jiujiu-phone-tripo-h35.glb
"""
from pathlib import Path
import sys
import bmesh
import bpy

source = Path(sys.argv[sys.argv.index("--") + 1])
target = Path(__file__).with_name("phone.glb")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
pieces = {int(o.name.removeprefix("tripo_part_")): o for o in bpy.context.scene.objects
          if o.type == "MESH" and o.name.startswith("tripo_part_")}
if len(pieces) != 69:
    raise ValueError("需要原始 69 部件的 Tripo 双机模型")

# 原稿沿前后方向并列两机。取背面有三颗镜头的小鱼手机，去掉屏边四粒碎屑。
keep = (2, 3, 4, 6, 7, 9, 10, 11, 12, 13, 15, 16, 20, 21, 23, 24, 26, 31, 32, 33,
        38, 39, 42, 44, 46, 47, 49, 50, 52, 54, 58, 59, 60)
bpy.ops.object.select_all(action='DESELECT')
for i in keep:
    obj = pieces[i]
    obj.data.transform(obj.matrix_world)
    obj.parent = None
    obj.matrix_world.identity()
    obj.data.materials.clear()
    obj.data.materials.append(bpy.data.materials.new(str(i)))
    obj.select_set(True)
obj = pieces[2]
bpy.context.view_layer.objects.active = obj
bpy.ops.object.join()
obj.name = obj.data.name = "Phone"
mesh = obj.data
parts = [int(m.name) for m in mesh.materials]

# 原模把同一块外壳拆在了十多个网格里。先把接缝焊回去，防止独立减面后漏光。
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.is_boundary], dist=.00005)
bm.to_mesh(mesh)
bm.free()
mod = obj.modifiers.new("保留原机轮廓和镜圈", 'DECIMATE')
mod.ratio = 18400 / len(mesh.polygons)
mod.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=mod.name)
mesh = obj.data
bm = bmesh.new()
bm.from_mesh(mesh)
# 沿原有边只保留连着机壳的面，清理夹在屏幕边缘的游离薄片。
seen = set()
todo = [max(bm.verts, key=lambda v: v.co.z)]
while todo:
    v = todo.pop()
    if v not in seen:
        seen.add(v)
        todo.extend(e.other_vert(v) for e in v.link_edges)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in seen], context='VERTS')
# 只合并屏幕内沿退化小缝，不额外补面。
for dist in (.00012, .0006, .0026):
    border = {v for e in bm.edges if not e.is_manifold for v in e.verts}
    if not border:
        break
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v in border], dist=dist)
if any(not e.is_manifold for e in bm.edges):
    raise ValueError("压缩后仍有开放边，请检查原始手机网格")
bm.to_mesh(mesh)
bm.free()

# Blender 负 Y 即导出的正 Z。机壳、相机、按键、徽记都用原来的表面。
colors = {}
def color(rgb):
    if rgb not in colors:
        m = bpy.data.materials.new("海盐_" + rgb)
        m.diffuse_color = [((int(rgb[k:k+2], 16) / 255 + .055) / 1.055) ** 2.4 for k in (0, 2, 4)] + [1]
        shader = m.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = m.diffuse_color
        shader.inputs["Roughness"].default_value = .73
        colors[rgb] = m
    return list(colors).index(rgb)

shell, bezel, panel, navy = map(color, ("90c4e5", "5a88b3", "365783", "21365a"))
ivory, glass, lamp = map(color, ("fff4db", "263d65", "ffda92"))
lenses = {15: (-.0564, .8648, .0354), 16: (-.1680, .7576, .0388), 23: (-.1691, .8753, .0382)}
marks = []
camera = set()
for f in mesh.polygons:
    i = parts[f.material_index]
    x, depth, y = f.center
    z = -depth
    mark = shell
    if i in lenses:
        cx, cy, radius = lenses[i]
        mark = glass if (x-cx)**2 + (.92*(y-cy))**2 < radius**2 else panel
    elif i == 6:
        mark = ivory
    elif i in (20, 46, 50, 54, 58, 60):
        mark = bezel
    elif i == 39:
        mark = lamp
    elif i == 32 and z > .3062:
        mark = navy if (x-.0068)**2 + (y-.4733)**2 < .0053**2 else ivory
    elif i == 38:
        mark = navy
    elif .192 < z < .198 and y > .048:
        # 屏幕与保护套在原稿里被分到同一片，沿玻璃内沿区分。
        dx = max(abs(x+.025) - .16, 0)
        dy = max(abs(y-.504) - .400, 0)
        if dx*dx+dy*dy < .056**2:
            mark = panel
    if i in (6, 15, 16, 20, 23, 39):
        camera.update(f.vertices)
    marks.append(mark)
mesh.materials.clear()
for m in colors.values():
    mesh.materials.append(m)
for face, mark in zip(mesh.polygons, marks):
    face.material_index = mark
    face.use_smooth = True

# 宽高含侧键，机壳中面为原点。保留原有的镜头凸起和小鱼浮雕。
low = [min(v.co[k] for v in mesh.vertices) for k in range(3)]
high = [max(v.co[k] for v in mesh.vertices) for k in range(3)]
for v in mesh.vertices:
    x, depth, y = v.co
    x = ((x-low[0]) / (high[0]-low[0]) - .5) * .62
    y = ((y-low[2]) / (high[2]-low[2]) - .5) * 1.10
    z = (-depth+high[1]) / (.30274+high[1]) * .092 - .046
    if v.index in camera and z > .046:
        z = .046 + (z-.046) * 1.72
    v.co = (x, -z, y)
mesh.update()
# 机背和镜头底板的大片平面单独保留法线，避免压缩后鱼徽向机壳投出放射状阴影。
normals = [(0, 0, 0)] * len(mesh.loops)
for f in mesh.polygons:
    x, depth, y = f.center
    at_emblem = f.material_index == shell and abs(x) < .13 and abs(y) < .13 and depth < -.044
    at_screen_or_camera = f.material_index in (bezel, panel, glass)
    if (at_emblem and f.normal.y < -.985) or (at_screen_or_camera and abs(f.normal.y) > .991):
        for index in f.loop_indices:
            normals[index] = (0, 1 if f.normal.y > 0 else -1, 0)
mesh.normals_split_custom_set(normals)
bpy.context.view_layer.update()
print(obj.name, len(mesh.polygons), obj.dimensions[:], flush=True)
bpy.ops.export_scene.gltf(filepath=str(target), use_selection=True, export_format='GLB',
    export_materials='EXPORT', export_texcoords=False, export_animations=False,
    export_cameras=False, export_lights=False, export_yup=True)
