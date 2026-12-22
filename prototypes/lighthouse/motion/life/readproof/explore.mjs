import {actor,book,go,world,wrist,V,fmt,quat,seats,vertices,T,relative} from './rig.mjs'
const order=(a,b)=>a-b
let i=0
for(const t of process.argv.slice(2).map(Number)){
 let p
 while(i<=60*t+.01)p=go(i++/60)
 const center=world('Hips'),q=actor.root.quaternion.clone().invert()
 const local=v=>v.clone().sub(center).applyQuaternion(q).multiplyScalar(1000)
 const toLocal=v=>v.clone().sub(center).applyQuaternion(q)
 console.log(t,fmt(center),fmt(toLocal(book.position)),'书方向',...[V(1,0,0),V(0,1,0),V(0,0,1)].map(v=>fmt(v.applyQuaternion(book.quaternion).applyQuaternion(q))))
 for(const side of ['L','R']){
  const w=wrist(side)
  const la=[w.a,w.e,w.h,w.index].map(toLocal).map(fmt)
  console.log(side,la.join('→'),w.elbow,w.wrist,fmt(relative(w.a)))
 }
 if(!process.env.SLICE)continue
 const layers={}
 actor.root.traverseVisible(o=>{
  if(!o.isSkinnedMesh||!/^(02|05|06|08|26|00|01|03|07|10|12|24|32|34)__/.test(o.name))return
  const id=o.name.slice(0,2)
  vertices(o,(v,b)=>{
    const p=process.env.SLICE==='book'?relative(v).multiplyScalar(1e3):local(v)
    if(process.env.SLICE==='book'){
      if(Math.abs(p.y)>.18*1e3||Math.abs(p.z)>150)return
      const a=Math.floor(p.x/20)*20,k=Math.floor(p.z/30)*30
      if(a<0)layers[a+' '+k]=Math.max(layers[a+' '+k]??-999,Math.round(p.y))
    }else{
     const side=p.x>0?'L':'R',z=Math.floor(p.z/40)*40,y=Math.floor(p.y/40)*40
     if(z>220||z< -120||y>240) return
     const key=side+' '+z+' '+y,old=layers[key]
     if(!old||old[0]<Math.abs(p.x))layers[key]=[Math.round(Math.abs(p.x)),id]
    }
  })
 })
 if(process.env.SLICE==='book')for(let x=-240;x<=-20;x+=20)console.log(x,...Array.from({length:9},(_,k)=>layers[x+' '+(k-4)*30]??'-'))
 else for(const side of ['L','R'])for(let z=-80;z<240;z+=40)console.log(side,z,...Array.from({length:8},(_,k)=>layers[side+' '+z+' '+(k-2)*40]?.join(':')??'-'))
}
