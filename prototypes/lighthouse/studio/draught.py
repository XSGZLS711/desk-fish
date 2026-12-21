"""海图抽屉柜。整榫侧壁、拉手和双层画纸分件保留。"""
from math import pi,sin,cos,sqrt
from mathutils import Vector
T=2*pi
def surface(c,g):
    c.section('ArcTop')
    h=.405
    table=c.obj(g,'Worktop',p=(0,0,h))
    def edges(u):
        x=(2*u-1)*1.064
        return x,-.622+.305*(2*u-1)**2,.165*sin(pi*(u-.5))**2
    def timber(label,mat,lower,upper,top,bottom,r):
        verts=[];faces=[];uv=[]
        n=72
        for i in range(n+1):
            x,l,rim=edges(i/n);left=lower(l,rim);right=upper(l,rim)
            for j,(y,z) in enumerate([(left,bottom),(right,bottom),(right,top),(left,top)]):
                # 纸面极低处在桌板上方留出可实测间距。
                z-=.00024 if (.072<x<.264 and z==0) else 0
                verts.append((x,y,z));uv.append((x/2.055+.59,y*1.89+z*1.65))
                k=i*4+j;after=i*4+(j+1)%4
                if i:faces.append((k-4,after-4,after,k))
        faces+=[(3,2,1,0),tuple(range(n*4,n*4+4))]
        return c.bevel(c.mesh(table,label,mat,verts,faces,uvs=uv),r,3)
    # 顺着海窗圆弧蒸弯，外侧木口镶双金属丝与实木防滚唇边。
    for j in range(5):
        timber('Slab','Pear' if j in (1,3,4) else 'Cedar',
         lambda a,b:a+(b-a)*j/5+.00031,lambda a,b:a+(b-a)*(j+1)/5-.00031,0,-.046,.0013)
    timber('Lip','Walnut',lambda a,b:a+.009,lambda a,b:a+.027,.038,-.001,.004)
    timber('Reveal','Walnut',lambda a,b:b-.064,lambda a,b:b-.011,-.044,-.061,.004)
    for title,mat,coord,dz,r in [('Bead','Walnut',2,-.037,.0043),('BrassRule','Brass',2,-.029,.00136),
        ('Sill','Pear',1,.039,.0064),('BackFillet','Gilt',1,.031,.0013)]:
        pts=[]
        for i in range(75):
            row=edges(i/74);pts.append((row[0],row[coord]+(.022 if coord==1 else 0),dz))
        c.cord(table,title,mat,pts,r,2)
    for s in (-1,1):
        c.block(table,'BreadboardEnd','Walnut',(s*1.073,-.077,-.023),(.018,.482,.046),.004)
        for j in range(5):
            o=c.screw(table,(s*1.082,-.257+j*.089,-.022),.0041);o.rotation_euler.y=s*pi/2
def drawers(c,g):
    c.section('ChartDrawers')
    for side in (-1,1):
        stand=c.obj(g,'Cabinet',p=(side*.765,.06,0))
        stand.rotation_euler.z=-side*.152
        for sx in (-1,1):
            for sy in (-1,1):
                toe=c.obj(stand,'Foot',p=(sx*.188,-.184+sy*.134,0))
                c.lathe(toe,'TurnedBun','Walnut',[(0,0),(.026,0),(.027,.005),(.024,.009),(.031,.018),
                  (.03,.025),(.025,.029),(.026,.038),(0,.038)],n=20)
                c.torus(toe,'ToeCap','Brass',.026,.001,.007,n=20,k=6)
            c.block(stand,'SidePanel','Walnut',(sx*.214,-.184,.205),(.018,.362,.305),.003,axis=2)
            c.block(stand,'Inset','Cedar',(sx*.225,-.184,.201),(.006,.277,.237),.002,axis=2)
            for sy in (-1,1):
                c.block(stand,'Rail','Pear',(sx*.227,-.184+sy*.15,.201),(.018,.024,.278),.004,axis=2)
                c.block(stand,'Stile','Pear',(sx*.227,-.184,.201+sy*.126),(.018,.28,.021),.004)
        for h,sz,mat in [(.036,.011,'Walnut'),(.046,.012,'Pear'),(.055,.013,'Walnut'),(.348,.022,'Walnut')]:
            c.block(stand,'Stock',mat,(0,-.171,h),(.48,.399,sz),.003)
        c.block(stand,'Back','Cedar',(0,-.35,.2),(.399,.013,.291),.002)
        c.block(stand,'Well','Hide',(0,-.012,.2),(.42,.012,.288),.002)
        for i in range(3):
            box=c.obj(stand,'Drawer',p=(0,0,.108+i*.094))
            c.block(box,'Floor','Cedar',(0,-.159,-.032),(.386,.309,.012))
            for s in (-1,1):
                c.block(box,'Side','Cedar',(s*.19,-.159,0),(.011,.309,.072))
                c.block(box,'Dovetail','Pale',(s*.19,.018,0),(.008,.008,.04))
            c.block(box,'End','Cedar',(0,-.306,0),(.37,.014,.066))
            c.block(box,'Face','Walnut',(0,.008,0),(.403,.024,.09),.003)
            c.block(box,'RaisedField','Cedar',(0,.021,0),(.375,.007,.068),.003)
            for s in (-1,1):
                c.block(box,'StringInlay','Pale',(0,.0244,s*.029),(.363,.0006,.0012),0)
                c.block(box,'StringInlay','Pale',(s*.181,.0244,0),(.0012,.0006,.058),0)
            knob=c.obj(box,'ShellPull',p=(-.014,.024,0))
            c.block(knob,'Backplate','Bronze',(0,.001,0),(.125,.004,.026),.002)
            for sign in (-1,1):
                screw=c.screw(knob,(sign*.053,.003,0),.0052)
                screw.rotation_euler.x=-pi*.5
            verts=[];faces=[]
            for j in range(7):
                lat=j*pi/12*.966
                for k in range(25):
                    a=pi*k/24;ridge=1+.032*sin(a*14)
                    verts.append((.046*cos(a)*cos(lat)*ridge,.003+.026*sin(a)*cos(lat)*ridge,-.006+.031*sin(lat)))
                    q=len(verts)-1
                    if k and j:faces.append((q-26,q-25,q,q-1))
            hood=c.mesh(knob,'FlutedCup','Brass',verts,faces,smooth=True)
            modifier=hood.modifiers.new('Folded lip','SOLIDIFY');modifier.thickness=.0015
            c.cord(knob,'Fold','Gilt',verts[:25],.0015)
            card=c.obj(box,'MuseumLabel',p=(.123,.024,0))
            c.block(card,'Frame','Brass',(0,.002,0),(.068,.004,.038),.002)
            c.block(card,'Tag','Canvas',(0,.004,0),(.054,.001,.022),.0004)
            for j in range(1+i+(3 if side>0 else 0)):
                c.block(card,'Index','Hide',((j-2)*.006,.00465,0),(.002,.0003,.009),0)
    c.block(g,'Brace','Walnut',(0,-.426,.261),(1.16,.034,.169),.006)
    for z in [.187,.336]:c.block(g,'Mortise','Pear',(0,-.403,z),(1.15,.016,.012),.002)
def paper(c,g):
    c.section('Watercolour')
    sheet=c.obj(g,'Sheet',p=(.077,-.186,.407))
    sheet.rotation_euler.z=-.097
    verts=[];uv=[];faces=[]
    # 高度受笔尖及掌根的动画约束，保持原 24×16 格点和对角线。
    for i in range(25):
        for j in range(17):
            u=i/24;v=j/16
            z=.002*sin(u*7)+.023*(u*v)**5
            verts.append(((u-.5)*.44,(.5-v)*.351,z));uv.append((u,1-v))
            a=len(verts)-1
            if i and j:faces.extend([(a-18,a-17,a-1),(a-1,a-17,a)])
    s=c.mesh(sheet,'Watercolor','Whale3',verts,faces,uvs=uv,smooth=True)
    edge=s.modifiers.new('Cold press 300g','SOLIDIFY');edge.thickness=.00017
    for line in [list(range(17)),list(range(16,425,17)),list(reversed(range(408,425))),list(reversed(range(0,425,17)))]:
        frame=[];fs=[]
        for j,(i,k) in enumerate(zip(line,line[1:])):
            a,b=Vector(verts[i]),Vector(verts[k])
            d=Vector((a.y-b.y,b.x-a.x,0)).normalized()
            for t in range(7):
                p=a.lerp(b,t/6);q=p+d*c.rng.uniform(.00016,.00119)
                l=len(frame)
                frame.extend([p,q])
                if l:fs.append((l-2,l-1,l+1,l))
        c.mesh(sheet,'Deckle','Fiber',frame,fs,smooth=True)
def saddle(c):
    c.section('Stool')
    s=c.ctx.layout['stool'];h=s['y'];r=s['r']
    g=c.obj(c.ctx.root,'Stool',p=c.ctx.xyz(s['x'],0,s['z']))
    lathe=c.lathe
    lathe(g,'Apron','InkWood',[(0,.151),(.158,.151),(.168,.154),(.17,.162),(.17,.169),(.165,.178),(0,.178)],n=56)
    top=[(.168*i/30,h+max(-.0025,-.014+.014*sqrt(1-(i/30)**2))) for i in range(29,-1,-1)]
    o=lathe(g,'Cushion','Twilled',[(.165,.174),(.1685,.179),(.168,.192),(.1676,.195),(.1656,.197),(.163,.1975)]+top,n=64)
    for loop in o.data.loops:
        v=o.data.vertices[loop.vertex_index].co
        o.data.uv_layers.active.data[loop.index].uv=(.5+v.x*3.73,.5+v.y*3.73+abs(v.z-h)*2.8)
    for mat,z,a,b in [('Walnut',.154,.164,.0029),('Brass',.176,.166,.0018),('Midnight',.191,.1662,.0021),('Pale',.193,.166,.00065)]:
        c.torus(g,'Welting',mat,a,b,z,n=60)
    for i in range(62):
        a=i*T/62
        c.cord(g,'LockStitch','Fiber',[(.1684*cos(a+t),.1684*sin(a+t),.185+.00032*cos(60*t)) for t in [-.027,0,.027]],.00061,0)
    for i in range(12):
        a=-.38+i*T/12
        c.sphere(g,'Stud','Gilt',(.169*cos(a),.169*sin(a),.164),(.0036,.0036,.0036),10,6)
    for i in range(4):
        a=-.38+i*T/4
        p=Vector((.17*cos(a),.17*sin(a),0))
        foot=c.obj(g,'Foot',p=p)
        c.lathe(foot,'Boot','Brass',[(0,0),(.019,0),(.021,.002),(.022,.014),(.021,.021),(.017,.022),(0,.022)],n=22)
        c.torus(foot,'Heel','Bronze',.021,.0008,.007,n=22)
        leg=c.obj(foot,'Leg',p=(0,0,.014))
        c.aim(leg,Vector((.124*cos(a),.124*sin(a),.153))-p)
        lathe(leg,'Spindle','InkWood',[(.018,0),(.021,.018),(.018,.039),(.021,.044),(.022,.052),(.02,.066),(.019,.073),(.022,.106),(.025,.115),(.025,.129),(.023,.147),(.023,.154)],n=24)
        for z,r in [(.048,.021),(.125,.025)]:c.torus(leg,'Band','Brass',r,.00148,z,n=24)
    c.torus(g,'Footrest','Walnut',.155,.009,.067,n=64)
