"""星象灯。天球罩由分瓣黄铜冲孔，赤经环、镜筒和准星都是可选实件。"""
from math import pi,sin,cos,atan2,sqrt
from mathutils import Vector
T=pi*2
def mount(c,g):
    for i in range(3):
        a=i*T/3
        c.cylinder(g,'Pad','Walnut',.021,-.294,-.284,(.107*cos(a),.107*sin(a),0),n=24,bevel=.001)
    c.lathe(g,'Burl','Walnut',[(0,-.289),(.13,-.289),(.14,-.286),(.143,-.28),(.142,-.263),(.134,-.256),(.13,-.251),(0,-.251)],n=72)
    for z,r,t in [(-.285,.139,.0018),(-.26,.14,.0022),(-.249,.136,.002),(-.245,.109,.0013)]:
        c.torus(g,'Skirting','Gilt',r,t,z,n=68)
    c.lathe(g,'Compass','Brass',[(.133,-.258),(.138,-.255),(.138,-.25),(.13,-.245),(.109,-.245),(.105,-.248),(.105,-.251)],n=72)
    for i in range(96):
        a=T*i/96
        r=.118 if i%4 else .121
        k=.006 if i%4 else .012
        tick=c.block(g,'Degree','Bronze',(r*cos(a),r*sin(a),-.24498),(k,.00125,.00029),0)
        tick.rotation_euler.z=a
        if not i%8:
            stud=c.screw(g,(.141*cos(a),.141*sin(a),-.272),.0047)
            c.aim(stud,(cos(a),sin(a),0))
    c.lathe(g,'Turntable','Bronze',[(0,-.254),(.101,-.254),(.104,-.241),(.101,-.235),(.095,-.231),(.083,-.231),(.079,-.224),(.072,-.22),(.061,-.213),(.053,-.201),(.041,-.193),(.034,-.179),(.032,-.16),(0,-.158)],n=60)
    for z,r in [(-.236,.101),(-.222,.073),(-.196,.045),(-.185,.035),(-.161,.031)]:
        c.torus(g,'Reeding','Brass',r,.0025,z,n=54)
    for i in range(36):
        a=i*T/36
        c.rod(g,'Knurl','Brass',(.083*cos(a),.083*sin(a),-.23),(.055*cos(a),.055*sin(a),-.207),.0014,6)
def shell(c,g):
    golden=c.obj(g,'PiercedGlobe')
    def unit(a,t,r=.131):
        return (r*cos(t)*cos(a),r*cos(t)*sin(a),r*sin(t))
    # 以 12 条纬线分割，外缘每格等角分割，内缘交错开星形或圆孔，法线沿天球径向。
    for hemi in (-1,1):
        for band in range(6):
            vertices=[];faces=[]
            n=32-4*band;h=(pi/2-.045)/6
            for slot in range(n):
                a=(slot+.5)*T/n;b=hemi*(band+.5)*h
                radius=.0014+.0027*c.rng.random()**2
                midA=a+c.rng.uniform(-.21,.21)*T/n
                midB=b+c.rng.uniform(-.185,.185)*h
                star=c.rng.random()<.219
                start=len(vertices);k=12
                for j in range(k):
                    angle=T*j/k+pi/4
                    cs,sn=cos(angle),sin(angle)
                    sc=max(abs(cs),abs(sn))
                    vertices.append(unit(a+cs*pi/n/sc,b+sn*h*.5/sc))
                    r=radius*(1.63 if star and j%3==0 else .74 if star else 1)
                    vertices.append(unit(midA+r*cs/(.131*cos(midB)),midB+r*sn/.131))
                    vertices.append(unit(midA+r*.92*cs/(.131*cos(midB)),midB+r*.92*sn/.131,.1297))
                    q=start+j*3;e=start+((j+1)%k)*3
                    faces.extend([(q,e,e+1,q+1),(q+1,e+1,e+2,q+2)])
            o=c.mesh(golden,'PiercedGore','SaltBrass',vertices,faces,uvs=[(atan2(y,x)/T+.5,z*3.2+.5) for x,y,z in vertices],smooth=True)
            norms=[Vector(v).normalized() if i%3!=2 else o.data.vertices[i].normal for i,v in enumerate(vertices)]
            o.data.normals_split_custom_set_from_vertices(norms)
            lat=(band+1)*h
            c.torus(golden,'Latitude','Brass',.13085*cos(lat),.00084,hemi*.13085*sin(lat),n=80,k=6)
    c.sphere(g,'Hot','Hot',(0,0,0),(.128,.128,.128),44,24)
    for s in (-1,1):c.cylinder(g,'PolarCap','Gilt',.012,s*.13-.001,s*.13+.001)
    ring=c.obj(g,'Ecliptic')
    ring.rotation_euler.y=.299
    c.torus(ring,'Rim','Bronze',.132,.0038,0,n=72)
    for z in (-.003,.003):c.torus(ring,'Azimuth','Gilt',.132,.0014,z,n=72)
    for i in range(24):
        a=i*T/24
        c.sphere(ring,'Ephemeris','Gilt',(.134*cos(a),.134*sin(a),0),(.0023,.0023,.0023),8,5)
def focus(c,g):
    c.material('Lens',0x24344a,.157,.461)
    for i,axis in enumerate([Vector((-.001+cos(.11),-sin(.11),.037)),Vector(c.ctx.xyz(-2.79*cos(.408)*sin(.869)+2.305,
            2.135+.86*sin(.408)-.038-.699,-2.79*cos(.408)*cos(.869)+.76))]):
        barrel=c.obj(g,'Objective')
        c.aim(barrel,axis)
        c.lathe(barrel,'Bell','Bronze',[(.047,.118),(.048,.125),(.042,.134),(.036,.137),(.035,.154),(.039,.166),(.037,.173),(.028,.176),(.027,.167),(.021,.14)],n=40)
        c.lathe(barrel,'Helicoid','Brass',[(.034,.147),(.036,.148),(.034,.171),(.042,.18),(.041,.188),(.034,.189),(.029,.184),(.029,.177)],n=42)
        for q in range(32):
            a=q*T/32
            c.rod(barrel,'Rib','Gilt',(.036*cos(a),.036*sin(a),.146),(.036*cos(a),.036*sin(a),.168),.0012,6)
        for z,r in [(.123,.049),(.139,.036),(.145,.037),(.171,.036),(.183,.042),(.189,.036)]:
            c.torus(barrel,'Liner','Gilt',r,.0019,z,n=40)
        c.sphere(barrel,'OpticalGlass','Lens',(0,0,.181),(.03,.03,.0068),32,12)
        c.cord(barrel,'Refraction','Sea',[(.022*cos(a*.087+.54),.022*sin(a*.087+.54),.1857) for a in range(16)],.00064)
        c.cord(barrel,'Glint','Ivory',[(.019*cos(a*.113+1.),.019*sin(a*.113+1.),.1865) for a in range(6)],.00042)
        c.torus(barrel,'Antireflective','Midnight',.028,.0012,.185)
def create(c):
    c.section('StarProjector')
    g=c.obj(c.ctx.root,'Projector',p=c.ctx.xyz(*c.ctx.layout['lamp']))
    mount(c,g);shell(c,g);focus(c,g)
    yoke=c.obj(g,'Meridian')
    yoke.rotation_euler.z=1.27
    path=lambda r:[(r*cos(i*pi/60),0,-r*sin(i*pi/60)) for i in range(61)]
    c.cord(yoke,'Arm','Bronze',path(.16),.0114,3)
    for r in [.152,.166]:c.cord(yoke,'Band','Gilt',path(r),.0026,2)
    for s in (-1,1):
        c.rod(yoke,'Bearing','Brass',(s*.126,0,0),(s*.17,0,0),.018,28)
        c.rod(yoke,'Crystal','Midnight',(s*.17,0,0),(s*.175,0,0),.011,24)
        o=c.screw(yoke,(s*.175,0,0),.008)
        c.aim(o,(s,0,0))
