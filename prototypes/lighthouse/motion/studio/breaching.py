"""蓝鲸染织。原件各部位包括尾叶都从同一份减面网格裁出，透明度始终为一。"""
from math import sin,cos,sqrt,atan2,tau,pi
from pathlib import Path
from mathutils.bvhtree import BVHTree
from mathutils import Vector
import bpy
import numpy as np

src=Path(__file__).resolve().parents[2]/'blue-whale'
co,si=cos(.34),sin(.34)
z0,y0=.056,.356

def ease(x,a,b):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def atlas(z,y,side):
    return np.stack((.013+.474*(z+.5)+side*.5,(y+.008)/.682),axis=-1)

def hem(z):
    return np.interp(z,[-.50,-.30,-.21,-.11,0,.10,.20,.30,.40,.46,.50],[0,.07,.083,.064,.073,.085,.104,.141,.192,.228,.255])

def dye(w):
    """把原有侧面缝线、凸起金星和腹部肋纹烘到两侧独立的料片。"""
    cloth=w.mat('Denim',0x4656aa,.933,0,'velour',.61)
    col=next(n for n in cloth.node_tree.nodes if n.type=='TEX_IMAGE' and n.location.y>0)
    nv,nu=768,1536
    yr,xr=np.mgrid[:nv,:nu].astype('f')
    u,v=(xr+.5)/nu,(yr+.5)/nv
    z=(u%.5-.013)/.474-.5
    y=v*.682-.008
    cut=y-hem(z)
    low=np.array([.92,.832,.704])
    blue=np.array([.272,.337,.639])
    color=blue*(.895+.154*ease(y,.09,.61))[:,:,None]
    color+=(low-blue)*((1-ease(cut,-.004,.004))*(ease(z,-.30,-.21)))[:,:,None]
    color+=np.exp(-((cut/.007)**2))[:,:,None]*np.array([.05,.045,.031])
    angle=np.arctan2(z-z0,y-y0)-.159
    q=np.arccos(np.cos(angle*5))*.2
    r=.101*.059*sin(pi/5)/(.059*np.sin(pi/5-q)+.101*np.sin(q))
    edge=np.where(u>.5,np.hypot(z-z0,y-y0)-r,1.)
    color=np.where((edge<.0037)[:,:,None],np.array([.714,.405,.155]),color)
    color=np.where((edge<-.003)[:,:,None],np.array([1.,.725,.312]),color)
    # 原始的 249 万点以法向分量传递细小的金星凸起、肚皮沟槽和接缝，不臆造贴图来源。
    p=np.memmap(src/'original.glb',offset=1092,dtype='<f4',mode='r',shape=(2494332,3))
    x,y,z=p.T
    tex=atlas(z,y,x<0)
    ix=(tex[:,0]*nu).astype('i');iy=(tex[:,1]*nv).astype('i')
    depths=np.full((nv,nu),-1,dtype='f')
    np.maximum.at(depths,(iy,ix),abs(x))
    def blur(a):
        return (np.roll(a,1,1)+np.roll(a,-1,1)+np.roll(a,1,0)+np.roll(a,-1,0))*.25
    for _ in range(4):
        weights=blur((depths>=0).astype('f'))
        depths=np.where(depths>=0,depths,np.where(weights>0,blur(np.maximum(depths,0))/np.maximum(weights,.1),-1))
    low=depths
    for _ in range(11):low=blur(low)
    grain=np.random.default_rng(1136).normal(0,.05,(nv,nu)).astype('f')
    relief=np.clip(46*(depths-low),-.064,.064)*ease(depths,.06,.135)
    color*=1+(grain+.22*np.roll(grain,1,0)+relief)[:,:,None]
    rgba=np.ones((nv,nu,4),'f');rgba[:,:,:3]=np.clip(color,0,1)
    im=bpy.data.images.new(w.full('Dye'),width=nu,height=nv,alpha=False)
    im.pixels.foreach_set(rgba.ravel());im.update();im.pack()
    col.image=im
    return cloth

def refine(raw,tri):
    """仅在手指承压面插值细分，两边共用同一新顶点，避免折叠网格的长边造成棱角。"""
    pts=raw.tolist()
    for _ in range(3):
        edges={};nexttri=[]
        for a,b,c in tri.tolist():
            if max(pts[a][1],pts[b][1],pts[c][1])<.41:
                nexttri.append((a,b,c));continue
            pieces=[(a,b,c)]
            for i,j in ((a,b),(b,c),(c,a)):
                p,q=pts[i],pts[j]
                if min(p[1],q[1])<.43 or sum((v-t)**2 for v,t in zip(p,q))<.0145**2:continue
                key=min(i,j),max(i,j)
                if key not in edges:
                    edges[key]=len(pts);pts.append([(v+t)*.5 for v,t in zip(p,q)])
                k=edges[key]
                for h,t in enumerate(pieces):
                    if i in t and j in t:
                        l=next(e for e in t if e not in (i,j))
                        pieces[h]=(i,k,l);pieces.append((k,j,l));break
            nexttri.extend(pieces)
        tri=np.asarray(nexttri,'i')
        if not edges:break
    return np.asarray(pts),tri

def project(x,y,z,C,S):
    # 面向室内。除按压冠面和落座脚印，保留原件的轮廓、嘴、鳍和上翘双尾。
    u=(z-.138)*.397;v=-x*.363
    X=u*co-v*si;Z=u*si+v*co
    a=(X/.174)**2+(Z/.137)**2
    Y=.052+.3314*y
    h=.117+.153*np.sqrt(np.maximum(0,1-a))
    Y+=(h-Y)*(1-ease(a,.33,.74))*ease(y,.41,.51)
    crown=.057*(np.sqrt(np.maximum(0,1-((C*X+S*Z-.054)**2+(-S*X+C*Z-.016)**2)/.226**2))-1)
    fin=ease(abs(x),.293,.363)*(1-ease(y,.16,.31))*ease(z,-.044,.048)
    Y+=crown*(1-ease(y,.034,.16))-.0087*(1-ease(y,.025,.123))
    Y+=(.053+crown+.332*(y-.081)-Y)*fin
    Y=np.maximum(Y,.05254+crown)
    return np.stack((X,Y,Z),axis=-1)

def whale(w,root,C,S):
    w.section('Skin')
    body=w.node('Stuffing',root)
    tail=w.node('Tail',body,(-.168,.112,-.058))
    tail['作用']='尾叶回弹的局部转轴。尾叶与身体仍是连续裁片。'
    mat=dye(w);fin=w.mat('Fin',0x475aaa,.92,0,'velour',.58)
    source=np.load(src/'knit-source.npz')
    raw,tri=refine(source['positions'],source['indices'])
    tree=BVHTree.FromPolygons(raw.tolist(),tri.tolist(),all_triangles=True)
    def stitch(x,y,z):return project(x,y,z,C,S)
    xyz=stitch(*raw.T)
    x,y,z=raw[tri].mean(axis=1).T
    label=np.zeros(len(tri),'i')
    label[y<hem(z)-.018]=1
    arm=(abs(x)>.316)&(abs(y-.16-.42*(z-.135))<.069)&(abs(z-.13)<.117)
    label[arm&(x<0)]=2;label[arm&(x>=0)]=3
    counts={}
    for k,name in enumerate(['Back','Breast','LeftMitten','RightMitten']):
        ids=tri[label==k]
        keep,adj=np.unique(ids.ravel(),return_inverse=True)
        tex=atlas(raw[ids,2],raw[ids,1],(x[label==k]<0)[:,None])
        ob=w.mesh(name,body,mat if k<2 else fin,xyz[keep].tolist(),adj.reshape((-1,3)).tolist(),tex.tolist())
        ob['H3.5']='8b64adbab302e5aa617d1be5d8587b34bdb900eaf8698e948bb67a7faf2a72dd'
        ob['裁片三角形']=len(ids);counts[name]=len(ids)
    assert sum(counts.values())==len(tri)
    print('原件裁片',counts,flush=True)
    # 以真实三角面面积加权撒短绒，顾及掌心、眉眼和落座处。每根绒毛有独立倾向和长度。
    zone=(label==0)&(y>hem(z)+.009)&(y<.549)&((z<.38)|(y<.278))&((x>0)|(np.hypot(z-z0,y-y0)>.116))
    ids=tri[zone];a,b,c=xyz[ids].transpose((1,0,2));n=np.cross(b-a,c-a)
    area=np.linalg.norm(n,axis=1)
    rng=np.random.default_rng(7993);m=10110
    pick=rng.choice(len(area),size=m,p=area/area.sum())
    ab=rng.exponential(size=(m,3));ab/=ab.sum(axis=1)[:,None]
    center=np.einsum('ij,ijk->ik',ab,xyz[ids[pick]])
    n=n[pick]/area[pick,None];t=np.cross(n,rng.normal(size=(m,3)));t/=np.linalg.norm(t,axis=1)[:,None]
    axis=t*.00026
    tip=center+n*rng.uniform(.00059,.00159,(m,1))+np.array([-.00044,.00029,-.00013])
    vertices=np.stack((center-axis-n*.00012,center+axis-n*.00012,tip),axis=1)
    uv=atlas(raw[ids[pick],2],raw[ids[pick],1],(raw[ids[pick,0],0]<0)[:,None])
    w.mesh('BrushedPile',body,mat,vertices.reshape((-1,3)).tolist(),np.arange(m*3).reshape((-1,3)).tolist(),uv.tolist(),smooth=False)
    w.section('Mending')
    flax=w.mat('Embroidered',0xffd887,.86);brown=w.mat('Border',0xba722f,.84)
    def side(z,y):
        hit=tree.ray_cast((-1,y,z),(1,0,0))[0]
        return stitch(hit.x-.0018,y,z)
    corners=[(z0+r*sin(a),y0+r*cos(a)) for a,r in [(.159+i*pi/5,.101 if i%2==0 else .059) for i in range(10)]]
    paths=[];ticks=[]
    for (z,y),(z2,y2) in zip(corners,corners[1:]+corners[:1]):
        paths.append([side(z+(z2-z)*t/12,y+(y2-y)*t/12) for t in range(13)])
        for t in (.22,.74):
            dz=(y2-y)*.064;dy=-(z2-z)*.064
            ticks.append([side(z+(z2-z)*t+dz*i,y+(y2-y)*t+dy*i) for i in (-1,0,1)])
    w.piping('StarBinding',body,brown,paths,.00109,6)
    w.piping('CrossStitches',body,flax,ticks,.00093,6)
    w.section('Face')
    ink=w.mat('Ink',0x191633,.86);bead=w.mat('GlassEyes',0x0d1023,.297)
    glint=w.mat('Spark',0xfffcf1,.26)
    def face(x,y,up=.003):
        hit=tree.ray_cast((x,y,1),(0,0,-1))[0]
        return Vector(stitch(x,y,hit.z+up))
    for s,name in [(-1,'Left'),(1,'Right')]:
        center=face(s*.203,.355,.0007)
        normal=(face(s*.203+.022,.355)-face(s*.203-.022,.355)).cross(face(s*.203,.372)-face(s*.203,.338)).normalized()
        eye=w.node(name+'Eye',body,center,atan2(normal.x,normal.z))
        w.ball(name+'Button',eye,bead,(0,0,0),(.0118,.0122,.0086),24)
        w.ball(name+'CatchLight',eye,glint,(-.0039,.0046,.00722),(.00248,.00257,.00147),12)
        w.ball(name+'Pinpoint',eye,glint,(.0043,-.0034,.00763),(.00123,.00135,.00086),10)
        lid=w.rope(name+'Arc',body,ink,lambda t:face(s*.203+(t-.5)*.079,.344+.025*sin(pi*t),.006),lambda t:.0011+.0014*sin(pi*t),24,7)
        lid.location=w.ctx.xyz(*(-normal*.019))
    w.rope('Smile',body,ink,lambda u:face(.082*(u*2-1),.316+.027*(u*2-1)**2,.005),lambda t:.0013+.00059*sin(pi*t),44,7)
    for s,name in [(-1,'Left'),(1,'Right')]:
        w.rope(name+'Dimple',body,ink,lambda u:face(.082*s+s*.013*(u-.5),.343-.013*(u-.5),.004),.00116,8,6)
