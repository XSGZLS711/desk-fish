"""门边小鲸。使用 Tripo 原件减面的表皮与双鳍，软墩保持上一版尺寸。"""
from pathlib import Path
from math import pi, tau, sin, cos, sqrt, hypot, exp, atan2, acos
import sys
from mathutils import Vector

if str(Path(__file__).parent) not in sys.path:
    sys.path.insert(0,str(Path(__file__).parent))
from textile import Atelier,clamp,ease,curve

YAW=atan2(.907,-.42)
C,S=cos(YAW),sin(YAW)
RAISE=.053

def pouf(w,root,h):
    w.section('Ottoman')
    blue=w.mat('MarineCord',0x526c9d,.89,0,'knit',.56)
    dark=w.mat('Foot',0x283448,.77,0,'velour')
    linen=w.mat('FlourSack',0xffe5cd,.909,0,'canvas',.63)
    pale=w.mat('CottonRope',0xebb880,.85,0,'knit',.51)
    rope=w.mat('RopeShade',0xc78d55,.86,0,'knit',.47)
    def edge(u,v):
        a=u*tau;k=ease(v)
        bead=(.5+.5*cos(a*63+.08*sin(pi*v)))**.5
        r=.215+.034*sin(v*pi)**.63+.0076*bead-.0008*cos(a*4+v*pi)
        return (r*cos(a),.011+(h-.093)*v,r*sin(a))
    w.panel('Corduroy',root,blue,378,16,edge,(27,4),reverse=True,cap=True)
    w.ball('FeltFoot',root,dark,(0,.019,0),(.216,.019,.216),52,(8,2))
    # 叠层面芯、均分的包子褶、弧面接触色交由运行时沿实际形状补上。
    pad=w.node('Pad',root,(0,h-.057,0))
    def pillow(u,v):
        a=tau*u;b=pi*(.5-v)
        t=cos(b)*.226
        pinch=(.5+.5*cos(18*a))**5*ease((t-.145)/.068)
        r=t-.0042*pinch
        return r*cos(a),(.057-.009*pinch)*sin(b),r*sin(a)
    w.panel('TuftedTop',pad,linen,180,32,pillow,(22,5))
    for name,y in [('FootBand',.018),('SeatBand',h-.088)]:
        g=w.node(name,root,(0,y,0))
        w.rope(name+'Cord',g,rope,lambda u:(.222*cos(u*tau),0,.222*sin(u*tau)),.009,120,7)
        for k in range(3):
            def lay(u):
                a=tau*u
                b=71*a+tau*k/3
                r=.226+.0045*cos(b)
                return r*cos(a),.0045*sin(b),r*sin(a)
            w.rope(name+'Ply'+str(k),g,pale if k<2 else rope,lay,.0055,426,6)

def build(ctx):
    w=Atelier(ctx)
    spot=ctx.layout['plush']
    h=spot['y']
    ottoman=w.node('Pouf',p=(spot['x'],0,spot['z']))
    pouf(w,ottoman,h+RAISE)
    w.section('Companion')
    root=w.node('Companion',p=(spot['x']-.054,h,spot['z']-.016),yaw=YAW)
    from breaching import whale
    whale(w,root,C,S)
