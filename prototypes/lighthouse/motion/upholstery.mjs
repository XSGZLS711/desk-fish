// 对 Blender 原件的经纬、包边、绣线用同一位移场。以出厂坐标重算，长时间暂停或重新进入不积累形变。
// 窗边的垫子有十一万个点，压得到的只有她身子周围一圈，所以只挪这一圈，法线也只重算挨着它的面。
import * as T from 'three'
import {area,cushions,deformSupport,dimmed,follows,hollow,leaning,pads,presser,reaches,settled,slumped,spread,steady} from './support.mjs'
import {all,smoothNormals} from './normals.mjs'
// 圈子多留的余地。落点挪动不超过这么远，就不用重新圈。
const SLACK=.05
// 碰得到它的几截都没有挪过这么多，就不重算。睡着时只有呼吸在动，差这一点看不出来。靠垫只跟着变暗一点，更不用勤。
const STILL=.0006,HAZE=.003
// 坐稳、躺平了几成变了不到 REST，靠垫挨着几成变了不到 LEAN，也不重算，靠垫最多差四分之一毫米。靠垫上暗影变了不到 DULL 就不改颜色。
const REST=.002,LEAN=.008,DULL=.0005
// 圈出会动的点 near、法线跟着变的点 edge、算这些法线要用到的面 faces。
// 面的另一头还有一圈点 outer，法线会被顺带加乱，算完照原样放回。
// 头一回坐下、躺下的那一格就要圈好几张，点又多，所以都用定长的数组，不一个点拆一个小数组。
function around(kind,{source,index},box){
  const count=source.length/3,mark=new Uint8Array(count),list=new Uint32Array(Math.max(count,index.length/3))
  let n=0
  const cut=()=>{const all=list.slice(0,n);n=0;return all}
  for(let i=0,j=0;i<count;i++,j+=3)if(reaches(kind,source[j],source[j+1],source[j+2],box,SLACK)){mark[i]=1;list[n++]=i}
  const near=cut(),ring={box,near}
  // 挨着会动的点的面，它的三个角。
  if(near.length)for(let f=0;f<index.length;f+=3)if((mark[index[f]]|mark[index[f+1]]|mark[index[f+2]])&1)for(let k=f;k<f+3;k++){
    const i=index[k]
    if(!(mark[i]&2)){mark[i]|=2;list[n++]=i}
  }
  ring.edge=cut()
  if(near.length)for(let f=0;f<index.length;f+=3)if((mark[index[f]]|mark[index[f+1]]|mark[index[f+2]])&2)list[n++]=f/3
  ring.faces=cut()
  for(let g=0;g<ring.faces.length;g++)for(let k=3*ring.faces[g],end=k+3;k<end;k++){
    const i=index[k]
    if(!(mark[i]&6)){mark[i]|=4;list[n++]=i}
  }
  ring.outer=cut()
  const at=new Float64Array(3*near.length)
  if(cushions[kind]){
    // 每一点挨满的时候往后、往下陷多少。
    ring.give=new Float64Array(2*near.length)
    for(let k=0;k<near.length;k++){
      const j=3*near[k],[back,down]=hollow(kind,source[j],source[j+1],source[j+2])
      ring.give[2*k]=back;ring.give[2*k+1]=down
      at[3*k]=source[j];at[3*k+1]=source[j+1];at[3*k+2]=source[j+2]
    }
    ring.net=netted(kind,at)
    return ring
  }
  // 每个点正上方的面多高，跟着矮几成。
  ring.lid=new Float64Array(near.length);ring.fall=new Float64Array(near.length)
  for(let k=0;k<near.length;k++){
    const j=3*near[k],y=source[j+1]
    ring.lid[k]=Math.max(y,pads[kind].high);ring.fall[k]=follows(kind,y)
    at[3*k]=source[j];at[3*k+1]=ring.lid[k];at[3*k+2]=source[j+2]
  }
  if(kind==='throw')ring.net=netted(kind,at)
  return ring
}
// 针织毯两万七千个点，两只靠垫两万一千个，都是细细的毛线和绣线。在布面上铺一张两厘米的网，只在网上算，每个点照四个角插值。
// at 里三个数一个点。
const NET=.02
function netted(kind,at){
  const {flat,back}=spread(kind),many=at.length/3,corner=new Uint32Array(4*many),share=new Float32Array(4*many),spots=[]
  // 先摊平，看看网要铺多大，网上哪一格是第几个点记在 made 里。
  const spot=new Float64Array(at.length)
  let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity
  for(let k=0;k<at.length;k+=3){
    const [u,v,high]=flat(at[k],at[k+1],at[k+2]),a=Math.floor(u/NET),b=Math.floor(v/NET)
    spot[k]=u;spot[k+1]=v;spot[k+2]=high
    a0=Math.min(a0,a);a1=Math.max(a1,a);b0=Math.min(b0,b);b1=Math.max(b1,b)
  }
  const wide=a1-a0+2,made=many?new Int32Array(wide*(b1-b0+2)).fill(-1):null
  for(let k=0;k<many;k++){
    const u=spot[3*k],v=spot[3*k+1],a=Math.floor(u/NET),b=Math.floor(v/NET),p=u/NET-a,q=v/NET-b
    for(let j=0;j<4;j++){
      const c=a+(j&1),d=b+(j>>1),cell=(d-b0)*wide+c-a0
      if(made[cell]<0){made[cell]=spots.length;spots.push([c*NET,d*NET,0,0])}
      const n=made[cell]
      corner[4*k+j]=4*n;share[4*k+j]=(j&1?p:1-p)*(j>>1?q:1-q)
      spots[n][2]+=spot[3*k+2];spots[n][3]++
    }
  }
  // 网上每个点放在它四周布面的平均高低上。found 里每个点记四样：压多深写成 a+b·高度，有多暗，连着四周塌了多少。靠垫只用得着有多暗，stale 是哪几个点的暗影这一回变了。
  return {corner,share,spots:spots.map(([u,v,high,many])=>new T.Vector3(...back(u,v,high/many))),found:new Float64Array(4*spots.length),stale:new Uint8Array(4*spots.length)}
}
const outgrown=(a,b)=>b.x0<a.x0-SLACK||b.x1>a.x1+SLACK||b.z0<a.z0-SLACK||b.z1>a.z1+SLACK
const same=(a,b,by,part)=>a.press.length===b.press.length&&a.version===b.version&&a.much.every((x,i)=>Math.abs(x-b.much[i])<part)&&a.press.every((c,i)=>{for(const k in c)if(Math.abs(c[k]-b.press[i][k])>by)return false;return true})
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
  // 法线只重算 edge 这些点，外面一圈顺带加乱的照原样放回。
  function smooth({p,n,index,flat},{edge,outer,faces}){
    smoothNormals(n.array,p.array,index,faces,edge)
    for(let k=0;k<outer.length;k++){
      const j=3*outer[k]
      n.array[j]=flat[j];n.array[j+1]=flat[j+1];n.array[j+2]=flat[j+2]
    }
  }
  // 靠垫哪一处陷得深是定好的，变的只有挨着几成。她挪过来、靠上去的时候才变；坐着只有暗影在动，就只改暗影变了的地方。返回挪没挪。
  function lean(mesh,pressing,s,was,whole){
    const {kind,source,inverse:{elements:e},p,c,base,ring}=mesh,{near,give,net:{spots,corner,share,found,stale}}=ring,cushion=cushions[kind],much=leaning(kind,s)
    const moved=whole||Math.abs(much-was.much[0])>=LEAN,points=p.array,w=1/e[15]
    // 没挪的话记着的还是上回挪到几成，不然一回差一点，攒起来就多了。
    if(!moved)mesh.was.much=was.much
    spots.forEach((spot,i)=>{
      deformSupport(kind,v.copy(spot),s);pressing.at(v.x,v.y,v.z)
      stale[4*i]=whole||Math.abs(pressing.shadow-found[4*i+2])>DULL?1:0
      if(stale[4*i])found[4*i+2]=pressing.shadow
    })
    for(let k=0;k<near.length;k++){
      const j=3*near[k],q=4*k,c0=corner[q],c1=corner[q+1],c2=corner[q+2],c3=corner[q+3]
      if(stale[c0]|stale[c1]|stale[c2]|stale[c3])dimmed(share[q]*found[c0+2]+share[q+1]*found[c1+2]+share[q+2]*found[c2+2]+share[q+3]*found[c3+2],base,c.array,j)
      if(!moved)continue
      const push=much*give[2*k],x=source[j]+cushion.sin*push,y=source[j+1]-much*give[2*k+1],z=source[j+2]+cushion.cos*push
      points[j]=(e[0]*x+e[4]*y+e[8]*z+e[12])*w;points[j+1]=(e[1]*x+e[5]*y+e[9]*z+e[13])*w;points[j+2]=(e[2]*x+e[6]*y+e[10]*z+e[14])*w
    }
    if(moved)smooth(mesh,ring)
    return moved
  }
  function lay(mesh,press,s){
    const {kind,top,source,local,normals,inverse,p,n,c,base,index,idle,flat,was}=mesh,cushion=cushions[kind]
    // 悬在它上面、碰不到它的几截怎么动都不相干。
    const on=press?.filter(c=>Math.min(c.ay,c.by)<top),now=press&&{press:on,much:cushion?[leaning(kind,s)]:[s.load,s.recline],version:cushion?0:s.swell?.version}
    if(now?was&&(cushion?same(was,now,HAZE,LEAN):same(was,now,STILL,REST)):!was)return
    mesh.was=now&&{...now,press:on.map(c=>({...c}))}
    let whole=!was||!now,moved=true
    if(whole){p.array.set(now?idle:local);n.array.set(now?flat:normals);c.array.set(base)}
    if(now){
      const box=area(on)
      let {ring}=mesh
      if(!ring||!steady(kind)&&outgrown(ring.box,box)){
        if(!whole&&ring?.near.length){p.array.set(idle);n.array.set(flat);c.array.set(base);whole=true}
        ring=mesh.ring=around(kind,mesh,box)
      }
      const {near,lid,fall,net}=ring,points=p.array,colors=c.array
      if(!near.length&&!whole)return
      const pressing=presser(on,pads[kind]?.far??.05,top)
      if(cushion)moved=lean(mesh,pressing,s,was,whole)
      else{
        net?.spots.forEach(({x,y,z},i)=>{
          const low=slumped(s,x,z),w=pressing.at(x,y-low,z),shadow=pressing.shadow,b=w?(w-pressing.at(x,y-low-.004,z))/.004:0
          net.found.set([w-b*y,b,shadow,low],4*i)
        })
        for(let k=0;k<near.length;k++){
          const j=3*near[k]
          v.set(source[j],source[j+1],source[j+2])
          let a=0,b=0,shadow=0,low=0
          if(net){
            for(let q=4*k;q<4*k+4;q++){const f=net.corner[q],part=net.share[q];a+=part*net.found[f];b+=part*net.found[f+1];shadow+=part*net.found[f+2];low+=part*net.found[f+3]}
            v.y-=fall[k]*(low+Math.max(0,a+b*lid[k]))
          }else{
            if(fall[k]){low=slumped(s,v.x,v.z);v.y-=fall[k]*(low+settled(kind,v.x,v.z,pressing.at(v.x,lid[k]-low,v.z),s));({shadow}=pressing)}
          }
          dimmed(shadow,base,colors,j)
          v.applyMatrix4(inverse)
          points[j]=v.x;points[j+1]=v.y;points[j+2]=v.z
        }
        smooth(mesh,ring)
      }
    }
    if(moved)p.needsUpdate=n.needsUpdate=true
    c.needsUpdate=true
  }
  return pose=>{
    const s=pose?.support,press=s?.site===site&&s.press?.length?s.press:null
    // 圈一次就够的，趁还没人坐先圈好，一格圈一张。都等她坐下那一格才圈，要顿一下。
    const next=!press&&meshes.find(m=>!m.ring&&steady(m.kind))
    if(next)next.ring=around(next.kind,next)
    for(const mesh of meshes)lay(mesh,press,s)
  }
}
