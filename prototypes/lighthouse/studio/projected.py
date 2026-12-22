"""在穹顶和黄铜灯映射交互页同一幅光鲸。发光轮廓属于可切换的照明效果。"""
import bpy
from math import cos,sin,pi
import re
from random import Random
from pathlib import Path
def lines(source):
    # 这里只用项目自身图案的直移和二、三次 Bézier 路径。
    for path in re.findall(r"shine\(new Path2D\('([^']+)'\)",source):
        tok=re.findall(r'[a-zA-Z]|-?\d+\.?\d*',path)
        x=y=0
        a=[]
        while tok:
            k=tok.pop(0)
            if k.lower()=='z':
                a.append(a[0]);continue
            count={'m':2,'q':4,'c':6,'l':2}[k.lower()]
            segment=[float(v) for v in tok[:count]];del tok[:count]
            control=[(x,y)]+[(u+(x if k.islower() else 0), v+(y if k.islower() else 0))
                for u,v in zip(segment[::2],segment[1::2])]
            x,y=control[-1]
            if k.lower()=='m':
                if a:yield a
                a=[(x,y)]
                continue
            for i in range(1,16):
                p=i/15;v=control
                while len(v)>1:
                    v=[(a0+(b0-a0)*p,a1+(b1-a1)*p) for (a0,a1),(b0,b1) in zip(v,v[1:])]
                a.append(v[0])
        if a:yield a
def install(scene):
    if bpy.data.collections.get('Studio_Glow'):return
    projected=bpy.data.collections.new('Studio_Glow')
    scene.collection.children.link(projected)
    m=bpy.data.materials.new('Studio_Candle')
    m.use_nodes=True
    bs=m.node_tree.nodes['Principled BSDF']
    bs.inputs['Emission Color'].default_value=(1,.407,.071,1)
    bs.inputs['Emission Strength'].default_value=13.6
    m.diffuse_color=(1,.557,.198,1)
    path=Path(__file__).parents[1]/'art/lantern.mjs'
    curves=bpy.data.curves.new('Studio_Constellation','CURVE')
    curves.dimensions='3D';curves.bevel_depth=.00384;curves.bevel_resolution=1
    curves.materials.append(m)
    ob=bpy.data.objects.new('Studio_Whale  ·  光鲸投影',curves)
    projected.objects.link(ob)
    ob['studioPreview']=True
    ob.visible_shadow=False
    def stroke(q):
        s=curves.splines.new('POLY')
        s.points.add(len(q)-1)
        for v,p in zip(s.points,q):v.co=(*p,1.)
    def roof(a,t):return (-2.79*cos(t)*sin(a),2.79*cos(t)*cos(a),2.135+.86*sin(t)-.035)
    a=49.8*pi/180
    for line in lines(path.read_text()):
        stroke([roof(a-.014+(.5-x/1024)*.309,.333+(.5-y/650)*.373) for x,y in line])
    for da,t in [(.072,.513),(.019,.582),(-.043,.578),(-.152,.198),(.156,.307),(-.108,.479),(.13,.119)]:
        stroke([roof(a+da+(.005 if i%2 else .013)*sin(i*pi/4),t+(.011 if i%2 else .027)*cos(i*pi/4)) for i in range(9)])
    # 几点穿过铜罩的尘光，3D 位置与浏览器一致沿内镜筒轴分布。
    rng=Random(512)
    motes=bpy.data.curves.new('Studio_Dust','CURVE')
    motes.dimensions='3D';motes.bevel_depth=.0031;motes.bevel_resolution=1;motes.materials.append(m)
    dust=bpy.data.objects.new('Studio_Rays  ·  星尘',motes);dust['studioPreview']=True
    projected.objects.link(dust);dust.visible_shadow=False
    for _ in range(65):
        y=.025+rng.random()**1.85
        x=-2.26+.214*y+rng.uniform(-.171,.17)
        z=.866+.714*y+rng.uniform(-.125,.125)
        h=.824+1.375*y
        m0=motes.splines.new('POLY');m0.points.add(1)
        m0.points[0].co=(x,z,h,1);m0.points[1].co=(x+.001,z,h+.006,1)
