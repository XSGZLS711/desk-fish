// 对 Blender 原件的经纬、包边、绣线用同一位移场。以出厂坐标重算，长时间暂停或重新进入不积累形变。
// 窗边的垫子有十一万个点，压得到的只有她身子周围一圈，所以只挪这一圈，法线也只重算挨着它的面。
import * as T from 'three'
import {area,cushions,deformSupport,follows,hollow,leaning,pads,presser,reaches,settled,spread} from './support.mjs'
import {all,smoothNormals} from './normals.mjs'
// 圈子多留的余地。落点挪动不超过这么远，就不用重新圈。
const SLACK=.05
// 碰得到它的几截都没有挪过这么多，就不重算。睡着时只有呼吸在动，差这一点看不出来。靠垫只跟着变暗一点，更不用勤。
const STILL=.0006,HAZE=.003
// 圈出会动的点 near、法线跟着变的点 edge、算这些法线要用到的面 faces。
// 面的另一头还有一圈点 outer，法线会被顺带加乱，算完照原样放回。
function around(kind,{source,index},box){
  const mark=new Uint8Array(source.length/3),near=[],edge=[],outer=[],faces=[]
  for(let i=0,j=0;i<mark.length;i++,j+=3)if(reaches(kind,source[j],source[j+1],source[j+2],box,SLACK)){mark[i]=1;near.push(i)}
  const corners=(f,act)=>{for(let k=0;k<3;k++)act(index[3*f+k])}
  const touching=bit=>{
    const found=[]
    if(near.length)for(let f=0;f<index.length/3;f++)if((mark[index[3*f]]|mark[index[3*f+1]]|mark[index[3*f+2]])&bit)found.push(f)
    return found
  }
  for(const f of touching(1))corners(f,i=>{if(!(mark[i]&2)){mark[i]|=2;edge.push(i)}})
  for(const f of touching(2)){faces.push(f);corners(f,i=>{if(!(mark[i]&6)){mark[i]|=4;outer.push(i)}})}
  const pack=list=>Uint32Array.from(list),pad=pads[kind]
  const ring={box,near:pack(near),edge:pack(edge),outer:pack(outer),faces:pack(faces)}
  const each=act=>near.map(i=>act(source[3*i],source[3*i+1],source[3*i+2]))
  if(cushions[kind]){
    // 每一点挨满的时候往后、往下陷多少。
    ring.give=Float64Array.from(each((x,y,z)=>hollow(kind,x,y,z)).flat())
    ring.net=netted(kind,each((...at)=>at))
    return ring
  }
  // 每个点正上方的面多高，跟着矮几成。
  ring.lid=Float64Array.from(each((x,y)=>Math.max(y,pad.high)))
  if(kind!=='pillow')ring.fall=Float64Array.from(each((x,y)=>follows(kind,y)))
  if(kind==='throw')ring.net=netted(kind,each((x,y,z)=>[x,Math.max(y,pad.high),z]))
  return ring
}
// 针织毯两万七千个点，两只靠垫两万一千个，都是细细的毛线和绣线。在布面上铺一张两厘米的网，只在网上算，每个点照四个角插值。
const NET=.02
function netted(kind,points){
  const {flat,back}=spread(kind),made=new Map(),spots=[],corner=new Uint32Array(4*points.length),share=new Float32Array(4*points.length)
  points.forEach((at,k)=>{
    const [u,v,high]=flat(...at),a=Math.floor(u/NET),b=Math.floor(v/NET),p=u/NET-a,q=v/NET-b
    ;[[a,b,(1-p)*(1-q)],[a+1,b,p*(1-q)],[a,b+1,(1-p)*q],[a+1,b+1,p*q]].forEach(([c,d,part],j)=>{
      const key=(c+1000)*10000+d+1000
      if(!made.has(key)){made.set(key,spots.length);spots.push([c*NET,d*NET,0,0])}
      const n=made.get(key),spot=spots[n]
      corner[4*k+j]=3*n;share[4*k+j]=part
      spot[2]+=high;spot[3]++
    })
  })
  // 网上每个点放在它四周布面的平均高低上。found 里每个点记三样：压多深写成 a+b·高度，还有多暗。
  return {corner,share,spots:spots.map(([u,v,high,many])=>new T.Vector3(...back(u,v,high/many))),found:new Float64Array(3*spots.length)}
}
const outgrown=(a,b)=>b.x0<a.x0-SLACK||b.x1>a.x1+SLACK||b.z0<a.z0-SLACK||b.z1>a.z1+SLACK
const same=(a,b,by)=>a.press.length===b.press.length&&a.much.every((x,i)=>Math.abs(x-b.much[i])<.002)&&a.press.every((c,i)=>{for(const k in c)if(Math.abs(c[k]-b.press[i][k])>by)return false;return true})
export function upholstery(site,groups){
  const meshes=[]
  const v=new T.Vector3()
  for(const [kind,group] of groups){
    group.userData.keep=true
    group.updateWorldMatrix(true,true)
    group.traverse(m=>{
      if(!m.isMesh)return
      m.castShadow=m.receiveShadow=true
      const geo=m.geometry,p=geo.attributes.position,n=geo.attributes.normal
      const local=p.array.slice(),normals=n.array.slice()
      const source=p.clone().applyMatrix4(m.matrixWorld).array,inverse=m.matrixWorld.clone().invert()
      const c=geo.attributes.color??new T.BufferAttribute(new Float32Array(p.count*3).fill(1),3)
      const base=c.array.slice()
      if(!geo.attributes.color)geo.setAttribute('color',c)
      m.material=m.material.clone()
      m.material.vertexColors=true
      // 有人坐着、但还没压到时的样子。挪过的点以它为底，落点走远了也放回它。
      const index=geo.index?.array??all(p.count),idle=local.slice(),flat=normals.slice()
      for(let j=0;j<idle.length;j+=3)v.fromArray(source,j).applyMatrix4(inverse).toArray(idle,j)
      smoothNormals(flat,idle,index,all(index.length/3),all(p.count))
      // 压得最深的地方也不到十二厘米，外接球一次留够，不用每帧重算。
      geo.computeBoundingSphere()
      geo.boundingSphere.radius+=.12
      let top=-Infinity
      for(let j=1;j<source.length;j+=3)top=Math.max(top,source[j])
      meshes.push({kind,source,top:Math.max(top,pads[kind]?.high??0),local,normals,inverse,p,n,c,base,index,idle,flat,ring:null,was:null})
    })
  }
  function lay(mesh,press,s){
    const {kind,top,source,local,normals,inverse,p,n,c,base,index,idle,flat,was}=mesh,cushion=cushions[kind]
    // 悬在它上面、碰不到它的几截怎么动都不相干。
    const on=press?.filter(c=>Math.min(c.ay,c.by)<top),now=press&&{press:on,much:cushion?[leaning(kind,s)]:[s.load,s.recline]}
    if(now?was&&same(was,now,cushion?HAZE:STILL):!was)return
    mesh.was=now&&{...now,press:on.map(c=>({...c}))}
    let whole=!was||!now
    if(whole){p.array.set(now?idle:local);n.array.set(now?flat:normals);c.array.set(base)}
    if(now){
      const box=area(on)
      let {ring}=mesh
      // 靠垫朝着她的那一面总是整片都算，圈好一次就行。
      if(!ring||!cushion&&outgrown(ring.box,box)){
        if(!whole&&ring?.near.length){p.array.set(idle);n.array.set(flat);c.array.set(base);whole=true}
        ring=mesh.ring=around(kind,mesh,box)
      }
      const {near,edge,outer,faces,lid,fall,net,give}=ring,points=p.array,colors=c.array
      if(!near.length&&!whole)return
      const pressing=presser(on,pads[kind]?.far??.05,top),much=now.much[0]
      const shaded=(j,shadow)=>{
        const light=1-shadow,dim=.62*(1-light*light*Math.sqrt(Math.sqrt(light)))
        colors[j]=base[j]*(1-dim);colors[j+1]=base[j+1]*(1-dim*1.03);colors[j+2]=base[j+2]*(1-dim*.96)
      }
      net?.spots.forEach(({x,y,z},i)=>{
        if(cushion)({x,y,z}=deformSupport(kind,v.set(x,y,z),s))
        const w=pressing.at(x,y,z),shadow=pressing.shadow,b=w&&!cushion?(w-pressing.at(x,y-.004,z))/.004:0
        net.found.set([w-b*y,b,shadow],3*i)
      })
      for(let k=0;k<near.length;k++){
        const j=3*near[k]
        v.set(source[j],source[j+1],source[j+2])
        let a=0,b=0,shadow=0
        if(net)for(let q=4*k;q<4*k+4;q++){const f=net.corner[q],part=net.share[q];a+=part*net.found[f];b+=part*net.found[f+1];shadow+=part*net.found[f+2]}
        if(cushion){
          const push=much*give[2*k]
          v.x+=cushion.sin*push;v.z+=cushion.cos*push
          v.y-=much*give[2*k+1]
        }else if(net)v.y-=fall[k]*Math.max(0,a+b*lid[k])
        else{
          const part=fall?fall[k]:follows(kind,v.y,s)
          if(part){v.y-=part*settled(kind,v.x,v.z,pressing.at(v.x,lid[k],v.z),s);({shadow}=pressing)}
        }
        shaded(j,shadow)
        v.applyMatrix4(inverse)
        points[j]=v.x;points[j+1]=v.y;points[j+2]=v.z
      }
      smoothNormals(n.array,p.array,index,faces,edge)
      for(let k=0;k<outer.length;k++){
        const j=3*outer[k]
        n.array[j]=flat[j];n.array[j+1]=flat[j+1];n.array[j+2]=flat[j+2]
      }
    }
    p.needsUpdate=n.needsUpdate=c.needsUpdate=true
  }
  return pose=>{
    const s=pose?.support,press=s?.site===site&&s.press?.length?s.press:null
    for(const mesh of meshes)lay(mesh,press,s)
  }
}
