// 原母版下颌、鬓角和五官不改形。颈根独立连接胸椎与头骨，领内一圈和后颈随椎体，颈上端跟头。
import * as T from 'three'
import {RISE} from '@desk/desktop3d/neck.mjs'
const Q=()=>new T.Quaternion()
const V=(...v)=>new T.Vector3(...v)
function surface(face,material,rings,n,name,source){
  const pos=[],uv=[],indices=[],bone=[],weight=[],colors=[]
  const spine=face.skeleton.bones.findIndex(b=>b.name==='Spine')
  const head=face.skeleton.bones.findIndex(b=>b.name==='Head')
  for(let i=0;i<rings.length;i++){
    const [h,rx,rz,center,t,shade,slope=0]=rings[i]
    for(let j=0;j<n;j++){
      const a=j*2*Math.PI/n,x=Math.sin(a),z=Math.cos(a),k=i*n+j
      const lean=x*x*Math.max(0,1-Math.abs(h-33)/13)
      const cradle=Math.max(0,1-Math.abs(h-48)/14)*Math.sin(2*a)**2
      pos.push(rx*x/200,(h-slope*z-5*lean)/200,(center+rz*z+1.7*cradle)/200)
      uv.push(j/n,i/(rings.length-1))
      bone.push(spine,head,0,0)
      weight.push(1-t,t,0,0)
      const shadeSide=shade*(1-.077*cradle+.042*z)
      colors.push(shadeSide,shadeSide*(.93+.05*shade),shadeSide*(.91+.086*shade))
      if(i){const next=i*n+(j+1)%n;indices.push(k-n,next-n,k,k,next-n,next)}
    }
  }
  if(source){
    // 原生导出时 UV 接缝会拆分顶点。逐点匹配领圈所在层，保留权重和颌下色。
    const mesh=source.getObjectByName('neck_Collar')
    const geo=mesh.geometry
    const v=geo.attributes.position
    const id=geo.index
    const original=pos.slice(),oldBone=bone.slice(),oldWeight=weight.slice(),oldColor=colors.slice()
    for(const list of [pos,indices,uv,bone,weight,colors])list.length=0
    for(let i=0;i<v.count;i++){
      const x=v.getX(i)*5,y=v.getY(i)*5,z=v.getZ(i)*5
      let best=Infinity,k=0
      for(let j=0;j<original.length;j+=3){
        const d=(x-original[j])**2+(y-original[j+1])**2+(z-original[j+2])**2
        if(d<best){best=d;k=j/3}
      }
      if(best>.000001)throw Error('颈圈与肩颌绑定点未对齐')
      pos.push(x,y,z);uv.push(geo.attributes.uv.getX(i),geo.attributes.uv.getY(i))
      bone.push(...oldBone.slice(k*4,k*4+4))
      weight.push(...oldWeight.slice(k*4,k*4+4))
      colors.push(...oldColor.slice(k*3,k*3+3))
    }
    for(let i=0;i<(id?.count??v.count);i++)indices.push(id?id.getX(i):i)
    source.visible=false
  }
  const g=new T.BufferGeometry()
  for(const [key,array,size] of [['position',pos,3],['uv',uv,2],['color',colors,3],['skinWeight',weight,4]])g.setAttribute(key,new T.Float32BufferAttribute(array,size))
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(bone,4))
  g.setIndex(indices);g.computeVertexNormals()
  const p=new T.SkinnedMesh(g,material)
  p.name=name;p.frustumCulled=false;p.castShadow=p.receiveShadow=true
  p.bind(face.skeleton,face.bindMatrix)
  face.parent.add(p)
  const piece=source?.getObjectByName('neck_Poplin')
  if(piece){
    const inset=piece.geometry.clone().scale(5,5,5)
    const n=inset.attributes.position.count
    const weights=new Float32Array(n*4),joints=new Uint16Array(n*4)
    // 领襟跟着胸口，腰侧补的那两截跟着腰带。都跟胸口的话，一弯腰两截就和腰带错开，露出里面的裙身。
    const hips=face.skeleton.bones.findIndex(b=>b.name==='Hips'),side=i=>Math.abs(inset.attributes.position.getX(i))>.5
    for(let i=0;i<n;i++){weights[4*i]=1;joints[4*i]=side(i)?hips:spine}
    inset.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
    inset.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
    const seam=new T.SkinnedMesh(inset,piece.material)
    seam.name='前襟 · 内衬'
    seam.frustumCulled=false;seam.castShadow=seam.receiveShadow=true
    seam.bind(face.skeleton,face.bindMatrix);face.parent.add(seam)
  }
}
export function fitNeck(rig,source){
  // H3.5 原衣身两侧夹在腰带和后背蝴蝶结之间，轻收近腰片，把外襟交还腰带。
  const ease=T.MathUtils.smoothstep
  for(const name of ['33__左侧衣身','34__右侧衣身']){
    const o=rig.root.getObjectByName(name)
    if(!o)continue
    const p=o.geometry.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const pull=ease(-y,.39,.48)*ease(Math.abs(x),.405,.52)
      p.setXYZ(i,x-.027*Math.sign(x)*pull,y,z-.00485*pull)
    }
    p.needsUpdate=true
  }
  // 腿伸进裙腰里的那一截原来整个跟着大腿转，她一弯腰、一屈膝就从裙子侧后方顶出来。大腿根往上慢慢交给胯，和裙腰一起动，
  // 再往大腿中间收细一半，坐下时也不会从围裙前面冒出来。
  for(const [name,middle] of [['10__左腿',.34],['12__右腿',-.34]]){
    const {skeleton,geometry}=rig.root.getObjectByName(name),{position,skinIndex,skinWeight}=geometry.attributes
    const hips=skeleton.bones.findIndex(b=>b.name==='Hips')
    for(let i=0;i<position.count;i++){
      const up=ease(position.getY(i),-1.07,-.82),x=position.getX(i),z=position.getZ(i)
      if(!up)continue
      // 这一截每一点原来只跟大腿这一根骨头。
      skinWeight.setXYZW(i,1-up,up,0,0);skinIndex.setY(i,hips)
      position.setX(i,x+(middle-x)*.5*up);position.setZ(i,z+(.45-z)*.5*up)
    }
    position.needsUpdate=skinWeight.needsUpdate=skinIndex.needsUpdate=true
  }
  const face=rig.root.getObjectByName('09__脸和颈部')
  // 原造型藏在衬领里的喉前小片也绑在头骨。只内收领下的这几毫米，保留下颌轮廓。
  const p=face.geometry.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(y<.266&&Math.abs(x)<.21&&z>.58&&z<.799){
      const t=T.MathUtils.smoothstep(.266-y,0,.04)
      p.setXYZ(i,x*(1-.17*t),y+.035*t,z-.074*t)
    }
  }
  p.needsUpdate=true
  const skin=new T.MeshStandardMaterial({color:0xffd7c6,roughness:.79,vertexColors:true})
  skin.name='暖瓷颈部'
  surface(face,skin,[
    [8, 74, 48, 103, 0, 0.58, 7],
    [23, 75, 49, 104, 0, 0.64, 7],
    [31, 69, 46, 106, 0.025, 0.76, 6],
    [36, 61, 43, 107, 0.098, 0.87, 5],
    [40, 52.5, 40.5, 108, 0.216, 0.93, 3],
    [43, 46, 38, 108, 0.348, 0.91, 2],
    [46, 41.3, 36, 108, 0.476, 0.83, 0],
    [49, 39.5, 35.8, 109, 0.618, 0.76, 0],
    [53, 39.9, 36, 109, 0.81, 0.65, 0],
    [57, 42.8, 38, 110, 0.928, 0.59, 0],
    [62, 47.5, 42, 110, 1, 0.55, 0],
    [74, 53, 47, 111, 1, 0.65, 0],
    [83, 58, 48, 111, 1, 0.71, 0],
  ],32,'颈部 · 锁骨至下颌',source)
  const {Spine:S,Head:H}=rig.bones
  const base=S.getWorldQuaternion(Q())
  const start=H.position.clone()
  const joint=new T.Bone()
  joint.name='Nape'
  joint.position.copy(start).add(V(0,-.217,0).applyQuaternion(base.clone().invert()))
  S.add(joint);joint.add(H)
  rig.bones.Nape=joint
  const seat=start.clone().sub(joint.position)
  const delta=Q(),inv=base.clone().invert()
  return (chest,head,breath=0,lift)=>{
    delta.copy(chest).invert().multiply(head)
    // 颈椎分担转动，注视点仍由原头骨的绝对姿势确定。lift 是枕着枕头时脖子另外弯多少，头朝哪不变。
    const bend=Q().slerp(delta,.39)
    if(lift)bend.premultiply(chest.clone().invert().multiply(lift).multiply(chest))
    joint.quaternion.copy(inv).multiply(bend).multiply(base)
    // 下颌前伸造成的投影落差由颈椎补偿一部分。仰望时让枕骨后收，躺下不改变支撑高度。
    const forward=V(0,0,1).applyQuaternion(delta)
    const rise=Math.tanh(-forward.y*2.43)
    const swivel=forward.x*forward.x
    H.position.copy(seat).add(V(-.024*forward.x,RISE+.086*rise+.011*swivel+.003*breath,-.012+.023*rise).applyQuaternion(inv))
  }
}
