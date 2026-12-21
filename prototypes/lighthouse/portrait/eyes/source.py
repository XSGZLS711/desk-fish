"""只读原始站姿模型的坐标、面片和形态位移，用于沿脸截面复测。局部 1 单位为 200 mm。"""
import json,struct,math
class Source:
 def __init__(self,path):
    self.data=path.read_bytes()
    n=struct.unpack_from('<I',self.data,12)[0]
    self.doc=json.loads(self.data[20:20+n])
    self.base=28+n
    self.parts={o['name']:self.doc['meshes'][o['mesh']] for o in self.doc['nodes'] if 'mesh' in o}
 def read(self,i):
    a=self.doc['accessors'][i]
    b=self.doc['bufferViews'][a['bufferView']]
    form={5120:'b',5121:'B',5122:'h',5123:'H',5125:'I',5126:'f'}[a['componentType']]
    fmt=struct.Struct('<'+form*{'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']])
    off=self.base+b.get('byteOffset',0)+a.get('byteOffset',0)
    return [fmt.unpack_from(self.data,off+j*b.get('byteStride',fmt.size)) for j in range(a['count'])]
 def mesh(self,k,close=0,down=0):
    m=self.parts[next(n for n in self.parts if n.startswith(k))]
    p=m['primitives'][0]
    pos=self.read(p['attributes']['POSITION'])
    for name,shape in zip(m.get('extras',{}).get('targetNames',[]),p.get('targets',[])):
     w={'闭眼':close,'看平板':down}.get(name,0)
     if not w:continue
     pos=[tuple(x+w*y for x,y in zip(a,b)) for a,b in zip(pos,self.read(shape['POSITION']))]
    ind=[i for (i,) in self.read(p['indices'])]
    return [tuple(x*200 for x in v) for v in pos],list(zip(ind[::3],ind[1::3],ind[2::3]))
class Section:
 def __init__(self,vertices,faces):
    self.bins={}
    for a,b,c in faces:
     x,y,z=vertices[a];u,v,w=vertices[b];r,s,t=vertices[c]
     d=(u-x)*(s-y)-(v-y)*(r-x)
     if abs(d)<1e-8:continue
     f=(x,y,z,(s-y)/d,(x-r)/d,(y-v)/d,(u-x)/d,w-z,t-z)
     for i in range(int(min(x,u,r))//8,int(max(x,u,r))//8+1):
      for j in range(int(min(y,v,s))//8,int(max(y,v,s))//8+1):
       self.bins.setdefault((i,j),[]).append(f)
 def depth(self,x,y):
    zs=[]
    for x0,y0,z0,u,v,r,s,w,t in self.bins.get((int(x)//8,int(y)//8),()):
     a=(x-x0)*u+(y-y0)*v;b=(x-x0)*r+(y-y0)*s
     if a>=-1e-5 and b>=-1e-5 and a+b<=1.00001:zs.append(z0+w*a+t*b)
    return max(zs,default=-1000)
