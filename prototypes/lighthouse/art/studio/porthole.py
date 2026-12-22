"""内外同轴的床头舷窗。刀具保留在母工程供调整，实时模型仅导出挖好洞的墙、窗衬和外法兰。"""
from math import sin,cos,tau,pi
from mathutils import Vector
import bpy
from loft import pairgrid,xyz,ring_pts

CENTER=(2.56,1.114,-.429)
YAW=pi/2+.273
def fitting(c,parent,outer):
    # 用一根同轴刀具切过石灰、块石和外墙，两分区各自保留独立的布尔修改器。
    center=Vector(xyz(CENTER))
    tangent=Vector((cos(YAW),sin(YAW),0))
    angle=YAW
    frame=c.frame(parent,'PortholeLip' if outer else 'PortholeThroat',CENTER,angle)
    cutter=c.lathe(frame,'PortBore','Brass',(0,0,0),[(.196,-.067),(.196,.479)],72,'z')
    cutter['studioPreview']=True
    cutter.display_type='WIRE'
    cutter.hide_render=True
    bpy.context.view_layer.update()
    cutter.hide_set(True)
    names=('coast_Mortar','coast_Stucco') if outer else ('tower_Mortar','tower_Ashlar')
    # 上述实物是弧段本地平移，所在墙分组和塔身均处于零位。
    for item in c.col.objects:
        if not item.name.startswith(names):continue
        points=[v.co+item.location-center for v in item.data.vertices]
        def near(v):return min(v)<.207 and max(v)>-.207
        if not near([p.dot(tangent) for p in points]) or not near([p.z for p in points]):continue
        if max(p.x for p in points)<-.54:continue
        op=item.modifiers.new('PortholeOpening','BOOLEAN')
        op.operation='DIFFERENCE'
        op.solver='EXACT'
        op.object=cutter
    def lip(name,material,profile,n=72):
        pts=[(r*cos(tau*j/n),-r*sin(tau*j/n),z) for r,z in profile for j in range(n)]
        uv=[(j/n,3*z) for r,z in profile for j in range(n)]
        c.mesh(frame,name,material,pts,pairgrid(len(profile),n,True,True),uv,smooth=True,sharp=True)
    if outer:
        lip('PortFlange','White',[(.204,.281),(.256,.287),(.271,.301),(.271,.374),(.259,.383),(.202,.383),(.199,.375),(.199,.286)])
        lip('PortSeal','Ship',[(.179,.356),(.214,.356),(.219,.385),(.212,.394),(.179,.394),(.176,.393),(.176,.357)])
        c.tube(frame,'PortRim','Brass',ring_pts(.185,.395,72,True),.008,7,True)
        for i in range(12):
            a=i*tau/12
            c.oval(frame,'PortBolt','Brass',(.236*cos(a),.236*sin(a),.384),(.008,.008,.0046),9,5)
        c.box(frame,'PortSill','White',(0,-.285,.332),(.568,.055,.19),.01,cut=2)
    else:
        lip('PortLiner','Oak',[(.179,.027),(.193,.027),(.202,.043),(.202,.356),(.199,.363),(.179,.363)])
        c.tube(frame,'Gasket','Brass',ring_pts(.182,.064,72,True),.0037,6,True)
