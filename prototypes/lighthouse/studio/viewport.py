"""为实体贴图查看方式准备啾啾的活动色图。F12 仍然从原角色逐点读取全部顶点颜色。"""
import bpy
import numpy as np

def display_color(scene,prefix='actor_',exclusive=None):
    # 大部分原角色材料用 COLOR_0，不含色图。Workbench 统一为“纹理”时也应能辨认头发、虹膜和衣服。
    pieces=[]
    start=0
    touched=set()
    for ob in sorted(scene.objects,key=lambda o:o.name):
        if not ob.name.startswith(prefix) or ob.type!='MESH':continue
        mesh=ob.data
        if mesh in touched or (exclusive and exclusive not in list(mesh.materials)):continue
        touched.add(mesh)
        mats=[m for m in mesh.materials if m and m.node_tree]
        colored=[m for m in mats if any(n.type=='VERTEX_COLOR' for n in m.node_tree.nodes)]
        if not colored:continue
        attrs=list(mesh.color_attributes)
        if not attrs or not len(mesh.polygons):continue
        a=attrs[0]
        linear=np.empty((len(a.data),4),dtype='f')
        a.data.foreach_get('color',linear.ravel())
        cursor=np.empty(len(mesh.polygons),dtype='i')
        mesh.polygons.foreach_get('loop_start',cursor)
        if a.domain=='POINT':
            ids=np.empty(len(mesh.loops),dtype='i')
            mesh.loops.foreach_get('vertex_index',ids)
            linear=linear[ids]
        lengths=np.diff(np.r_[cursor,len(mesh.loops)])
        pixels=np.add.reduceat(linear,cursor,axis=0)/lengths[:,None]
        pieces.append((mesh,colored,start,pixels,lengths))
        start+=len(mesh.polygons)
    row=512
    columns=(start+row-1)//row
    if not columns:return
    dots=np.ones((columns*row,4),dtype='f')
    for mesh,mats,start,color,lengths in pieces:
        dots[start:start+len(color),:3]=np.clip(color[:,:3],0,1)
        px=np.repeat(np.arange(start,start+len(color)),lengths)
        uv=np.column_stack([(px%row+.5)/row,(px//row+.5)/columns]).astype('f')
        layer=mesh.uv_layers.new(name='实体查看 · 色票')
        mesh.uv_layers.active=layer
        layer.active_render=True
        if hasattr(layer,'uv'):layer.uv.foreach_set('vector',uv.ravel())
        else:layer.data.foreach_set('uv',uv.ravel())
    img=bpy.data.images.new('Studio_Actor_Viewport',row,columns,alpha=False,float_buffer=False)
    dots=np.where(dots<.0031308,dots*12.92,1.055*dots**(1/2.4)-.055)
    img.pixels.foreach_set(dots.astype('f').ravel());img.pack()
    for mesh,mats,start,color,lengths in pieces:
        for mat in mats:
            mat.diffuse_color=tuple(np.clip(np.mean(color,axis=0),0,1))
            nt=mat.node_tree
            if nt.nodes.get('ViewportSwatch'):continue
            tex=nt.nodes.new('ShaderNodeTexImage')
            tex.name='ViewportSwatch'
            tex.label='实体贴图预览 · Cycles 使用顶点色'
            tex.location=(-922,580)
            tex.image=img;tex.interpolation='Closest'
            nt.nodes.active=tex
    print('实体色票',len(pieces),'网格',sum(len(p[3]) for p in pieces),'面',flush=True)
