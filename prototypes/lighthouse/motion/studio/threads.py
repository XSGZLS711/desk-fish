"""原生迎接、窗边片共用的面料与光泽。只调新建的角色材质副本，保留现有顶点色、形态键、色票和动画。"""
from collections import Counter


def textile(name):
    code=name.split('_',1)[-1][:2]
    if code in ('19','21'):return '泡袖'
    if code=='23':return '蝴蝶结'
    if code in ('02','24','33','34'):return '缎裙'
    if code in ('05','06','25','13','18','08','26'):return '棉蕾丝'
    if code in ('00','01','03','04','07','11','14','15','22') or name.startswith(('actor_Whispers','reader_游丝')):return '长发'
    if code in ('16','17'):return '鳍耳'
    if code in ('30','31','35','38'):return '手臂'


def fabric(material,kind):
    mat=material.copy()
    mat.name='灯塔 · '+kind+' · '+material.name
    tree=mat.node_tree
    if not tree:return mat
    bs=next((n for n in tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if not bs:return mat
    # 实体模式的纹理色票维持为活动节点。着色器节点仅参与原生渲染，不写入纹理或外部文件。
    active=tree.nodes.active
    silk=kind in ('泡袖','蝴蝶结','缎裙')
    hair=kind=='长发'
    cotton=kind=='棉蕾丝'
    def setv(key,value):
        socket=bs.inputs.get(key)
        if socket and not socket.is_linked:socket.default_value=value
    def node(name,x,y):
        n=tree.nodes.new(name)
        n.location=(x,y)
        return n
    setv('Roughness',.54 if silk else .695 if hair else .81 if cotton else .73)
    setv('Specular IOR Level',.273 if silk else .172 if hair else .114)
    setv('Sheen Weight',.156 if silk else .057 if cotton else .069 if hair else .014)
    setv('Sheen Roughness',.68 if silk else .83)
    setv('Anisotropic IOR Level',.43 if hair else .23 if silk else 0.)
    if silk or hair:
        setv('Sheen Tint',(.268,.254,.633,1.) if hair else (.239,.174,.571,1.))
    if kind=='手臂':
        setv('Subsurface Weight',.044)
        setv('Subsurface Scale',.012)
    if silk or cotton or hair:
        # 原生生成坐标随布面一起弯折。泡袖收口、缎带结芯的弧线比平纹棉布更宽。
        tex=node('ShaderNodeTexCoord',-1240,-470)
        def wave(direction,scale,warp,y):
            n=node('ShaderNodeTexWave',-1010,y)
            n.wave_type='BANDS'
            n.bands_direction=direction
            n.inputs['Scale'].default_value=scale
            n.inputs['Distortion'].default_value=warp
            n.inputs['Detail'].default_value=1.2
            n.label='沿发束' if hair else '纬线' if direction=='Z' else '经线'
            tree.links.new(tex.outputs['Generated'],n.inputs['Vector'])
            return n.outputs['Fac']
        a=wave('X',10.9 if hair else 2.18 if silk else 3.2,2.3 if silk or hair else 1.21,-318)
        b=wave('Z' if not hair else 'X',48.3 if hair else 33.,1.04,-624)
        mix=node('ShaderNodeMath',-785,-272)
        mix.operation='MULTIPLY_ADD'
        mix.inputs[1].default_value=.17 if silk else .23
        tree.links.new(b,mix.inputs[0])
        tree.links.new(a,mix.inputs[2])
        bump=node('ShaderNodeBump',-541,-281)
        bump.label='薄纱和折痕'
        bump.inputs['Strength'].default_value=.22 if silk else .13 if cotton else .081
        bump.inputs['Distance'].default_value=.0018 if silk else .00067
        tree.links.new(mix.outputs[0],bump.inputs['Height'])
        tree.links.new(bump.outputs['Normal'],bs.inputs['Normal'])
        if silk:
            # 与网页相同的冷紫色缎面回光，限制在蓝裙与缎带的本色中，留住绣边本色。
            src=bs.inputs['Base Color']
            if src.links:
                orig=src.links[0].from_socket
                tint=node('ShaderNodeMixRGB',-565,389)
                tint.blend_type='MULTIPLY'
                tint.inputs[0].default_value=.82
                tint.inputs[2].default_value=(1.36,1.14,1.29,1.)
                tree.links.new(orig,tint.inputs[1])
                tree.links.new(tint.outputs[0],src)
    if active:tree.nodes.active=active
    return mat


def dress(items):
    made={}
    counts=Counter()
    for actor in items:
        if actor.type!='MESH':continue
        kind=textile(actor.name)
        if not kind:continue
        for j,mat in enumerate(actor.data.materials):
            if not mat:continue
            key=(mat.name,kind)
            if key not in made:made[key]=fabric(mat,kind)
            actor.data.materials[j]=made[key]
            counts[kind]+=1
    print('角色织纹与光泽',dict(counts),flush=True)


def dress_greeting(w):dress(w.ctx.collection.all_objects)
def dress_reader(body):dress(body.all_objects)
