"""小屋专用颈圈。尺寸来自 H3.5 下颌、肩尖与领窝的实际间距。根下放宽，顶部沿颌下线收细。"""
from math import sin, cos, tau
from textile import Atelier
RINGS=(
 (8, 74, 48, 103, 0, 0.58, 7),
 (23, 75, 49, 104, 0, 0.64, 7),
 (31, 69, 46, 106, 0.025, 0.76, 6),
 (36, 61, 43, 107, 0.098, 0.87, 5),
 (40, 52.5, 40.5, 108, 0.216, 0.93, 3),
 (43, 46, 38, 108, 0.348, 0.91, 2),
 (46, 41.3, 36, 108, 0.476, 0.83, 0),
 (49, 39.5, 35.8, 109, 0.618, 0.76, 0),
 (53, 39.9, 36, 109, 0.81, 0.65, 0),
 (57, 42.8, 38, 110, 0.928, 0.59, 0),
 (62, 47.5, 42, 110, 1, 0.55, 0),
 (74, 53, 47, 111, 1, 0.65, 0),
 (83, 58, 48, 111, 1, 0.71, 0),
)
SEG=32

def skin(w,parent,scale=1):
    material=w.mat('Porcelain',0xffd7c6,.79)
    def at(u,v):
        h,x,z,center,t,shade,slope=RINGS[round(v*(len(RINGS)-1))]
        a=tau*u
        # 颈根沿左右锁骨下滑，较窄的喉侧有小段连续转折。
        lean=sin(a)**2*max(0,1-abs(h-33)/13)
        cradle=max(0,1-abs(h-48)/14)*sin(2*a)**2
        return x*sin(a)*scale/1000,(h-slope*cos(a)-5*lean)*scale/1000,(center+z*cos(a)+1.7*cradle)*scale/1000
    result=w.panel('Collar',parent,material,SEG,len(RINGS)-1,at)
    return result

def backing(w,parent,scale=1):
    # 白襟与花边的内侧夹层，封住原来轮廓裁切后在锁骨和腰线露出的开口。
    knots=[(-.486,.256,.891),(-.418,.258,.903),(-.318,.262,.906),(-.202,.275,.881),
           (-.086,.293,.832),(.048,.313,.768),(.111,.326,.694),(.165,.336,.631),(.193,.34,.574)]
    lining=w.mat('Poplin',0xf4e9ed,.804)
    def panel(u,v):
        y,x,z=knots[round(v*(len(knots)-1))]
        h=(u-.5)*.185
        s=scale/5
        return ((x+h)*s,y*s,(z-.52*h-.0015*sin(tau*u))*s)
    # 与同色围裙拼接的两段侧腰带。原来的带身绕到腰侧断开，露出里面的海军蓝裙身。
    verts=[];faces=[];uv=[]
    def add_sheet(fn,cols,rows):
        first=len(verts)
        for j in range(rows+1):
            for i in range(cols+1):
                verts.append(fn(i/cols,j/rows))
                if j==rows or i==cols:continue
                k=first+j*(cols+1)+i
                faces.append((k,k+1,k+cols+2,k+cols+1))
                uv.append([((i+du)/cols,(j+dv)/rows) for du,dv in ((0,0),(1,0),(1,1),(0,1))])
    add_sheet(panel,7,len(knots)-1)
    for side in [1,-1]:
        def binding(u,v):
            z=.571+side*(.5-u)*.167
            h=(v-.5)*.125-.53
            x=.574-.17*(h+.53)-2.6*(z-.55)**2
            f=scale/5
            return side*x*f,h*f,z*f
        add_sheet(binding,9,5)
    return w.mesh('Poplin',parent,lining,verts,faces,uv)

def build(ctx):
    w=Atelier(ctx)
    skin(w,ctx.root)
    backing(w,ctx.root)
