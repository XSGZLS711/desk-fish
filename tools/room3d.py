"""啾啾的旧立体小屋。Blender 5.2 离线重建可编辑工程和模型，挂件已改用灯塔画室，不再使用它。

blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/room3d.py
尺寸一律为米，参数按挂件的坐标顺序（横向、离地高度、向前），在建模边界换轴。
默认导入项目内的 Tripo 精简版。命令末尾加 -- --original 可用原生造型重建对比。
两者分别在当前目录的 out/room3d/rebuild-*、original-* 下另存 room.glb 和
jiujiu-room.blend。可在 -- 后用 --output-dir 指定尚不存在的目录，已有文件保留。
"""

from argparse import ArgumentParser
from functools import lru_cache
import json
from math import cos, exp, pi, sin, sqrt, tau
from pathlib import Path
from random import Random
import sys
from tempfile import mkdtemp

import bpy
import numpy as np
from mathutils import Matrix, Vector

PROPS = Path(__file__).resolve().parents[1] / "docs/blender/tripo/props"
WOOD, EDGE, DARK = "a97153", "ba876a", "594039"
NAVY, SKY, GOLD, MILK = "254575", "6495db", "f2bd71", "f9e5cd"


def xyz(p):
    x, y, z = p
    return Vector((x, -z, y))


@lru_cache(None)
def rgba(code):
    def linear(v):
        return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return tuple(linear(int(code[i:i+2], 16)/255) for i in (0, 2, 4)) + (1.,)


def material(code):
    mat = bpy.data.materials.get(code)
    if not mat:
        mat = bpy.data.materials.new(code)
        mat.use_backface_culling = True
        node = mat.node_tree.nodes.get("Principled BSDF")
        node.inputs["Roughness"].default_value = .87
        if code == "彩绘":
            ink = mat.node_tree.nodes.new("ShaderNodeVertexColor")
            ink.layer_name = "Color"
            ink.location.x = -340
            mat.node_tree.links.new(ink.outputs["Color"], node.inputs["Base Color"])
        else:
            mat.diffuse_color = rgba(code)
            node.inputs["Base Color"].default_value = mat.diffuse_color
    return mat



def shade(code, k):
    # 只在场景线性空间调亮度，顶点色写入和纹理编码各由自己的边界负责。
    return tuple(min(1., max(0., x*k)) for x in rgba(code)[:3])+(1.,)


@lru_cache(None)
def swatch(kind):
    """离线绘制一小块可平铺的表面。挂件只读内嵌图，不在运行时叠加噪点。"""
    w, h = (512,256) if kind == "木纹" else (256,256)
    v, u = (np.arange(h)[:,None]+.5)/h, (np.arange(w)[None,:]+.5)/w
    noise = np.random.default_rng(619).normal(size=(h,w))
    if kind == "木纹":
        # 纹线绕过两处木节。木节中心和边界使用周期距离，长板也没有接缝。
        x, y = tau*u, tau*v
        grain = y + .027*np.sin(x + 1.3*np.cos(2*y)) + .013*np.sin(3*x+5*y)
        rings = 0
        for a,b,s in ((.257,.63,1.),(.81,.28,.55)):
            dx = np.sin(pi*(u-a))*7/s
            dy = np.sin(tau*(v-b))*2/s
            radius = dx**2 + (np.sin(pi*(v-b))*4/s)**2
            grain -= .105*dy*np.exp(-radius*.84)
            rings += (.044+.081*np.cos(17*np.sqrt(radius)))*np.exp(-radius*1.83)
        vein = 14*grain + .56*np.sin(6*grain+.51*np.cos(2*x))
        value = (.896 + .057*np.sin(4*grain) + .026*np.sin(vein) - rings
                 - .154*(.5+.5*np.cos(vein))**9 + .035*np.cos(39*grain+np.sin(2*x))
                 + .022*np.sin(85*grain+2*np.cos(3*x+y)) + .016*noise)
    elif kind == "叶脉":
        # 每片叶单独展平，两侧细脉从主脉斜向叶缘，叶尖略浅。
        a = abs(2*u-1)
        rib = v*5-1.08*a+.44*a*a
        value = (.795+.13*v+.14*np.exp(-(a/.048)**2) - .18*a**3
                 + .125*(.5+.5*np.cos(tau*rib))**11 - .06*np.sin(tau*rib)
                 + .019*noise)
    elif kind == "釉陶":
        value = .92 + .033*np.cos(12*tau*v + .19*np.sin(5*tau*u)) + .024*noise
        value -= .19*(noise < -2.02)
    else:
        # 交错的经纬和毛圈。大花格和小花格共用布样，按实物展开面积换算。
        warp = np.cos(64*tau*u)
        weft = np.cos(64*tau*v)
        plain = .921+.027*(warp+weft)+.059*(warp-weft)*np.cos(32*tau*(u+v))+.024*noise
        if kind == "格绒":
            def stripe(t):
                wide = .5+.5*np.tanh(19*np.sin(tau*t))
                pin = np.exp(-((t-.536)/.009)**2)+np.exp(-((t-.954)/.009)**2)
                return .625+.352*wide+.169*pin
            value = plain*stripe(u)*stripe(v)
        elif kind == "圈绒":
            value = .878+.052*np.cos(41*tau*v)*np.sin(37*tau*u)+.087*noise
        else:
            value = plain
    # Blender 的 8 位图像缓冲存储编码后的分量。写入一次 sRGB，保存进两个文件。
    encoded = 1.055*np.clip(value,.01,1.)**(1/2.4)-.055
    pixels = np.ones((h,w,4), dtype=np.float32)
    pixels[:,:,:3] = encoded[:,:,None]
    image = bpy.data.images.new(kind, width=w, height=h, alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    return image


@lru_cache(None)
def surface(kind, color):
    mat = material(color).copy()
    mat.name = kind+" · "+color
    tree = mat.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = {"木纹":.74, "釉陶":.52, "叶脉":.79}.get(kind,.97)
    mat.use_backface_culling = kind not in {"叶脉", "格绒", "棉麻"}
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = swatch(kind)
    tex.location = -730, -120
    mix = tree.nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs[0].default_value = 1.
    mix.location = -340, 230
    if color == "彩绘":
        ink = bsdf.inputs["Base Color"].links[0].from_node
        ink.location = -730, 240
        tree.links.new(ink.outputs["Color"],mix.inputs[6])
    else:
        mix.inputs[6].default_value = rgba(color)
    tree.links.new(tex.outputs["Color"],mix.inputs[7])
    tree.links.new(mix.outputs["Result"],bsdf.inputs["Base Color"])
    return mat


def project_uv(obj, kind, axes=None, span=(1.09,.353), offset=(0.,0.)):
    """长轴顺纹，端面另展。以米量纹理，桌腿、桌面和书架不共用拉伸比例。"""
    data = obj.data
    uv = data.uv_layers.active or data.uv_layers.new()
    scale = obj.scale
    lengths = [max(v.co[i] for v in data.vertices)-min(v.co[i] for v in data.vertices)
               for i in range(3)]
    order = sorted(range(3), key=lambda i: lengths[i]*scale[i], reverse=True)
    for face in data.polygons:
        if axes is None:
            along = max(range(3), key=lambda i: abs(face.normal[i]))
            a,b = [i for i in order if i!=along]
        else:
            a,b = axes
        for i in face.loop_indices:
            p = data.vertices[data.loops[i].vertex_index].co
            uv.data[i].uv = (p[a]*scale[a]/span[0]+offset[0], p[b]*scale[b]/span[1]+offset[1])
    data.materials[0] = surface(kind, "彩绘" if data.color_attributes else data.materials[0].name)


class Cloth:
    """平滑曲面共用网格顶点。绲边和针脚并入同一材质，不为每一针增加绘制调用。"""

    def __init__(self):
        self.points, self.faces, self.colors, self.uv = [], [], [], []

    def grid(self, cols, rows, sample, flip=False):
        first = len(self.points)
        for j in range(rows+1):
            for i in range(cols+1):
                p, tint, uv = sample(i/cols, j/rows)
                self.points.append(xyz(p))
                self.colors.append(rgba(tint) if isinstance(tint,str) else tint)
                self.uv.append(uv)
                if i and j:
                    n = first+j*(cols+1)+i
                    face = (n-cols-2,n-cols-1,n,n-1)
                    self.faces.append(face[::-1] if flip else face)

    def mesh(self, parent, label, kind, center=(0,0,0)):
        data = bpy.data.meshes.new(label)
        data.from_pydata(self.points,[],self.faces)
        data.update()
        colors = data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
        for elem,c in zip(colors.data,self.colors):
            elem.color = c
        uv = data.uv_layers.new()
        for loop in data.loops:
            uv.data[loop.index].uv = self.uv[loop.vertex_index]
        for f in data.polygons:
            f.use_smooth = True
        data.materials.append(surface(kind,"彩绘"))
        obj = bpy.data.objects.new(label, data)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        obj.location = xyz(center)
        return obj


def group(name, **props):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.empty_display_size = .04
    for k, value in props.items():
        obj[k] = value
    return obj


def part(parent, label, center, color, bevel):
    obj = bpy.context.object
    obj.name = label
    obj.data.name = obj.name
    obj.location = xyz(center)
    obj.parent = parent
    obj.data.materials.append(material(color))
    if bevel:
        rounded = obj.modifiers.new("圆角", "BEVEL")
        rounded.width = bevel
        rounded.segments = 3 if bevel > .015 else 2
        rounded.harden_normals = True
        rounded.limit_method = "ANGLE"
    if color == "334873":
        project_uv(obj,"棉麻",span=(.45,.45))
    elif color in {WOOD, EDGE, DARK, "b17e61","7b544d"}:
        project_uv(obj,"木纹",offset=(center[0]*.96,center[1]*1.77+center[2]*.63))
    elif label in {"布盒","床垫"}:
        project_uv(obj,"棉麻",span=(.28,.28))
    return obj


def block(parent, label, center, size, color, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    for v in bpy.context.object.data.vertices:
        v.co.x *= size[0]
        v.co.y *= size[2]
        v.co.z *= size[1]
    return part(parent, label, center, color, bevel)


def round_piece(parent, label, center, radius, height, color, top=None, bevel=0, count=24):
    bpy.ops.mesh.primitive_cone_add(vertices=count, radius1=radius, radius2=radius if top is None else top, depth=height)
    return part(parent, label, center, color, bevel)


def oval(parent, label, center, radii, color, detail=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=detail, ring_count=detail//2)
    for v in bpy.context.object.data.vertices:
        v.co.x *= radii[0]
        v.co.y *= radii[2]
        v.co.z *= radii[1]
    for f in bpy.context.object.data.polygons:
        f.use_smooth = True
    return part(parent, label, center, color, 0)


def stick(parent, label, start, end, radius, color):
    s, e = Vector(start), Vector(end)
    obj = round_piece(parent, label, (s + e)/2, radius, (s - e).length, color, count=8)
    obj.rotation_euler = xyz(e - s).to_track_quat("Z", "Y").to_euler()
    return obj


class Paint:
    """在物件本身的局部平面绘制面片。颜色随顶点打包，图案和材质都可离线编辑。"""

    def __init__(self, origin=(0, 0, 0), right=(1, 0, 0), up=(0, 1, 0)):
        self.origin = Vector(origin)
        self.right, self.up = Vector(right), Vector(up)
        self.normal = self.right.cross(self.up).normalized()
        self.points, self.faces, self.colors = [], [], []

    def point(self, x, y, depth=0):
        return self.right*x + self.up*y + self.normal*depth

    def polygon(self, points, color):
        offset = len(self.points)
        self.faces.append(tuple(range(offset, offset + len(points))))
        self.points.extend(xyz(v) for v in points)
        self.colors.extend([rgba(color)]*len(points) if isinstance(color, str) else color)

    def plane(self, path, z, color):
        self.polygon([self.point(x, y, z) for x, y in path], color)

    def rect(self, x, y, w, h, z, color):
        self.plane([(x, y), (x+w, y), (x+w, y+h), (x, y+h)], z, color)

    def line(self, x, y, u, v, width, z, color):
        d = width*.5 / max(.0001, sqrt((x-u)**2 + (y-v)**2))
        a, b = (v-y)*d, (x-u)*d
        self.plane([(x+a, y+b), (u+a, v+b), (u-a, v-b), (x-a, y-b)], z, color)

    def ellipse(self, x, y, w, h, z, color, count=24, tilt=0):
        path = []
        for i in range(count):
            a, b = w*cos(i*tau/count), h*sin(i*tau/count)
            path.append((x+a*cos(tilt)-b*sin(tilt), y+b*cos(tilt)+a*sin(tilt)))
        self.plane(path, z, color)

    def star(self, x, y, r, z, color, points=5):
        path = []
        for i in range(points*2):
            a = i*pi/points
            b = r*(.46 if i%2 else 1.)
            path.append((x - sin(a)*b, y + cos(a)*b))
        self.plane(path, z, color)

    def mesh(self, parent, label, **props):
        data = bpy.data.meshes.new(label)
        data.from_pydata(self.points, [], self.faces)
        data.update()
        layer = data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
        for elem, c in zip(layer.data, self.colors):
            elem.color = c
        data.materials.append(material("彩绘"))
        obj = bpy.data.objects.new(label, data)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        obj.location = xyz(self.origin)
        for k, value in props.items():
            obj[k] = value
        return obj


def moon(paint, x, y, radius, z):
    # 内外两道弧首尾相接，月牙里面能看穿到夜空。
    a = -.28
    path = [(cos(t), sin(t)) for t in (a - i*1.34*pi/28 for i in range(29))]
    lo, hi = path[0], path[-1]
    for i in range(27, 0, -1):
        k = i/28
        path.append((lo[0]*(1-k) + hi[0]*k - 2.12*k*(1-k),
                     lo[1]*(1-k) + hi[1]*k - 1.88*k*(1-k)))
    paint.plane([(x + u*radius, y + v*radius) for u, v in reversed(path)], z, "ffe7a1")


def whale(p, x, y, r, layer=.0007):
    # 鲸鱼地毯、相框和电脑桌布共用这一幅小插画。左侧是头，右侧是尾鳍。
    def path(points, n, color):
        p.plane([(x + a*r, y + b*r) for a, b in points], (3+n)*layer, color)

    def dot(a, b, w, h, n, color, tilt=0):
        p.ellipse(x+a*r, y+b*r, w*r, h*r, layer*(3+n), color, tilt=tilt)

    outline = [(-.95, -.03), (-.91, -.17), (-.78, -.31), (-.60, -.397), (-.32, -.45),
               (-.04, -.441), (.18, -.396), (.42, -.306), (.62, -.183), (.8, .08), (.91, .07),
               (1.004, .114), (1.08, .237), (1.046, .282), (.912, .281), (.81, .215),
               (.79, .298), (.72, .37), (.615, .382), (.597, .31), (.637, .2),
               (.732, .119), (.58, .017), (.45, -.024), (.31, .032), (.08, .284),
               (-.145, .427), (-.343, .475), (-.551, .461), (-.75, .371), (-.88, .226), (-.934, .099)]
    path(outline, 0, "325890")
    path([(-.95, -.043), (-.906, -.169), (-.779, -.313), (-.598, -.396), (-.32, -.45),
          (-.04, -.438), (.186, -.393), (.437, -.295), (.635, -.148), (.781, .063),
          (.641, -.076), (.45, -.167), (.256, -.23), (.049, -.238), (-.196, -.2),
          (-.51, -.061), (-.763, -.026)], 1, "f4f5fe")
    dot(-.10, -.18, .185, .081, 2, "4473bd", -.51)
    dot(-.565, .066, .043, .046, 2, "192951")
    dot(-.598, .012, .077, .022, 2, "f8b4a6")
    dot(-.551, .08, .012, .014, 3, "fff9e8")
    dot(-.386, .63, .053, .115, 2, "679cdd", .64)
    dot(-.279, .641, .064, .131, 2, "72ace7", -.54)
    dot(-.206, .794, .041, .041, 2, "7ebbff")


def window_town(parent):
    random = Random(278)
    sky = Paint((0, 0, -1.78))
    # 雨后的远处还有街面反光，越靠近月亮，云边泛出的蓝白越浅。
    def cloud(x,y):
        k = min(1,max(0,(y-.31)/1.18))**.7
        glow = .86*exp(-((x-.397)**2+(y-1.037)**2)*14)
        glow *= (.9+.1*sin(17*y+3*cos(x*7)))
        return tuple(a*(1-k)+b*k+c*glow for a,b,c in
                     zip(rgba("568bde")[:3],rgba("0d1441")[:3],(.098,.134,.18)))+(1.,)
    for j in range(16):
        for i in range(24):
            corners = [(-2+(i+a)/6,-.18+(j+b)*.14) for a,b in ((0,0),(1,0),(1,1),(0,1))]
            sky.plane(corners,0,[cloud(*v) for v in corners])
    for i in range(80):
        sky.star(random.uniform(-1.26, 1.6), random.uniform(.72, 1.68),
                 random.uniform(.002, .015), .001, random.choice([MILK, "aabaff"]), 4)
    moon(sky, .382, 1.015, .097, .004)
    for layer, (base, color) in enumerate([(.703, "314d93"), (.594, "203c7d"), (.489, "132654")]):
        start = -1.85
        while start < 1.9:
            w = random.uniform(.105, .228)
            h = base + .104*sin(start*6+layer*3) + random.uniform(-.066, .062)
            z = .081 + layer*.088
            sky.rect(start, -.2, w+.002, h+.2, z, color)
            sky.plane([(start-.013, h-.004), (start+w+.013, h-.004),
                       (start+w*.52, h+random.uniform(.05, .154))], z+.003, color)
            if int(start*54)%3 == 0:
                sky.rect(start+.21*w,h,.033,.126,z+.001,color)
            for column in (.22, .57):
                for j in range(3):
                    if random.random() < .42:
                        tint = random.choice(["ffb45b", "ffdc88", "8ba1ca"])
                        sky.rect(start+column*w, h-.079-j*.068, .025, .034, z+.006, tint)
                        if j==0:
                            sky.rect(start+column*w+.011,h-.079,.003,.034,z+.007,color)
            start += w
    # 窗玻璃上几颗积水和短短的流痕停在原位，和窗外的动态雨线分开。
    for i in range(29):
        x,y = random.uniform(-1.06,1.06),random.uniform(.61,1.626)
        r = random.uniform(.0025,.008)
        sky.ellipse(x,y,r,r*1.28,.395,"5b77ad",10)
        sky.line(x-.45*r,y-.52*r,x+.2*r,y-.79*r,r*.57,.396,"c2d9fe")
        if i%3:
            sky.line(x,y,x+.005,y+8*r,r*.31,.394,"7390bc")
    sky.mesh(parent, "月色小镇", unlit=True)
    # 多一整段高度，在窗框外首尾接续；只需移动整个雨层，无逐滴计时器。
    rain = Paint((0, 0, -1.42))
    for _ in range(93):
        x = random.uniform(-1.3, 1.35)
        y = random.uniform(.525, 1.85)
        size = random.uniform(.034, .148)
        color = random.choice(["688ccb", "91add4", "536aa6"])
        for dy in (0, 1.325):
            rain.line(x, y+dy, x+.22*size, y+dy+size, .0022, 0, color)
    rain.mesh(parent, "Rain", unlit=True)



def curtain(back, sign):
    cloth = Paint((sign*1.01, .657, -1.238))
    pleats = 36
    knot = .291 if sign < 0 else .351
    knot_y = .657+1.061*knot

    def drape(u, v):
        width = .112 + .734*abs(v-knot)**1.47
        left = .116*(knot-v)
        wave = tau*u*3.58+.33*sin(7*u+4*v)
        hem = (.015*cos(wave)-.012*sin(3*u))*(1-v)**7
        return ((u-.5)*width+sign*left+.012*sin(6*u-4*v)*v,
                1.061*v+hem, .045*width*cos(wave)+.013*sin(pi*v))

    for i in range(pleats):
        tint = []
        for u in (i/pleats, (i+1)/pleats):
            k = .77 + .235*cos(tau*u*3.58+.24)
            tint.append(shade("7a9cde",k))
        for j in range(18):
            cloth.polygon([drape((i+x)/pleats, (j+y)/18) for x,y in ((0,0),(1,0),(1,1),(0,1))],
                          tint + tint[::-1])
    for i in range(pleats):
        for t,w,color in ((.009,.027,"466aa3"),(.047,.009,"d1bfb5"),(.979,.021,"5271ad")):
            cloth.polygon([Vector(drape((i+a)/pleats,t+w*b))+Vector((0,0,.0019))
                           for a,b in ((0,0),(1,0),(1,1),(0,1))],color)
    for i in range(16):
        x,y,z = drape(.18+.64*((i*3.75)%1), .045+.059*i)
        if abs(y-1.061*knot) > .065:
            cloth.star(x,y,min(.018, .006+.03*abs(y-1.061*knot)),z+.006,"ffe8ad",4)
    project_uv(cloth.mesh(back, "绣星窗帘"),"棉麻",(0,2),(.159,.21))
    block(back, "帘扣", (sign*1.01, knot_y, -1.231), (.141,.05,.048), "f6d9a4", .017)
    star = Paint((sign*1.01, knot_y, -1.197))
    star.star(0,0,.068,0,GOLD)
    star.star(0,0,.052,.001,"ffdd9b")
    star.line(-.031,-.04,-.043,-.115,.012,-.009,"f3d6a7")
    star.line(-.017,-.04,-.008,-.098,.01,-.009,"d5a273")
    star.mesh(back, "金星")


def paneling(parent, origin, right, width):
    panel = Paint(origin, right)
    count = round(width/.151)
    step = width/count
    for i in range(count):
        panel.rect(i*step,.042,step,.52,0,"aab3d4" if i%2 else "acb4d1")
        panel.rect(i*step,.042,.005,.52,.0009,"697ba8")
        panel.rect(i*step+.005,.042,.003,.52,.0009,"d0d1e3")
    for y, h, color in [(.001,.055,"788bb5"),(.055,.009,"c9ccdd"),(.524,.027,"7986ac"),
                        (.551,.024,"c9cde2"),(.575,.006,"e1dfef")]:
        panel.rect(0,y,width,h,.002,color)
    project_uv(panel.mesh(parent,"护墙板"),"木纹",(2,0 if right[0] else 1),(.855,.33))


def floorboards():
    floor = group("Floor")
    block(floor,"地台",(0,-.0615,.87),(4.4,.117,4.56),"3b3646")
    boards = Paint((0,-.0008,0),(1,0,0),(0,0,-1))
    random = Random(12)
    phases = []
    for row in range(30):
        y = -3.15+row*.152
        x = -2.2
        while x < 2.2:
            width = min(random.uniform(.81,1.55), 2.2-x)
            # 地脚处、床底与书桌下的接触暗部随顶点烘入木板。
            wood = random.choice(["805a50","7d5a51","87625a","765455","815b59","805752"])
            first = len(boards.points)
            def tone(u, v):
                d = min(2.1-abs(u), 1.29-v, 3+v)
                k = 1. - .44*exp(-max(0,d)*4.6)
                k *= 1.-.56*exp(-((u-1.43)/.79)**4-((v-.34)/1.025)**4)
                k *= 1.-.33*exp(-((u+.84)/.88)**4-((v-.94)/.395)**4)
                return tuple(c*k for c in rgba(wood)[:3])+(1.,)
            n = int(width*6)+1
            for i in range(n):
                u1,u2 = x+width*i/n,x+width*(i+1)/n
                points = [(u1,y),(u2,y),(u2,y+.152),(u1,y+.152)]
                boards.plane(points,0,[tone(*p) for p in points])
            boards.rect(x,y,width,.003,.0006,"473447")
            boards.rect(x,y+.003,width,.0017,.0006,"977062")
            boards.rect(x,y,.003,.152,.0007,"47394b")
            phases.extend([(random.random(),random.random())]*(len(boards.points)-first))
            x += width
    planks = boards.mesh(floor, "胡桃木地板")
    project_uv(planks,"木纹",(0,1))
    uv = planks.data.uv_layers.active
    for loop in planks.data.loops:
        du,dv = phases[loop.vertex_index]
        uv.data[loop.index].uv += Vector((du,dv))
    rug = group("Rug")
    round_piece(rug,"地毯",(-.136,.00061,.646),.863,.00122,"497bc3",count=96)
    # 浅角度下也要留足深度间隔。最上面一针约 6 毫米，几何和脚底仍贴合。
    sea = Paint((-.136,.0017,.646),(1,0,0),(0,0,-1))
    sea.ellipse(0,0,.836,.836,0,"accbed",count=96)
    sea.ellipse(0,0,.789,.789,.00055,"b0cfed",count=96)
    # 拉绒上的两道潮水，顺着圆边收针，右上留白让行走时的鞋尖容易分辨。
    def swell(level, amplitude, z, color):
        path = []
        r = .781
        for i in range(97):
            x = i*r/48-r
            b = sqrt(max(0,r*r-x*x))
            h = level*b+amplitude*sin(17*x+.6)+.034*cos(7*x)
            path.append((x, min(b,max(-b,h))))
        for i in range(1,64):
            path.append((r*cos(pi*i/64),-r*sin(pi*i/64)))
        sea.plane(path[::-1],z,color)
    swell(-.51,.045,.00108,"89afde")
    swell(-.715,.053,.00152,"678fca")
    for i in range(110):
        a = i*tau/110
        b = a+.032
        sea.line(.811*cos(a),.811*sin(a),.811*cos(b),.811*sin(b),.009,.00105,"e9e1ce")
    for x,y,r in ((.33,-.454,.023),(.274,-.409,.012),(-.44,-.38,.018),
                  (.423,.297,.042),(-.424,.342,.036),(-.36,.301,.017)):
        sea.ellipse(x,y,r,r,.00195,"d5ecfb",count=12)
    for i in range(14):
        a = i*tau/14
        x, y = .687*cos(a),.687*sin(a)
        if i%2:
            sea.star(x,y,.035,.00195,"e3eafc",4)
        else:
            sea.ellipse(x,y,.022,.022,.00195,"78a3dd",count=12)
    whale(sea,-.055,-.058,.534,layer=.00078)
    project_uv(sea.mesh(rug,"鲸鱼地毯"),"圈绒",(0,1),(.317,.317))


def architecture():
    wall, trim = "334873", "b1bde0"
    floorboards()
    back = group("Back")
    # 墙体实际预留窗洞，移动机位时能看到窗棂厚度。
    for x, w in [(-1.665,1.07),(1.665,1.07)]:
        block(back,"窗间墙",(x,1.62,-1.34),(w,3.24,.1),wall)
    for y, h in [(.295,.59),(2.455,1.57)]:
        block(back,"窗下墙" if y<1 else "过梁",(0,y,-1.34),(2.26,h,.1),wall)
    paneling(back,(-2.1,0,-1.288),(1,0,0),4.2)
    window_town(back)
    block(back,"窗台",(0,.594,-1.29),(2.36,.045,.18),trim,.008)
    for i in range(5):
        block(back,"窗柱",((i-2)*.56,1.13,-1.33),(.027,1.1,.055),"889bc3",.003)
    for y in (.955,1.325,1.67):
        block(back,"窗棂",(0,y,-1.33),(2.25,.025,.05),"889bc3",.003)
    block(back,"窗帘杆",(0,1.728,-1.237),(2.44,.022,.022),EDGE,.005)
    for sign,name in [(-1,"West"),(1,"East")]:
        curtain(back,sign)
        side = group(name)
        block(side,"侧墙",(sign*2.15,1.62,.92),(.1,3.24,4.42),wall)
        paneling(side,(sign*2.097,0,-1.29 if sign==1 else 3.13),(0,0,sign),4.42)
    door = group("Door")
    door.parent = bpy.data.objects["East"]
    block(door,"门框",(2.074,.89,1.43),(.05,1.78,.884),"543e46",.015)
    block(door,"门",(2.045,.855,1.43),(.032,1.71,.765),"7b544d",.008)
    for y,h in [(.4,.57),(1.233,.75)]:
        block(door,"门芯",(2.029,y,1.43),(.027,h,.594),WOOD,.01)
    round_piece(door,"门把手",(1.996,.796,1.15),.039,.073,GOLD,bevel=.007).rotation_euler.y = pi/2
    front = group("Front")
    block(front,"前墙",(0,1.62,2.786),(4.2,3.24,.1),wall)
    paneling(front,(2.1,0,2.732),(-1,0,0),4.2)
    return back, front


def device(parent, filename, targets, width, center, turn):
    # 只读已有的 Tripo 精修件。小屋里的设备比桌边更小，按部件做第二次减面，
    # 保留铰链的原点、键帽分色和手机摄像头。工程与挂件都内嵌处理后的几何。
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.import_scene.gltf(filepath=str(PROPS / filename), import_shading="NORMALS")
    meshes = [obj for obj in bpy.context.selected_objects if obj.type == "MESH"]
    if {obj.name for obj in meshes} != set(targets):
        raise ValueError(f"道具结构变化，请重新核对 {filename}")
    for obj in meshes:
        obj.data.transform(obj.matrix_world)
        obj.parent = None
        obj.matrix_world.identity()
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new("小屋道具减面", "DECIMATE")
        mod.ratio = min(1., targets[obj.name]/len(obj.data.polygons))
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        print(f"{filename} · {obj.name} {len(obj.data.polygons)} 个三角面")
    points = [turn @ v.co for obj in meshes for v in obj.data.vertices]
    scale = width/(max(p.x for p in points)-min(p.x for p in points))
    location = xyz(center)
    location.z -= min(p.z for p in points)*scale
    for obj in meshes:
        obj.parent = parent
        obj.location = location
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = turn.to_quaternion()
        obj.scale = (scale,)*3
    return location, scale


# 槽位只接受经过精修、归正方向的本地单件，不在重建时联网寻找原稿。
# 每项为命令行开关、底面中心、可用空间。布偶朝 +Z，矮柜正面向 -Z。
SLOTS = {
    "Plush": ("--plush",(-1.78,1.153,-1.054),(.43,.222,.216)),
    "LowCabinet": ("--low-cabinet",(-.428,0,2.487),(2.054,.474,.475)),
    "Monstera": ("--monstera",(-1.796,0,.59),(.63,.816,.63)),
}


def arguments():
    parser = ArgumentParser(description="离线生成小屋的独立副本。默认在 out/room3d 下新建目录。")
    parser.add_argument("--original", action="store_true", help="使用原生造型做对比，忽略道具替换选项")
    parser.add_argument("--output-dir", type=Path, help="指定尚不存在的输出目录，已有目录会被拒绝")
    for name,(option,_,_) in SLOTS.items():
        baked = PROPS / f"room-{option[2:]}.glb"
        parser.add_argument(option, dest=name, type=Path, default=baked if baked.is_file() else None)
    supplied = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    # 在启动建模前独占一个新目录，绝不复用之前的工程或对比结果。
    if supplied.output_dir is None:
        parent = Path.cwd() / "out/room3d"
        parent.mkdir(parents=True, exist_ok=True)
        prefix = "original-" if supplied.original else "rebuild-"
        supplied.output_dir = Path(mkdtemp(prefix=prefix, dir=parent))
    else:
        supplied.output_dir = supplied.output_dir.absolute()
        try:
            supplied.output_dir.mkdir(mode=0o700, parents=True, exist_ok=False)
        except FileExistsError:
            parser.error(f"输出位置已存在，未覆盖任何文件。请另选新目录（{supplied.output_dir}）")
    print(f"本次小屋副本写入 {supplied.output_dir}", flush=True)
    return supplied


def dress_room(supplied):
    if supplied.original:
        return
    for name,(_,center,size) in SLOTS.items():
        path = getattr(supplied,name)
        if path is None:
            continue
        with path.open("rb") as f:
            header = f.read(20)
            if header[:4] != b"glTF" or header[16:] != b"JSON":
                raise ValueError(f"{name} 需要独立 GLB 模型")
            meta = json.loads(f.read(int.from_bytes(header[12:16],"little")))
        if any("uri" in o for key in ("buffers","images") for o in meta.get(key,[])):
            raise ValueError(f"{name} 不应依赖外部文件")
        slot = bpy.data.objects[name]
        bpy.ops.object.select_all(action="DESELECT")
        bpy.ops.import_scene.gltf(filepath=str(path), import_shading="NORMALS")
        selected = list(bpy.context.selected_objects)
        pieces = [obj for obj in selected if obj.type == "MESH"]
        points = [obj.matrix_world @ v.co for obj in pieces for v in obj.data.vertices]
        lo = Vector([min(p[i] for p in points) for i in range(3)])
        hi = Vector([max(p[i] for p in points) for i in range(3)])
        extent = hi-lo
        if min(extent) < .00001:
            raise ValueError(f"{name} 需要三维尺寸完整的模型")
        # 矮柜的顶面必须接住两盆植物，其他物件等比缩放。
        factors = [v/s for v,s in zip((size[0],size[2],size[1]),extent)]
        if name != "LowCabinet":
            factors = [min(factors)]*3
        bottom = (lo+hi)*.5
        bottom.z = lo.z
        fit = Matrix.Translation(xyz(center)) @ Matrix.Diagonal(Vector(factors+[1])) @ Matrix.Translation(-bottom)
        for old in slot.children:
            old.hide_viewport = old.hide_render = True
        for obj in selected:
            if obj.parent is None:
                obj.parent = slot
                obj.matrix_world = fit @ obj.matrix_world
        # 自选替换件保留本身的外观。内置精修件仍以原始分色为底，并共用表面纹样。
        if path == PROPS / f"room-{SLOTS[name][0][2:]}.glb":
            bpy.context.view_layer.update()
            for obj in pieces:
                if name == "Monstera":
                    dress_monstera(obj)
                elif name == "LowCabinet" and int(obj.name.rsplit("_",1)[-1]) < 25:
                    project_uv(obj,"木纹",offset=(.13,.28))
                elif name == "Plush":
                    project_uv(obj,"圈绒",(0,2),(.137,.137))
        slot["source"] = path.name
        print(f"{name} 使用 {path.name}，{len(pieces)} 个网格")


def lampshade(lamp):
    # 梳成细褶的浅米亚麻，铜边与顶端保留少量针脚收紧的弧度。
    cloth = Cloth()
    def pleat(u,v):
        line = .5+.5*cos(24*u*tau)
        radius = .125-.049*v+.0045*sin(v*pi)+.003*line
        k = .55+.45*line-.12*abs(2*v-1)**8
        return (radius*cos(u*tau),.167*(v-.5),radius*sin(u*tau)),shade("fff1d0",k),(u*7,v*1.61)
    cloth.grid(96,6,pleat,flip=True)
    def lining(u,v):
        r = .079*(1.-.998*v)
        return (r*cos(u*tau),.0835,r*sin(u*tau)),"cdae87",(u*3,v)
    cloth.grid(48,1,lining,flip=True)
    shade_obj = cloth.mesh(lamp,"Shade","棉麻",(-1.34,.71,-1.14))
    # 灯罩单独开关自发光。与其他织物共用底纹，但不共用材质实例。
    shade_obj.data.materials[0] = shade_obj.data.materials[0].copy()
    shade_obj.data.materials[0].name = "亚麻灯罩"


def seat_pad(stool):
    # 保持坐面最高点 0.20 米，前缘缝线和两道浅压痕跟凳子一起移动。
    pad = Cloth()
    def top(u,v):
        a,b = 2*u-1, 2*v-1
        edge = (1-a**6)*(1-b**6)
        dent = exp(-((abs(a)-.37)**2*67+b*b*28))
        y = .188+.012*edge-.005*dent
        return (.242*a,y,.121*b),shade("759ce0",.75+.25*edge-.3*dent),(u*2.,v)
    pad.grid(24,12,top,flip=True)
    for sign in (-1,1):
        for sideways in (True,False):
            def rim(u,v):
                half = (v-.5)*pi
                k = .69-.27*exp(-((v-.5)*10)**2)+.3*v
                r = .012*cos(half)
                x = (.242+r)*sign if sideways else (.242+r)*(2*u-1)
                z = (.121+r)*(2*u-1) if sideways else (.121+r)*sign
                return (x,.172+.016*sin(half),z),shade("6797dd",k),(4*u,.414*v)
            pad.grid(8,8,rim)
    pad.mesh(stool,"坐垫","棉麻",(-.80,0,-.615))


def desk():
    table = group("Desk",action="desk")
    block(table,"书桌",(-.8,.393,-1.015),(1.36,.024,.47),"b17e61",.008)
    for x in (-1.425,-.175):
        for z in (-.842,-1.19):
            block(table,"桌腿",(x,.1905,z),(.058,.381,.058),WOOD,.01)
            round_piece(table,"铜套",(x,.04,z),.039,.022,"d39d63",count=8)
    drawer = group("Drawer",action="desk")
    block(drawer,"抽屉",(-1.232,.3175,-.99),(.305,.127,.405),WOOD,.011)
    block(drawer,"抽屉饰面",(-1.232,.318,-.786),(.272,.093,.023),EDGE,.007)
    round_piece(drawer,"拉手",(-1.232,.314,-.766),.021,.041,GOLD,bevel=.004).rotation_euler.x = pi/2
    stool = group("Chair")
    seat_pad(stool)
    block(stool,"椅座",(-.80,.147,-.615),(.46,.028,.22),EDGE,.008)
    for x in (-.995,-.605):
        for z in (-.537,-.693):
            round_piece(stool,"凳脚",(x,.076,z),.019,.152,WOOD,top=.024,bevel=.004,count=12)
    lamp = group("Lamp",action="lamp")
    round_piece(lamp,"底座",(-1.34,.419,-1.14),.088,.028,WOOD,bevel=.008)
    round_piece(lamp,"灯柱",(-1.34,.542,-1.14),.015,.24,GOLD)
    lampshade(lamp)
    for radius,y in ((.13,.631),(.084,.789)):
        round_piece(lamp,"铜边",(-1.34,y,-1.14),radius,.008,GOLD,bevel=.001,count=48)
    laptop = group("Laptop",action="laptop",source="tripo/props/laptop.glb")
    hinge,scale = device(laptop,"laptop.glb",{"Deck":4150,"Lid":2870},
                         .303,(-.321,.405,-1.162),Matrix.Rotation(pi,3,"Z"))
    # 显示内容在原屏框以内。屏盖绕铰链向后倾斜，贴图面沿用屏幕倾角。
    panel = (hinge.x,hinge.z+.563*scale,-hinge.y-(.159*.563-.063)*scale)
    screen = Paint(panel,(1,0,0),(0,cos(.158),-sin(.158)))
    screen.rect(-.117,-.052,.234,.104,0,[rgba("f3a980")]*2+[rgba("3958b4")]*2)
    whale(screen,-.004,-.008,.056)
    screen.mesh(laptop,"桌面鲸鱼",unlit=True)



def plant(parent, x, y, z, size=1, trailing=0):
    # 同一组小陶盆，口沿内收、足底留出陶土本色。高度和种植中心保留原值。
    clay, leaves = Cloth(), Cloth()
    profile = [(.046,0.,"b37649"),(.049,.008,"dfaa7f"),(.052,.014,"fff0da"),
               (.079,.053,"eed1ae"),(.082,.092,"fff1d5"),(.078,.106,"fbe8d6"),
               (.078,.112,"6199aa"),(.081,.119,"38759a"),(.082,.125,"f5e0b7"),
               (.079,.13,"ebc594"),(.07,.13,"c18a6e"),(.066,.117,"8b5f59"),(.001,.119,"473131")]
    def pot(u,v):
        radius,h,color = profile[round(v*(len(profile)-1))]
        a = u*tau
        return Vector((radius*cos(a),h,radius*sin(a)))*size, color, (u*2,v*.71)
    clay.grid(22,len(profile)-1,pot,flip=True)
    clay.mesh(parent,"陶盆","釉陶",(x,y,z))
    def stem(p,q,r):
        # 两组三角带交叉，茎梗随叶柄起伏，在侧面看仍有厚度。
        for normal in (Vector((1,0,0)),Vector((0,0,1))):
            def branch(u,v):
                return (p.lerp(q,v)+normal*r*(2*u-1))*size,"577549",(.5,.5+v*.45)
            leaves.grid(1,1,branch)
    def blade(base,tip,across,width,tint):
        axis = tip-base
        cross = axis.cross(across).normalized()
        if cross.y < -.02 or (abs(cross.y) <= .02 and cross.z < 0):
            cross = -cross
        def leaf(u,v):
            a = 2*u-1
            heart = (sin(pi*v)**.56*.995+.005)*(1.16-.43*v)
            p = base+axis*(v-.12*abs(a)*heart*(1-v))+across*(width*heart*a)
            p += cross*width*(.44*sin(pi*v)-.33*a*a*heart+.097*abs(a)-.09*v*v)
            return p*size,shade(tint,.72+.36*sin(pi*v)+.14*v+.087*a),(u,v)
        leaves.grid(4,7,leaf)
    phase = x*4.27+z*3
    for i in range(10):
        angle = phase+i*2.4
        reach = Vector((cos(angle),0,sin(angle)))
        up = Vector((0,1,0))
        left = Vector((-sin(angle),0,cos(angle)))
        base = reach*(.039-.002*i)+up*(.183+.0135*i)
        tip = base+reach*(.107-.003*i)+up*(-.067+.0114*i+.019*sin(3.4*i))
        stem(Vector((0,.118,0)),base,.004)
        blade(base,tip,left,.054+.008*cos(i*3),["71ac64","8ebd67","469869","afce71"][i%4])
    # 一枝从柜顶探出再向下生长，走在侧板边，给布偶的脸和书脊留空。
    if trailing:
        reach = .173 if y>1 else -.276
        p = Vector((0,.129,0))
        for i in range(12 if y>1 else 8):
            d = max(0,i-2)
            q = Vector((-.14*min(1,(i+1)/3)+.032*cos(i*.95),
                        .172-d*.068-.044*sin(1.3*i)**2,
                        reach*min(1,(i+1)/3)+.018*sin(d*.81)))
            stem(p,q,.005)
            direction = (-1 if i%2 else 1)
            tip = q+Vector((direction*(.058+.03*cos(i)), -.084,(.027*sin(i*2)+.025)*(1 if y>1 else -1)))
            across = Vector((.86,direction*.53,.22)).normalized()
            blade(q,tip,across,.045+.007*cos(i*3),["86af54","5cab7c","619456"][i%3])
            p = q
    leaves.mesh(parent,"绿萝","叶脉",(x,y,z))


def dress_monstera(obj):
    # 只给原版精修件展叶脉，五片叶的主脉在模型局部坐标下测量。
    # 盆与土面在图上取固定的浅色点，避免把叶脉投到陶盆。
    veins = [
        ((-.10,.832,.11),(-.145,.575,.451),(.99,.18,.10),.207),
        ((.042,.961,-.067),(.292,.654,.137),(.35,-.51,-.78),.235),
        ((-.095,.504,.082),(-.083,.232,.319),(.99,.12,.12),.19),
        ((.122,.658,-.24),(.39,.399,-.169),(.33,.35,-.93),.182),
        ((-.039,.398,.013),(.195,.256,.001),(.19,.54,.84),.144),
    ]
    mesh = obj.data
    coords = [Vector((v.co.x,v.co.z,-v.co.y)) for v in mesh.vertices]
    uv = mesh.uv_layers.new()
    for f in mesh.polygons:
        x,h,z = f.center.x, f.center.z, -f.center.y
        if h < .244 or (-.082<x<.066 and -.156<z<.035 and h<.411):
            for j in f.loop_indices:
                uv.data[j].uv = (.5,.62)
            continue
        if h>.56 and z>.105+.28*x:
            slot = 0
        elif h>.63 and z>-.158:
            slot = 1
        elif z>.061:
            slot = 2
        elif z<-.138:
            slot = 3
        else:
            slot = 4
        a,b,c,w = veins[slot]
        p,d,t = Vector(a),Vector(b)-Vector(a),Vector(c).normalized()
        for j in f.loop_indices:
            delta = coords[mesh.loops[j].vertex_index]-p
            u,v = .5+.5*delta.dot(t)/w,delta.dot(d)/d.length_squared
            uv.data[j].uv = (min(.98,max(.02,u)),min(.98,max(.02,v)))
    colors = mesh.color_attributes.active_color
    # 导入器可能把颜色放在面角。共享顶点的每个角必须取相同的高度。
    for i,color in enumerate(colors.data):
        vertex = coords[mesh.loops[i].vertex_index if colors.domain == "CORNER" else i]
        if vertex.y > .247:
            r,g,b,_ = color.color
            color.color = (min(1,r*1.28+.055),min(1,g*1.4+.052),min(1,b*1.14),1.)
    mesh.materials[0] = surface("叶脉","彩绘")


def shelf():
    case = group("Bookshelf")
    x, z = -1.78,-1.084
    block(case,"书柜背板",(x,.752,z-.158),(.58,1.495,.03),DARK,.008)
    for side in [-1,1]:
        block(case,"书柜侧板",(x+.27*side,.752,z),(.042,1.495,.314),WOOD,.011)
    for i in range(5):
        block(case,"层板",(x,.07+.355*i,z),(.583,.036,.317),WOOD,.005)
    for i in [-1,1]:
        block(case,"布盒",(x+.123*i,.231,z),(.224,.275,.266),("816158" if i==1 else "486ca4"),.018)
        block(case,"提手",(x+.123*i,.286,z+.134),(.067,.032,.009),DARK,.004)
    covers = ["8caff1","42649e","b66a59","435982","648a93","73465c","d3a56e"]
    spines = Paint((x,.80,z+.138))
    for i in range(7):
        h=.168+((i*29)%7)*.019
        sx=-.20+i*.068
        block(case,"海洋图鉴",(x+sx,.80+h/2,z+.021),(.062,h,.231),covers[i],.003)
        spines.rect(sx-.026,h-.063,.052,.028,0,"f7d6ac")
        spines.rect(sx-.026,.027,.052,.007,0,"dcb773")
        spines.rect(sx-.025,.039,.05,.002,0,"efd1a2")
        spines.line(sx-.014,h-.048,sx+.012,h-.048,.004,.0007,"88614e")
        if i in (0,4):
            spines.star(sx,.079,.014,.0009,"f6dba0",4)
        if i in (2,5):
            spines.plane([(sx-.017,h+.003),(sx-.018,h-.052),(sx-.008,h-.043),
                          (sx-.001,h-.056),(sx-.002,h+.003)],.002,"b24235" if i==5 else "dfaa45")
    spines.mesh(case,"书脊")
    for y, scale, dx, dz in [(1.508,1.18,-.04,.041),(.443,.69,-.15,.03)]:
        plant(case,x+dx,y,z+dz,scale,trailing=y>1)
    round_piece(case,"灯塔",(x+.131,.54,z+.042),.057,.193,"ddd2b4",top=.034)
    round_piece(case,"小灯室",(x+.131,.665,z+.042),.033,.066,"e8ae61",count=10)
    round_piece(case,"塔顶",(x+.131,.728,z+.042),.058,.064,NAVY,top=.003,count=10)
    plush = group("Plush")
    plush.parent = case
    oval(plush,"小鲸鱼靠垫",(x,1.267,z+.03),(.174,.107,.114),SKY)
    for sign in [-1,1]:
        oval(plush,"眼睛",(x+.057*sign,1.257,z+.139),(.012,.012,.009),"162949",10)
        oval(plush,"鳍",(x+.163*sign,1.235,z+.03),(.061,.02,.051),SKY,10)
    oval(plush,"小鲸鱼肚皮",(x,1.21,z+.074),(.118,.054,.078),MILK)
    plant(group("Monstera"),-1.796,0,.59,2.21)


def pictures(front):
    for name,x,z,side,y,w,subject in [
        ("West",-2.078,.32,-1,1.09,.816,"whale"),
        ("West",-2.078,1.16,-1,1.31,.484,"moon"),
        ("West",-2.078,1.9,-1,1.02,.534,"stars"),
        ("East",2.078,-.598,1,1.215,.762,"whale"),
        ("East",2.078,.31,1,1.05,.474,"stars"),
    ]:
        group_obj = bpy.data.objects[name]
        block(group_obj,"相框",(x,y,z),(.045,w*.844,w),WOOD,.012)
        painting = Paint((x-.024*side,y,z),(0,0,side))
        painting.rect(-.458*w,-.38*w,.916*w,.761*w,0,MILK)
        for sign in (-1,1):
            painting.line(0,.557*w,sign*.337*w,.421*w,.008,-.024,"b68758")
        painting.ellipse(0,.55*w,.019,.02,-.022,"dfad65",14)
        painting.rect(-.392*w,-.312*w,.784*w,.623*w,.001,
                      [rgba("6592bd")]*2+[rgba("213f70")]*2)
        for a,b,r in [(-.32,-.173,.011),(.294,.16,.016),(.165,.194,.007),(-.26,.225,.014)]:
            painting.star(a*w,b*w,r*w,.0015,"f9dab4",4)
        if subject=="whale":
            # 从画本上延续到相框的鲸鱼，白色飞沫和波纹沿着底边绘在纸上。
            for j in range(3):
                height = -.251+.03*j
                for i in range(18):
                    a,b = i*.041-.369,(i+1)*.041-.369
                    painting.line(a*w,(height+.012*cos(26*a+j))*w,b*w,
                                  (height+.012*cos(26*b+j))*w,.004*w,.0016,"a0cbdf")
            whale(painting,-.016*w,-.014*w,w*.335)
        elif subject=="stars":
            for a,b,r in [(-.17,.104,.127),(.139,.02,.081),(-.019,-.16,.071),(.19,.21,.062)]:
                painting.star(a*w,b*w,r*w,.003,GOLD)
        else:
            moon(painting,0,0,.229*w,.003)
        painting.mesh(group_obj,"晚安画")
    # 门口一侧在反打时才入画，留一排暖灯和软垫，保持人物轮廓清晰。
    garland = Paint((0,0,2.715),(-1,0,0))
    for i in range(24):
        x = -2.1+i*.175
        a,b = 1.56+.14*cos(i*pi/6),1.56+.14*cos((i+1)*pi/6)
        garland.line(x,a,x+.175,b,.01,0,DARK)
        garland.ellipse(x,a,.021,.031,.002,"ffcb7b",12)
        if i%3==1:
            garland.line(x,a,x,a-.113,.005,.002,"c89469")
            garland.star(x,a-.157,.062,.003,"fff3b8")
    garland.mesh(front,"灯串",unlit=True)
    cabinet = group("LowCabinet")
    cabinet.parent = front
    block(cabinet,"窗对面的矮柜",(-.428,.237,2.487),(2.054,.474,.475),WOOD,.029)
    top = SLOTS["LowCabinet"][2][1]
    plant(front,-1.065,top,2.435,1.42)
    plant(front,.35,top,2.48,.944,trailing=True)


def headboard(bed):
    # 一体弧顶取代相交的方板与球体，侧面和压条都留出真正的厚度。
    panel = Cloth()
    def height(x):
        return .71+.163*cos(.5*pi*x/.54)**2
    def face(u,v):
        x = (u-.5)*1.089
        return (x,.12+(height(x)-.12)*v,.027),shade("835448",.64+.36*v), (x*1.17,v*2.)
    panel.grid(32,4,face)
    def edge(u,v):
        x = (u-.5)*1.089
        angle = -pi*.65+v*pi*1.2
        return (x,height(x)-.021+.032*sin(angle),.009+.036*cos(angle)),shade("ad7455",.86+.15*v), (x,v*.26)
    panel.grid(32,7,edge)
    def rear(u,v):
        p,_,uv = face(u,v)
        return (*p[:2],-.027),"764539",uv
    panel.grid(32,2,rear,flip=True)
    panel.mesh(bed,"弧形床头","木纹",(1.42,0,-1.175))


def pillows(bed):
    plain, checked = Cloth(), Cloth()
    def pillow(surface, center, w, h, depth, lean, turn, seed, color, repeat):
        # 两面沿周边收口。布套四角不鼓起，棉芯在中部下陷，针脚处有细短放射褶。
        def skin(a,b,side):
            u,v = 2*a-1, 2*b-1
            fullness = max(0,(1-u*u)*(1-v*v))**.52
            fold = (.31*cos(20*u+4*v+seed)*v**4*(1-u*u)
                    +.38*cos(13*v+2*u-seed)*u**4*(1-v*v))
            dent = .39*exp(-((u+.12*sin(seed))**2+v*v)*11)
            rim = (1-fullness)**3
            x = u*w*(.985-.066*(1-v*v)-.044*abs(u*v)**7)
            y = v*h*(1.-.105*(1-u*u)-.054*abs(u*v)**7)+.015*sin(seed+5*u)*rim
            z = side*depth*(.022+fullness*(1.-dent+fold)) + .012*rim*sin(7*u+v*4+seed)
            p = (center[0]+x*cos(turn)-y*sin(turn),
                 center[1]+x*sin(turn)+y*cos(turn), center[2]-lean*y+.045*seed*x+z)
            # 靠枕压在大枕头上，压痕下方和外侧的暗边比上方稍宽。
            contact = 1.
            if seed == 0:
                contact -= .48*exp(-((abs(u+.02)-.36)/.39)**6-((v+.15)/.935)**4)
            elif seed < 0:
                contact -= .45*exp(-((u-.45)**2*2.4+(v+.05)**2*2.74))
            if seed:
                contact -= .28*exp(-((u-.94*(1 if seed>0 else -1))/.19)**2-(v/.81)**4)
            k = contact*(1.09-.33*rim-.72*dent+fold)*(.86+.17*v)
            return p, shade(color,k), (x/repeat,y/repeat)
        for side in (-1,1):
            surface.grid(22,14,lambda a,b: skin(a,b,side),flip=side<0)
        for edge in (lambda t:(0,t),lambda t:(1,t),lambda t:(t,0),lambda t:(t,1)):
            def cord(u,v):
                p,tint,uv = skin(*edge(u),1-2*v)
                p = Vector(p)
                normal = Vector((edge(u)[0]-.5,edge(u)[1]-.5,0)).normalized()
                p += normal*(.0048*sin(v*pi))
                p.z += .003*cos(v*pi)
                return p,"e0bda4" if seed==0 else "304f84",uv
            plain.grid(18,3,cord)
            # 绗线在面料内侧顺着鼓度压出折痕，细小针眼只占一层，不叠加贴片。
            if seed:
                def seam(u,v):
                    a,b = edge(u)
                    inset = .024+.009*v
                    p,_,uv = skin(inset+a*(1-2*inset),inset+b*(1-2*inset),1)
                    return (p[0],p[1],p[2]+.0045),"b8cde1",uv
                plain.grid(24,1,seam)
    pillow(plain,(1.422,.503,-.979),.574,.204,.155,.32,.038,0,"fff0d8",.302)
    pillow(checked,(1.211,.511,-.849),.211,.193,.11,.34,.186,1,"a0c4ef",.094)
    pillow(checked,(1.574,.519,-.837),.201,.217,.114,.4,-.136,-2,"829de2",.099)
    plain.mesh(bed,"枕头","棉麻")
    checked.mesh(bed,"抱枕","格绒")
    star = Cloth()
    for side in (-1,1):
        def puff(u,v):
            a,r = u*tau+.22, sin(v*pi*.5)
            point = .113-.033*cos(5*(a-.22))+.009*cos(10*(a-.22))
            x,y = r*point*sin(a), -r*point*cos(a)
            d = .073*cos(v*pi*.5)*(1-.114*sin(a*10)*r*r)
            return (x,y,side*d-.35*y), shade("ffd07a",1.12-.41*r**4), (x*4,y*4)
        star.grid(50,7,puff,flip=side>0)
    star.mesh(bed,"星星抱枕","棉麻",(1.661,.511,-.728))


def blanket(bed):
    quilt, piping = Cloth(), Cloth()

    def fall(length, edge):
        # 绕过床垫圆角以后按布长下垂。余量纵向落在床尾，侧边落到床架上。
        beyond = max(0.,length-edge)
        angle = min(pi/2,beyond/.105)
        return min(length,edge)+.105*sin(angle)+.105*max(0,beyond-.165), (
            .105*(1-cos(angle))+max(0,beyond-.165))

    def duvet(u,v):
        side = (u-.5)*1.613
        front = 1.438*v
        x,drop = fall(abs(side),.496)
        z,end = fall(front,1.081)
        x *= -1 if side < 0 else 1
        z -= .645
        diagonal = exp(-((side+.42-.12*sin(3.1*front))/.088)**2)
        dart = exp(-((front-.374-.44*side)/.076)**2)
        ridge = sin(10.7*side+3*front)+.56*cos(17.6*front-1.63*side)
        creases = .0085*ridge+.004*sin(32*side+9*front)-.022*diagonal-.021*dart
        creases += .018*exp(-((side-.28)/.26)**2-((front-.287)/.36)**2)
        # 从翻边向下垂的纵褶到边缘逐渐加深，左侧角比右边稍长。
        x += min(drop*7.,1.)*(.014*sin(front*15+.5)+.009*cos(24*front)+.046*side)
        z += .031*cos(6*side-.77)*(1.-v)+end*(.104*cos(16*side)-.038*sin(36*side))
        y = .408+creases-sqrt(drop**2+end**2)+.168*drop*side+.052*end*sin(side*15)
        k = 1.+4.5*creases-.57*drop-.69*end-.14*exp(-11*v)
        return Vector((x,y,z)),k

    def shell(u,v):
        p,k = duvet(u,v)
        return p,shade("81a7e5",k), (u*5.84+.07,v*5.215+.14)
    quilt.grid(42,40,shell,flip=True)
    center = (1.42,0,0)
    quilt.mesh(bed,"格纹被面","格绒",center)
    # 一道翻折压在被子上，弧口收回到床单。缝线跟随褶皱，避免漂在被面之外。
    def fold(u,t):
        turn = t*pi
        p,k = duvet(u,.052+.06*cos(turn))
        p.y += .003+.045*sin(turn)+.007*cos(7*u+1)*sin(turn)
        p.z += .011*sin(u*11+.47)
        return p,shade("4869a3",k*(.92+.08*sin(turn))), (u*6,t*.8)
    piping.grid(42,8,fold)
    def under(u,v):
        p,k = duvet(u,0)
        p.z -= .016*sin(v*pi)
        p.y += (.309-p.y)*v
        return p,shade("34456e",k), (u*5,v*.5)
    piping.grid(42,3,under)
    # 奶油色的脚毯沿被面贴合，留两道锁边和高低略有不同的短流苏。
    def scarf(u,t):
        p,k = duvet(u,.685+.242*t)
        phase = 11*u+3*t
        d = .0065+.006*(.5+.5*cos(phase))
        p.y += d*(1-t)
        p.z += d*t
        p.x += (u-.5)*d*2*abs(2*u-1)**6
        return p,shade("fbdfbf",k), (u*7,t*1.565)
    piping.grid(42,14,scarf,flip=True)
    for stripe, width, color in ((.022,.067,"e3baa0"),(.81,.026,"d39e83"),(.865,.038,"ecc8a8"),(.956,.044,"fce7d1")):
        def bound(u,v):
            p,_,uv = scarf(u,stripe+v*width)
            p.y += .003*(1-stripe)
            p.z += .003*stripe
            return p,color,uv
        piping.grid(42,1,bound,flip=True)
    random = Random(962)
    for j in range(65):
        length = random.uniform(.028,.058)
        lean = random.uniform(-.011,.011)
        def tassel(a,t):
            u = .105+.79*(j+.115+.77*a)/65
            p,_,uv = scarf(u,1.)
            p += Vector((t*lean,-t*length,.005*t+.003*sin(t*pi)))
            return p,shade("fbdcba",(.86+.12*sin(a*pi))*(1.-.23*t)),uv
        piping.grid(2,2,tassel,flip=True)
    # 顺着悬垂边卷入一圈暗蓝滚边。先包住侧边，再沿脚端走一圈。
    for i in (-1,1,0):
        def border(u,v):
            a,b = ((i+1)/2,u) if i else (u,1.)
            p,k = duvet(a,b)
            angle = v*pi
            p.y += .006-.011*sin(angle)
            p.x -= .012*i*(1.-cos(angle))
            if i==0:
                p.z -= .012*(1.-cos(angle))
            return p,shade("4468a2",k),(u*6,v*.125)
        piping.grid(42,3,border)
    piping.mesh(bed,"翻边与流苏","棉麻",center)


def mobile(bed):
    x,y,z = 1.491,1.749,-.902
    bpy.ops.mesh.primitive_torus_add(major_radius=.243,minor_radius=.0065,major_segments=36,minor_segments=5)
    part(bed,"床铃",(x,y,z),"cc9457",0)
    for i in range(6):
        a = tau*i/6
        u,v = x+.243*cos(a), z+.243*sin(a)
        h = y - .17 - .082*(i%2)
        if i%2:
            stick(bed,"顶绳",(x,2.087,z),(u,y,v),.003,"c4a171")
        stick(bed,"吊绳",(u,y,v),(u,h,v),.0025,"d8c191")
        star = Paint((u,h-.039,v))
        star.star(0,0,.064,0,"ffd27c" if i%2 else "a7d8fc")
        star.mesh(bed,"星星",twoSided=True)
    stick(bed,"中心绳",(x,2.8,z),(x,1.375,z),.003,"deb479")
    toy = Paint((x,1.355,z))
    whale(toy,0,0,.181)
    toy.mesh(bed,"床铃鲸鱼",twoSided=True)


def bed():
    frame = group("Bed",action="bed")
    block(frame,"床架",(1.42,.12,-.345),(1.16,.24,1.69),WOOD,.045)
    headboard(frame)
    for x in (.87,1.97):
        round_piece(frame,"床柱",(x,.436,-1.16),.038,.832,WOOD)
        oval(frame,"圆球",(x,.871,-1.16),(.063,.065,.063),EDGE)
    block(frame,"床垫",(1.42,.27,-.345),(1.16,.1,1.69),"fff8ec",.048)
    pillows(frame)
    blanket(frame)
    mobile(frame)
    table = group("Nightstand")
    for sign in [-1,1]:
        round_piece(table,"小几脚",(.526+.097*sign,.052,-.96),.023,.104,WOOD)
    for i in range(3):
        round_piece(table,"床头小几",(.526,.133+i*.094,-.96),.156,.092,
                    WOOD if i!=1 else "b17e61",bevel=.005,count=24)
    round_piece(table,"几面",(.526,.379,-.96),.178,.036,EDGE,bevel=.009)
    for y in (.142,.236,.325):
        oval(table,"拉手",(.526,y,-.8),(.014,.014,.018),GOLD)
    plant(table,.578,.397,-.985,.878)
    phone = group("PhoneSet",source="tripo/props/phone.glb")
    phone.parent = table
    device(phone,"phone.glb",{"Phone":3230},.081,(.448,.397,-.946),Matrix.Rotation(-pi/2,3,"X"))



def studio():
    # 工程保留可调的参考机位与照明，挂件运行时按角色位置跟拍。
    scene = bpy.context.scene
    for name,pos,target,lens in [
        ("Wide",(-1.82,3.86,5.65),(0,.498,-.054),53),
        ("Side",(.675,.863,-1.145),(-.8,.478,-.782),22),
        ("Close",(-.095,1.015,-1.701),(-.78,.666,-.834),23),
    ]:
        bpy.ops.object.camera_add(location=xyz(pos))
        camera = bpy.context.object
        camera.name = name
        camera.data.lens = lens
        camera.data.clip_start = .01
        camera.rotation_euler = (xyz(target)-camera.location).to_track_quat("-Z","Y").to_euler()
        if name == "Wide":
            scene.camera = camera
    for label,pos,power,size,color in [
        ("月光",(-.76,1.84,-1.216),58,2.4,(.42,.61,1)),
        ("补光",(.86,2.62,1.096),74,4,(.85,.81,1)),
    ]:
        bpy.ops.object.light_add(type="AREA",location=xyz(pos))
        lamp = bpy.context.object
        lamp.name = label
        lamp.data.energy = power
        lamp.data.shape = "DISK"
        lamp.data.size = size
        lamp.data.color = color
        lamp.rotation_euler = (-lamp.location).to_track_quat("-Z","Y").to_euler()
    bpy.ops.object.light_add(type="POINT", location=xyz((-1.34,.601,-1.14)))
    bulb = bpy.context.object
    bulb.name = "暖灯"
    bulb.data.energy = 2.58
    bulb.data.color = (1,.499,.19)


def camera_cuts(back, front):
    # 仅给可编辑工程留时间线标记。反打时让出窗后的镜头，不把遮挡墙塞到镜头前。
    scene = bpy.context.scene
    scene.frame_end = 144
    for frame,name in ((1,"Wide"),(49,"Side"),(97,"Close")):
        marker = scene.timeline_markers.new(name,frame=frame)
        marker.camera = bpy.data.objects[name]
    for group_obj,hidden_in in [(front,"Wide"),(back,"Close")]:
        for obj in group_obj.children_recursive:
            if obj.type != "MESH" or obj.hide_viewport:
                continue
            for marker in scene.timeline_markers:
                obj.hide_viewport = obj.hide_render = hidden_in == marker.name
                for key in ("hide_viewport","hide_render"):
                    obj.keyframe_insert(data_path=key,frame=marker.frame)
    scene.frame_set(1)


def build():
    supplied = arguments()
    model = supplied.output_dir / "room.glb"
    source = supplied.output_dir / "jiujiu-room.blend"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "啾啾的小屋"
    scene.unit_settings.system = "METRIC"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    back,front = architecture()
    shelf()
    pictures(front)
    desk()
    bed()
    dress_room(supplied)
    studio()
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(filepath=str(model),export_format="GLB",export_yup=True,
                              export_apply=True,export_texcoords=True,export_animations=False,
                              export_unused_images=False,export_extras=True,export_vertex_color="ACTIVE",
                              use_visible=True,export_cameras=False,export_lights=False)
    camera_cuts(back,front)
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.overlay.show_overlays = False
            space.shading.color_type = "VERTEX"
            space.shading.show_cavity = True
            space.region_3d.view_perspective = "CAMERA"
    bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True)


if __name__ == "__main__":
    build()
