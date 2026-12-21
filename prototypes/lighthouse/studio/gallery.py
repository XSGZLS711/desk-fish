"""画桌墙上的小藏书架、木夹习作和三盆攀缘植物。"""
from math import sin,cos,pi
from mathutils import Vector
T=2*pi
def plant(c,parent,x,y,z,r,drape=False):
    pot=c.obj(parent,'VinePot',p=(x,y,z))
    glaze='GlazeWhite' if drape else 'Sea'
    shape=[(0,0),(.72,0),(.79,.06),(.85,.12),(.91,.68),(.88,.76),(.995,.79),(1,.96),(.98,.99),(.88,1),(.838,.97),(.83,.85)]
    c.lathe(pot,'GlazedCachepot',glaze,[(a*r,b*r*1.61) for a,b in shape],n=32)
    for h,a in [(.1,.808),(.86,1),(.92,1.)]:c.torus(pot,'Rim','Gilt',a*r,.017*r,h*r*1.61)
    c.cylinder(pot,'Earth','Hide',r*.84,1.29*r,1.42*r,n=24)
    for j in range(10):
        phase=j*2.3346+.124
        s=sin(phase);d=cos(phase)
        length=r*(2.12 if drape else 1.85)
        droop=j%2 and drape and d>.0
        q=[]
        n=15 if droop else 10
        for i in range(n+1):
            t=i/10
            a=length*(1.25*t-.22*t*t)
            h=1.41*r+(4.63*t-4.10*t*t)*r-r*max(0,t-.83)*3.64+.218*r*sin(7*t+j)
            if not droop:h=max(1.5*r,h+r*.4)
            pt=Vector((a*s,a*d,h))
            q.append(pt)
            if i not in (4,8,10,12,15):continue
            angle=phase+.68*(1 if i%4 else -1)
            v=Vector((sin(angle),cos(angle),.36-.74*t-.256*sin(phase)))
            h=Vector((cos(angle),-sin(angle),.137*sin(phase)))
            scale=r*(.924+.297*sin(11*j+i))
            if droop and i>=10:v.z=-1.06
            verts=[];faces=[]
            for k in range(9):
                u=k/8
                w=.34*sin(pi*(u**.79))**.84
                mid=pt+v*u*scale+Vector((0,0,scale*.236*sin(pi*u)))
                for m in (-1,0,1):
                    verts.append(tuple(mid+h*w*scale*m-Vector((0,0,.175*scale*w*abs(m)))))
                b=3*k
                if k:faces.extend([(b-3,b-2,b+1,b),(b-2,b-1,b+2,b+1)])
            c.mesh(pot,'HeartLeaf','Pistachio' if (i+j)%3 else 'Moss',verts,faces,smooth=True)
            c.cord(pot,'Midrib','Moss',[(a,b,z+.00037) for a,b,z in verts[1::3]],.00045,0)
        c.cord(pot,'Vine','Moss',q,r*.023,1)
def gallery(c,g):
    c.section('Bookcase')
    plant(c,g,.959,-.172,.405,.061)
    rack=c.obj(c.ctx.root,'Gallery',p=c.ctx.xyz(-2.492,1.309,-.143))
    rack.rotation_euler.z=-pi/2
    c.block(rack,'Shelf','Cedar',(0,0,0),(1.846,.249,.04),.007)
    c.block(rack,'Bullnose','Pear',(0,.125,0),(1.846,.013,.036),.006)
    c.block(rack,'RaisedLip','Walnut',(0,-.113,.036),(1.837,.024,.106),.005)
    for x in [-.686,.686]:
        c.block(rack,'Brace','Bronze',(x,-.096,-.112),(.034,.017,.193))
        c.block(rack,'Bracket','Brass',(x,0,-.026),(.029,.218,.013))
        c.cord(rack,'SwanNeck','Bronze',[(x,-.091+.191*(1-cos(i*pi/42)),-.194+.161*sin(i*pi/42)) for i in range(22)],.0086,2)
        for z in (-.188,-.072):
            o=c.screw(rack,(x,-.087,z),.006);o.rotation_euler.x=-pi/2
    plant(c,rack,.755,.03,.02,.081,True)
    plant(c,rack,-.777,.026,.02,.091,True)
    x=-.604
    for i in range(16):
        w=c.rng.uniform(.046,.081);h=c.rng.uniform(.193,.28)
        col=['Midnight','Hide','Moss','Vermilion','Walnut','Pale','Glaze','Sea'][i%8]
        book=c.obj(rack,'Atlas',p=(x+w*.5,c.rng.uniform(-.016,.018),.02))
        c.block(book,'Signatures','Canvas',(0,0,h*.5),(w-.009,.15,h-.009),.0018)
        for s in (-1,1):c.block(book,'Cover',col,(s*(w*.5-.002),0,h*.5),(.004,.159,h),.0008)
        c.block(book,'Spine',col,(0,.076,h*.5),(w,.016,h),.006)
        for hz in (.09,.135,.813,.851):
            c.block(book,'Tooling','Brass',(0,.0843,h*hz),(w-.006,.0013,.0024),.0005)
        c.block(book,'Cartouche','Canvas',(0,.0843,h*.567),(w*.69,.001,.047),.00047)
        for j in range(4):c.block(book,'Legend','Bronze',(0,.0849,h*.567+(1.5-j)*.0076),(w*.38 if j%2 else w*.53,.00028,.0016),0)
        x+=w+.0031
    c.section('ArtLine')
    def line(t):return ((t-.5)*1.813,.106+.02*sin(t*pi),-.040-.138*sin(t*pi))
    for i in range(2):
        pts=[]
        for j in range(351):
            x,y,z=line(j/350)
            a=j*.492+pi*i;pts.append((x,y+.0021*cos(a),z+.0021*sin(a)))
        c.cord(rack,'Hemp','Fiber' if i else 'Pale',pts,.0024,1)
    for i,name in enumerate(['Card0','Card1','Card2','Card5']):
        x,y,z=line(.173+i*.212)
        frame=c.obj(rack,'Sketch',p=(x,y+.007,z-.114));frame.rotation_euler.y=.042*cos(i*4.06)
        c.block(frame,'RagPaper','Fiber',(0,0,0),(.304,.0019,.253),.00084,2)
        c.panel(frame,'Bookmark',name,(0,.001,0),.302,.251)
        clamp=c.obj(frame,'Clothespin',p=(.012,.003,.12))
        for s in (-1,1):
            jaw=c.block(clamp,'Jaw','Pear',(0,.014*s,.001),(.022,.009,.077),.002)
            jaw.rotation_euler.x=-s*.15
        c.rod(clamp,'Spring','Brass',(-.015,0,-.003),(.015,0,-.003),.006)
        for k in range(6):
            o=c.torus(clamp,'Coil','Gilt',.0061,.0013,0,(-.0075+.003*k,0,-.003),12,4)
            o.rotation_euler.y=pi/2
