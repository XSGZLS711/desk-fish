"""眉眼与面颊建模。独立分件与工程中角色共用同一组四边面、顶点色、头骨与形态键。"""
import bpy
from pigment import swatch
from orbit import Source,body,crests,KEYS,bounds,fold,spline,WIDTH,ease,exp,spot

def paint(kind):
 m=bpy.data.materials.new('Portrait_'+kind);m.use_nodes=True
 tree=m.node_tree
 node=next(a for a in tree.nodes if a.type=='BSDF_PRINCIPLED')
 dye=tree.nodes.new('ShaderNodeVertexColor')
 dye.layer_name='Watercolor';dye.location=(-355,32)
 for k in ('Base Color','Emission Color'):tree.links.new(dye.outputs['Color'],node.inputs[k])
 eye=kind in ('Left','Right')
 node.inputs['Emission Strength'].default_value=.62 if eye else .136 if kind=='Cheek' else .205
 node.inputs['Roughness'].default_value=.48 if eye else .79
 node.inputs['Specular IOR Level'].default_value=.097 if eye else .061
 return m
def build(ctx,arm=None):
 actor=arm is not None
 if actor:
  for ob in list(ctx.collection.all_objects):
   if ob.type=='MESH' and ob.name[6:].startswith(('09 ','36 ','37 ','上眼睑','下眼睑','眼尾','睫','眼线','外眼角','眼睑','面颊','鼻尖')):
    bpy.data.objects.remove(ob,do_unlink=True)
 col=bpy.data.collections.new('actor_神态' if actor else 'eyes_Portrait')
 ctx.collection.children.link(col)
 s=Source(ctx.actor)
 for obj in (*body(s),*crests()):
  tag=('actor_' if actor else 'eyes_')+obj.name
  if actor and obj.name=='Cheek':tag='actor_09  脸和颈部'
  mesh=bpy.data.meshes.new(tag)
  def p(v,key="Basis"):
   x,y,z=v
   if y<53.2 and abs(x)<42 and 116<z<159.8:
    a=min(1,max(0,(53.2-y)/8));a=a*a*(3-2*a)
    x*=1-.17*a;y+=7*a;z-=14.8*a
   # 下颌保留圆角，耳前收进，颏下转折比口周更深。眼球与所有睑缘经过同一连续变换。
   a=abs(x)
   jaw=ease((142-y)/72)*ease((z-92)/75)
   x*=1.-.103*jaw*ease((a-9)/62)
   z-=jaw*(5.1+4.2*ease((a-28)/73))
   y+=3.5*jaw*ease((z-109)/69)*ease((93-y)/34)
   # 眼轮匝肌托起外侧面颊。嘴角区域的过渡止于形态键外，避免原生唇线浮到表面之下。
   smile={"Joy":1.,"Smile":.87,"Read":.086,"Wide":-.16}.get(key,0.)
   rise=smile*spot(a,y,86,111,48,26)*ease((z-136)/51)*ease((a-34)/30)
   z+=3.28*rise
   y+=4.51*rise
   return ctx.xyz(x/200,y/200,z/200)
  mesh.from_pydata([p(q[0]) for q in obj.v],[],obj.f);mesh.update()
  if mesh.validate(verbose=True):raise ValueError('眉眼接缝退化 '+tag)
  mat=paint(obj.name)
  mesh.materials.append(mat)
  mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
  c=mesh.color_attributes.new('Watercolor','FLOAT_COLOR','POINT')
  if obj.name in ('Left','Right'):obj.c=swatch(obj.v,1 if obj.name=='Left' else -1)
  if obj.name in ('Cheek','Left','Right'):
   shade=[]
   for i,state in enumerate(obj.v):
    x,y,z=state[0]
    b,t,h=bounds(160*x/spline(y,WIDTH),'Basis')
    if obj.name=='Cheek':
     w=ease((z-142)/38)
     soft=h*exp(-((b-y)/4.43)**2)*w
     top=h*exp(-((t-y)/6.28)**2)*w
     arc,amount=fold(160*x/spline(y,WIDTH),'Basis',t,h)
     dark=amount*w*exp(-((y-arc)/1.58)**2)
     light=amount*w*exp(-((y-arc+3.68)/2.1)**2)
     top=.62*top+dark*2.0-light*.6
     dim=soft*.09+top*.265
     # 亮部有奶杏色，鼻翼、眼尾与右颊是三种不同的暖调，暗部向冷紫过渡。
     r,g,v,_=obj.c[i]
     glow=spot(abs(x),y,77,102,44,21)*w
     flush=(spot(abs(x),y,107,111,37,15)+.64*spot(x,y,0,122,15,7))*w
     lower=ease((102-y)/45)*ease((abs(x)-8)/93)*w
     obj.c[i]=(r+.043*glow-.096*lower,g-.105*flush-.15*lower,v+.027*glow-.072*flush-.12*lower,1.)
    else:
     top=exp(-abs(y-t)*.094)
     soft=exp(-abs(y-b)*.205)
     dim=soft*.115+top*.29
    shade.append((soft,1-top))
    r,g,v,_=obj.c[i]
    obj.c[i]=(r*(1-.61*dim),g*(1-dim),v*(1-dim*.83),1.)
   uv=mesh.uv_layers.new(name='Lid')
   uv.data.foreach_set('uv',[x for loop in mesh.loops for x in shade[loop.vertex_index]])
  c.data.foreach_set('color',[k for v in obj.c for k in v])
  ob=bpy.data.objects.new(tag,mesh)
  col.objects.link(ob)
  ob.parent=arm if actor else ctx.root
  ob.shape_key_add(name='Basis',from_mix=False)
  for i,key in enumerate(KEYS[1:],1):
   state=ob.shape_key_add(name=key,from_mix=False)
   state.data.foreach_set('co',[k for v in obj.v for k in p(v[i],key)])
   state.value=.54 if actor and key=='Smile' else 0.
  if actor:
   w=ob.vertex_groups.new(name='Head')
   w.add(list(range(len(mesh.vertices))),1.,'REPLACE')
   ob.modifiers.new('头骨跟随','ARMATURE').object=arm
