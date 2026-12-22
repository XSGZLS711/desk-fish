// 检查最终蒙皮、真实绘本和座具，不以腕点代替指尖。参数是从窗座手势开始的秒数。
import {actor,go,book,seats,relative,wrist,V,mm,fmt,quat} from './rig.mjs'
import {surface,hit,distance} from './mesh.mjs'
const {DETAIL,FOCUS,FAST,RATE,CUT,HOLD,SPAN}=process.env
const quick=!!FAST
const active=[],targets=[],support=[]
const group={L:[],R:[],book:[],leaf:[],cover:[],floor:[]}
const is=(id,...ranges)=>ranges.includes(id)
const use=FOCUS||'BSHXT'
actor.root.traverseVisible(o=>{
 if(!o.isSkinnedMesh)return
 const id=o.name.slice(0,2),m=k=>surface(o,k)
 if(is(id,'30','31','35','38','19','21')){
   const side=is(id,'31','35','19')?'L':'R',sleeve=is(id,'19','21')
   const s=m(side+(sleeve?'袖':''))
   active.push(s)
   if(!sleeve)group[side].push(s)
 }else{
   const cat=is(id,'00','01','03','04','07','11','14','22','27')?'H':
    is(id,'02','05','06','24','08','26')?'S':
    is(id,'09','10','12','20','23','25','32','33','34')?'T':''
   if(cat&&use.includes(cat))targets.push(m(id))
 }
})
book.traverse(o=>{
 if(!o.isMesh)return
 const leaf=/Recto|Verso/.test(o.name),cover=/Back|Leather/.test(o.name)
 const s=surface(o,leaf?'页':cover?'封':/EdgeInk/.test(o.name)?'书边':/Ivory|Frontispiece/.test(o.name)?'内页':'扣')
 group.book.push(s)
 if(use.includes('B'))targets.push(s)
 if(leaf)group.leaf.push(s)
 if(cover)group.cover.push(s)
})
if(use.includes('X')){
 for(const o of seats){
   if(o.name.startsWith('bay_SeatCloth')&&!/^bay_SeatCloth0[34567]$/.test(o.name))continue
   const s=surface(o,/Cloth/.test(o.name)?'垫':/DoubleWeave|Herringbone|Seam|Selvedge/.test(o.name)?'毯':'枕',true)
   support.push(s)
   if(s.label!=='枕')group.floor.push(s)
 }
}
const times=process.argv.slice(2).map(Number)
const rate=Number(RATE||60),cut=Number(CUT||21.4)
// 参数 SPAN=起点,终点 直接按所选帧率给出实际采样时刻。100 表示间隔插入 100ms 长帧。
const duration=tick=>rate===100&&tick%29===0?.1:1/(rate===100?30:rate)
if(SPAN){
 const [start,finish]=SPAN.split(',').map(Number)
 for(let tick=0,at=0;at<=finish+.00009;at+=duration(tick++))if(at>=start-.00009)times.push(at)
}
let i=0,pose,state=0
const sideOf=n=>n.replace(/[LR]$/,'').replace(/0[12]$/,'')
for(const mark of times){
 while(state<=mark+.00009){
   const dt=duration(i)
   pose=go(state,dt,cut,HOLD!=='0');i++;state+=dt
 }
 const t=pose?.age??mark
 if(!pose?.book)continue
 const cross=new Map()
 for(const s of [...active,...targets])s.refresh()
 if(!use.includes('B'))for(const s of group.book)s.refresh()
 for(const a of active)for(const b of [...targets,...support]){
  const h=hit(a,b)
  if(!h)continue
  const key=a.label+'×'+b.label
  const old=cross.get(key)??{n:0,names:new Set(),pos:[]}
  old.n+=h.count
  for(const j of h.joints)old.names.add(sideOf(j))
  old.pos.push(fmt(h.b.min)+'~'+fmt(h.b.max))
  cross.set(key,old)
 }
 const info=[]
 for(const k of ['L','R']){
  const w=wrist(k),d=distance(group[k],group.book,null,.2)
  info.push(k,w.wrist.toFixed(1),mm(d.d),d.joint??'-')
  if(!quick){
   const bottom=distance(group[k],group.cover,null,.21),leaf=distance(group[k],group.leaf,j=>j.startsWith('Index'),.25),pad=distance(group[k],group.floor,null,.2)
   info.push(mm(bottom.d),mm(leaf.d),mm(pad.d))
  }
  if(DETAIL)info.push('腕'+fmt(relative(w.h)),'肘'+fmt(relative(w.e)),'尖'+(d.p?fmt(relative(d.p)):'-'))
 }
 const desc=[...cross].map(([key,v])=>key+':'+v.n+':'+[...v.names].join('/')+(DETAIL?'@'+v.pos.join('|'):''))
 console.log(t.toFixed(3),pose.phase,pose.book.turn.toFixed(2),...info,'|',...desc)
}
