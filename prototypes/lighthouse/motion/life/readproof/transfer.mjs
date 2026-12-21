// 书底到坐垫、腿和左手的最近距离，另测指掌相对封底-书脊的位置和抬离的先后。
import {actor,book,seats,go,mm,relative,world,quat,V,wrist,fmt,T} from './rig.mjs'
import {surface,hit,distance} from './mesh.mjs'
const force=[],layers=[],arm=[],right=[],floor=[],live=[]
book.traverseVisible(o=>{if(o.isMesh&&/Leather|bay_Back|Brass/.test(o.name))force.push(surface(o,o.name))})
actor.root.traverseVisible(o=>{
 if(!o.isSkinnedMesh)return
 if(/^(02|05|06|08|10|12|20|24|26|32|围裙)/.test(o.name))layers.push(surface(o,o.name.slice(0,2)))
 if(/^(31|35)/.test(o.name))arm.push(surface(o,'左'))
 if(/^(30|38)/.test(o.name))right.push(surface(o,'右'))
})
for(const m of seats)if(/^bay_SeatCloth0[3456]$/.test(m.name))floor.push(surface(m,'垫',true))
let i=0,p
const rnd=x=>Math.round(x*1000)
const hand=j=>!/(UpperArm|Forearm)/.test(j)
const row=best=>best.p?mm(best.d)+'@'+best.joint.replace(/[012L]/g,'')+'('+[relative(best.q).x,relative(best.q).z].map(rnd)+')':'-'
for(const mark of process.argv.slice(2).map(Number)){
 while(i/60<=mark+.00009)p=go(i++/60,1/60,Number(process.env.CUT||21.4))
 if(!p?.book)continue
 for(const s of [...layers,...arm,...force])s.refresh()
 const min=(group,filter)=>distance(arm,group,filter,.5)
 const edge=distance(force,floor,null,.75),base=distance(force,layers,null,.75)
 const touched=[]
 for(const a of force)for(const b of [...floor,...layers]){
   const h=hit(a,b)
   if(h)touched.push(b.label+':'+h.count)
 }
 const l=min(force,hand)
 const near=min(force,j=>/Index|Middle/.test(j))
 const palm=min(force,j=>/Hand/.test(j))
 console.log(p.age.toFixed(3),mm(edge.d),mm(base.d),row(l),row(near),row(palm),wrist('L').wrist,wrist('R').elbow,touched.join(','))
}
