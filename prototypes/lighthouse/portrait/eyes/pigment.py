"""母工程里预览人物的虹膜：B3 眼型、色阶及反射。局部坐标单位毫米，y 朝上。房间里的眼睛和桌面挂件是同一双，不用这里。"""
import numpy as np
from numpy import sin,cos,hypot,exp
def smooth(a,b,t):
    q=np.clip((t-a)/(b-a),0,1)
    return q*q*(3-2*q)
def mix(a,b,q):
    return np.asarray(a)+(np.asarray(b)-np.asarray(a))*q[...,None]
def add(base,c,a):return base+np.asarray(c)*a[...,None]
def spot(x,y,a,b):return exp(-((x/a)**2+(y/b)**2))
def oval(x,y,a,b):return 1-smooth(.971,1.029,hypot(x/a,y/b))
def center(side):return side*(79.29-2.13*.12)-3.127753,701-542.86+.84*.216+2.29*.48
def water(x,y,side):
    x0,y0=center(side)
    px=side*(x-x0);py=y0-y
    u=(px+.043*py)/33.48;v=py/41.23
    r=hypot(u,v);a=np.arctan2(v,u)
    white=mix((1.,.942,.912),(.599,.475,.631),smooth(149.,198.,y))
    s=sin(12*a+.67*side+1.3*cos(9*r))*sin(7*a-1.7*side)
    w=cos(7*v+sin(u*8)+.71*side)*sin(u*13+cos(v*8)+1.3*side)
    m=sin(26*u+1.2*cos(v*23+side))*sin(v*29+sin(28*u))
    depth=v+.034*s+.042*w+.027*m
    ice=1-smooth(.80,.99,r+.024*w)
    ring=mix((.136,.086,.232),(.171,.283,.632),smooth(-.17,.89,v))
    dye=mix((.109,.064,.184),(.329,.266,.583),smooth(-.87,.056,depth))
    dye=mix(dye,(.232,.452,.851),smooth(.03,.53,depth))
    tide=smooth(.157,.92,depth+.195*u*u)
    dye=mix(dye,(.331,.689,.944),tide)
    dye=add(dye,(.118,.067,.202),spot(u-.57,v-.042,.219,.359))
    dye=add(dye,(.096,.151,.192),spot(u+.34,v-.142,.331,.507))
    dye=add(dye,(.29,.167,.113),spot(u+.1,v-.714,.551,.218))
    dye=add(dye,(.098,.071,.091),(w*.38+s*.26+m*.49)*(.27+.73*tide))
    iris=mix(ring,dye,ice)
    qy=py-1.32;qx=px+1.36+.056*qy
    dilate=1+.136*.216-.067*.12+.064*.48
    core=mix((.106,.051,.134),(.27,.179,.454),smooth(-.33,.28,v))
    core=add(core,(.178,.122,.124),spot(qx-1.32,qy-2.7,4.9,6.87))
    iris=mix(iris,core,oval(qx,qy,9.23*dilate,13.74*dilate))
    rx=px-.16*side*3.127753+1.04*side;ry=py+.69*side
    hx=rx+11.31;hy=ry+11.9
    hx,hy=.908*hx-.418*hy,.418*hx+.908*hy
    hx+=.043*(hy*hy-14)
    glint=((np.abs(hx)/(6.73-.46*side))**2.54+(np.abs(hy)/(6.24-.41*side))**2.54)**(1/2.54)
    iris=add(iris,(.178,.225,.281) if side<0 else (.307,.248,.207),spot(hx,hy,10.71,9.33))
    iris=mix(iris,(1.173,1.118,1.07),1-smooth(.741,1.148,glint))
    iris=add(iris,(.258,.237,.318),spot(rx-14.31,ry+13.62,9.73,6.13))
    iris=mix(iris,(.89,.874,1.035),oval(rx-14.31,ry+13.62,3.3+.36*side,3.16+.54*side))
    iris=add(iris,(.51,.41,.26),oval(rx-18.16,ry+2.83,1.18,1.57))
    iris=add(iris,(.31,.27,.179),oval(rx-18.39,ry-13.62,1.41,2.53))
    iris=add(iris,(.158,.114,.154),spot(u+.39,v-.634,.19,.095))
    return np.clip(mix(white,iris,oval(u,v,1.,1.)),0.,1.)
def swatch(rows,side):
    p=np.array([a[0] for a in rows])
    c=water(p[:,0],p[:,1],side)
    linear=np.where(c<.04045,c/12.92,((c+.055)/1.055)**2.4)
    return np.column_stack((linear,np.ones(len(p))))
