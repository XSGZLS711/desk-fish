// 皮鞋原来和脚长在一起，脱不下来。这里给每只鞋单独接一根骨头，平时套在脚上，脱了就留在原地；鞋里补一只穿着袜子的脚。
// 尺寸都是模型站直时的坐标，一个单位合 20 厘米。
import * as T from 'three'
import {rotate} from '@desk/room3d/actor/rig.mjs'
const {min,max,exp,log,hypot,PI}=Math
const {smoothstep:smooth,lerp:mix}=T.MathUtils
const sides={L:{sign:1,shoe:'29__左皮鞋',sock:'32__左长袜',number:32},R:{sign:-1,shoe:'28__右皮鞋',sock:'20__右长袜',number:20}}
// 袜脚是脚踝、脚跟、脚掌三块揉在一起，比鞋里头小一圈，上面一截收细了藏在长袜里。
const ankle=[.367,-3.02,.292],heel=[.365,-3.245,.262],ball=[.372,-3.325,.60]
function inside(x,y,z){
  const a=hypot(x-ankle[0],y-max(-3.22,Math.min(-2.94,y)),z-ankle[2])-.150-.047*(1-smooth(y,-3.03,-2.93))
  const b=hypot(x-heel[0],y-heel[1],z-heel[2])-.188
  const u=hypot((x-ball[0])/.205,(y-ball[1])/.118,(z-ball[2])/.245),c=(u-1)*.13
  return -.055*log(exp(-a/.055)+exp(-b/.055)+exp(-c/.055))
}
const middle=new T.Vector3(.367,-3.235,.36)
// 鞋面上画着白袜子的地方是 1，皮子是 0。
const bare=(color,i)=>smooth((color.getX(i)+color.getY(i)+color.getZ(i))/3,.14,.42)
/** 站在脚心朝一个方向看，鞋面有多远，是皮子还是露出来的袜子。三角形先按方向粗筛一遍，四千多个面也只要几毫秒。 */
function leather({geometry:{index,attributes:{position,color}}},from){
  const faces=[]
  for(let i=0;i<index.count;i+=3){
    const ids=[0,1,2].map(k=>index.getX(i+k)),corners=ids.map(k=>new T.Vector3().fromBufferAttribute(position,k)),rays=corners.map(v=>v.clone().sub(from).normalize())
    const axis=rays[0].clone().add(rays[1]).add(rays[2]).normalize()
    faces.push({corners,axis,wide:min(...rays.map(r=>r.dot(axis)))-1e-4,white:ids.reduce((sum,k)=>sum+bare(color,k)/3,0)})
  }
  const ray=new T.Ray(from),hit=new T.Vector3()
  return way=>{
    let far=0,white=0
    ray.direction.copy(way)
    for(const f of faces){
      if(way.dot(f.axis)<f.wide||!ray.intersectTriangle(...f.corners,false,hit))continue
      const d=hit.distanceTo(from)
      if(d>far){far=d;white=f.white}
    }
    return far?{far,white}:null
  }
}
// 从脚心朝四面八方找皮肤，格子照立方体的六个面铺，粗细均匀。脚收在鞋里，不从鞋帮透出来。
// snug 是还穿着时的样子：脚背把鞋撑满，鞋口露白的地方正好贴着原来画的袜子，脱的那一下看不出换过。抽出来才变回 slim。
const N=13
function foot(sign,shoe){
  const from=middle.clone(),at=new Map(),slim=[],snug=[],index=[],wall=leather(shoe,from.clone().setX(sign*from.x))
  const put=(x,y,z)=>{
    const key=[x,y,z].map(v=>Math.round(v*1e4)).join()
    if(!at.has(key)){
      const d=new T.Vector3(x,y,z).normalize()
      let near=0,far=1
      for(let i=0;i<30;i++){const m=(near+far)/2;if(inside(from.x+d.x*m,from.y+d.y*m,from.z+d.z*m)<0)near=m;else far=m}
      const skin=wall(d.clone().setX(sign*d.x))
      at.set(key,slim.length/3)
      const lay=(points,r)=>points.push(sign*(from.x+d.x*r),from.y+d.y*r,from.z+d.z*r)
      if(skin)near=min(near,skin.far-.022)
      lay(slim,near)
      lay(snug,skin?mix(near,skin.far-mix(.022,.002,smooth(skin.white,.25,.65)),smooth(.31*d.y+.95*d.z,.35,.7)):near)
    }
    return at.get(key)
  }
  const bend=i=>Math.tan((2*i/N-1)*PI/4)
  for(const [n,u,v] of [[0,1,2],[1,2,0],[2,0,1]])for(const s of [-1,1])for(let i=0;i<N;i++)for(let j=0;j<N;j++){
    const q=(a,b)=>{const p=[0,0,0];p[n]=s;p[u]=bend(a);p[v]=bend(b);return put(...p)}
    const [a,b,c,d]=[q(i,j),q(i+1,j),q(i+1,j+1),q(i,j+1)]
    index.push(...s*sign>0?[a,b,c,a,c,d]:[a,c,b,a,d,c])
  }
  const geometry=new T.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position',new T.Float32BufferAttribute(slim,3))
  geometry.computeVertexNormals()
  return {geometry,slim,snug}
}
/**
 * 在 createRig 以前调用，新骨头才会和别的骨头一起记下站直时的位置。
 * 返回的函数每一格调用一次：left.L、left.R 是脱在哪儿（位置和朝向同脚印一样写），没脱就不给。
 */
export function loosenShoes(root){
  root.updateMatrixWorld(true)
  const feet={}
  for(const [side,{sign,shoe,sock,number}] of Object.entries(sides)){
    const long=root.getObjectByName(sock),{skeleton}=long,{bones,boneInverses}=skeleton
    const own=bones.findIndex(b=>b.name==='Foot'+side),shin=bones.findIndex(b=>b.name==='Shin'+side),bone=new T.Bone()
    bone.name='Shoe'+side
    bones[own].add(bone)
    bone.updateWorldMatrix(true,false)
    const loose=bones.push(bone)-1
    boneInverses.push(boneInverses[own].clone())
    skeleton.init()
    const pieces=[]
    root.traverse(mesh=>{
      if(!mesh.isSkinnedMesh||mesh.name!==shoe&&!mesh.name.startsWith('皮鞋_'))return
      const joint=mesh.geometry.attributes.skinIndex
      if(joint.getX(0)!==own)return
      for(let i=0;i<joint.array.length;i++)if(joint.array[i]===own)joint.array[i]=loose
      joint.needsUpdate=true
      pieces.push(mesh)
    })
    // 脚背上露出来的那块白袜子是画在鞋上的。脱下来时它陷进去、暗下去，看着就是空鞋口。
    const {position,color}=root.getObjectByName(shoe).geometry.attributes
    const worn=[position.array.slice(),color.array.slice()],empty=[position.array.slice(),color.array.slice()]
    for(let i=0;i<position.count;i++){
      const w=bare(color,i)
      if(!w)continue
      empty[0][3*i+1]-=.085*w
      const full=color.normalized?65535:1
      ;[.012,.012,.052].forEach((c,k)=>{const j=i*color.itemSize+k;empty[1][j]+=w*(c*full-empty[1][j])})
    }
    // 长袜的底边原来藏在鞋里，这里收进袜脚里面，脚踝处看不出接缝。
    const cuff=long.geometry.attributes.position
    for(let i=0;i<cuff.count;i++){
      const w=.24*(1-smooth(cuff.getY(i),-3.07,-2.97))
      if(w)cuff.setXYZ(i,cuff.getX(i)+w*(sign*ankle[0]-cuff.getX(i)),cuff.getY(i),cuff.getZ(i)+w*(ankle[2]-cuff.getZ(i)))
    }
    cuff.needsUpdate=true
    const {geometry,slim,snug}=foot(sign,root.getObjectByName(shoe)),{count}=geometry.attributes.position,p=geometry.attributes.position
    const all=(Kind,read)=>new T.BufferAttribute(Kind.from({length:4*count},(_,i)=>read(i>>2,i&3)),4)
    const tone=long.geometry.attributes.color,low=(()=>{let k=0;for(let i=1;i<tone.count;i++)if(long.geometry.attributes.position.getY(i)<long.geometry.attributes.position.getY(k))k=i;return k})()
    const paint=new Float32Array(count*3)
    for(let i=0;i<count;i++)for(let k=0;k<3;k++)paint[3*i+k]=tone.getComponent(low,k)
    geometry.setAttribute('color',new T.BufferAttribute(paint,3))
    // 脚踝以上跟着小腿走，几成跟小腿、几成跟脚和长袜同样高的地方一样。
    const held=long.geometry.attributes,levels=[]
    for(let i=0;i<cuff.count;i++){
      let w=0
      for(let k=0;k<4;k++)if(held.skinIndex.getComponent(i,k)===own)w+=held.skinWeight.getComponent(i,k)
      const row=Math.floor((cuff.getY(i)+3.2)/.03);(levels[row]??=[]).push(w)
    }
    const share=levels.map(row=>row?row.reduce((a,b)=>a+b)/row.length:null)
    const calf=i=>{const y=p.getY(i),row=max(0,Math.floor((y+3.2)/.03));return y<-3.13?0:1-(share[row]??share[row+1]??1)}
    geometry.setAttribute('skinIndex',all(Uint16Array,(i,k)=>[own,shin,0,0][k]))
    geometry.setAttribute('skinWeight',all(Float32Array,(i,k)=>[1-calf(i),calf(i),0,0][k]))
    const mesh=new T.SkinnedMesh(geometry,long.material)
    // 名字里的数字是裁片编号，和同一侧的长袜一样织。
    mesh.name=number+'·袜脚'
    mesh.visible=false
    long.parent.add(mesh)
    mesh.bind(skeleton,long.bindMatrix)
    // 脚背上搭着鞋带的那一点，在脚踝骨头里的位置。它离开鞋多远，就是抽出来几成。
    const bind=boneInverses[own].clone().multiply(long.bindMatrix),strap=new T.Vector3(sign*.367,-3.12,.60).applyMatrix4(bind)
    // 皮子上每个点本来就陷在脚里多深。抽的时候脚跟撑到后帮，多出来的那些由皮子让开。
    const hide=[]
    for(let i=0;i<position.count;i++){
      const held=max(0,-inside(sign*position.getX(i),position.getY(i),position.getZ(i)))
      if(!bare(color,i)&&held<.06)hide.push([i,held])
    }
    feet[side]={bone,mesh,position,color,worn,empty,slim,snug,strap,hide,sign,bind,free:bind.clone().invert(),out:0,rest:bones[own].getWorldQuaternion(new T.Quaternion()),scale:bones[own].getWorldScale(new T.Vector3())}
  }
  const target=new T.Matrix4(),size=new T.Vector3(),spot=new T.Vector3(),across=new T.Matrix4(),back=new T.Matrix4(),unit=root.scale.x
  // out 是抽出来几成：袜脚从撑满鞋变回自己的样子，鞋口里画的白袜子陷下去、暗下去。
  const wear=(f,out,moving)=>{
    if(f.out===out&&!moving&&!f.moving)return
    f.moving=moving
    const {position,color,worn,empty,sign}=f,k=smooth(out,0,.75)
    if(f.out!==out){
      const skin=f.mesh.geometry.attributes.position
      for(let i=0;i<skin.array.length;i++)skin.array[i]=mix(f.snug[i],f.slim[i],out)
      for(let i=0;i<color.array.length;i++)color.array[i]=mix(worn[1][i],empty[1][i],k)
      skin.needsUpdate=color.needsUpdate=true
      f.out=out
    }
    for(let i=0;i<position.array.length;i++)position.array[i]=mix(worn[0][i],empty[0][i],k)
    if(moving){
      const p=position.array,core=size.set(sign*heel[0],heel[1],heel[2]).applyMatrix4(back.copy(across).invert())
      for(const [i,held] of f.hide){
        const x=p[3*i],y=p[3*i+1],z=p[3*i+2],dx=x-core.x,dz=z-core.z,far=max(1e-4,hypot(dx,dz))
        let push=0,room=0
        for(let n=0;n<4;n++){
          spot.set(x+push*dx/far,y,z+push*dz/far).applyMatrix4(across)
          const deep=-inside(sign*spot.x,spot.y,spot.z)-held*max(0,1-push/.02)
          if(!n)room=.032*smooth(deep,0,.03)
          if(!(deep+room>0)||!room)break
          push+=deep+room
        }
        p[3*i]+=push*dx/far;p[3*i+2]+=push*dz/far
      }
    }
    position.needsUpdate=true
  }
  return left=>{
    for(const side of ['L','R']){
      const f=feet[side],{bone,rest,scale,strap}=f,at=left?.[side]
      f.mesh.visible=!!at
      if(at){
        target.compose(at.position,rotate(at.pitch,at.yaw,at.roll??0).multiply(rest),size.copy(scale).multiplyScalar(root.scale.x/unit))
        bone.parent.updateWorldMatrix(true,false)
        target.premultiply(bone.parent.matrixWorld.clone().invert()).decompose(bone.position,bone.quaternion,bone.scale)
        const drift=spot.copy(strap).applyMatrix4(target).distanceTo(strap)*bone.parent.getWorldScale(size).x
        across.multiplyMatrices(f.free,target).multiply(f.bind)
        wear(f,smooth(drift,.002,.030),drift>.001&&drift<.14)
      }else{bone.position.set(0,0,0);bone.quaternion.identity();bone.scale.set(1,1,1);wear(f,0,false)}
    }
  }
}
