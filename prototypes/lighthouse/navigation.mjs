// 灯塔地板与家具公用米制空间。点选光斑、自动目的地和五种步态共用一张通行图。
import {layout as L} from './layout.mjs'
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const stool = L.stool, bed = L.bed, table = L.desk
const rectangle = (x,z,w,h) => Math.hypot(Math.max(0,Math.abs(x)-w),Math.max(0,Math.abs(z)-h))
const clamp = (n,a,b) => Math.max(a,Math.min(b,n))
export function floorY(x,z) {
  return (x-L.rug.x)**2 + (z-L.rug.z)**2 <= L.rug.r**2 ? L.rug.y : 0
}
function arcClearance(x,z,start,end,inner) {
  const a = clamp(Math.atan2(x,z), start*Math.PI/180, end*Math.PI/180)
  const s = Math.sin(a), c = Math.cos(a)
  const r = Math.max(inner,x*s + z*c)
  return Math.hypot(x-r*s,z-r*c)
}
export function canStand(p) {
  if (!Number.isFinite(p?.x) || !Number.isFinite(p.z)) return false
  const {x,z} = p, {cabinet,window} = L
  if (x*x + z*z > (L.radius-.66)**2) return false
  if (rectangle(x-table.x+table.depth/2,z-table.z,table.depth/2,table.half) < .635) return false
  if (rectangle(x-bed.x,z-bed.z,bed.width/2,bed.length/2) < .636) return false
  if (distance(p,stool) < stool.r + stool.walkMargin) return false
  if (distance(p,L.plush) < L.plush.outer + L.plush.walkMargin) return false
  // 柜面高度低于手肘，靠近星灯与水晶球这一段可走到跟前。转角仍留出发梢余量。
  const corner=clamp((Math.abs(Math.atan2(x,z)+.473)-.185)/.167,0,1)
  if (arcClearance(x,z,cabinet.start,cabinet.end,cabinet.inner) < .43+.21*corner) return false
  if (arcClearance(x,-z,-window.angle,window.angle,window.inner) < .39) return false
  return true
}
// 沿段每 12 mm 探一次。凳和软墩另求垂足，短距离也能识别擦边。
export function clear(a,b) {
  if (!canStand(a) || !canStand(b)) return false
  const dx=b.x-a.x, dz=b.z-a.z, d2=dx*dx+dz*dz
  if (d2 < 1e-12) return true
  const sample = t => canStand({ x:a.x+dx*t,z:a.z+dz*t })
  for(const o of [stool,L.plush]) {
    const t=clamp(((o.x-a.x)*dx+(o.z-a.z)*dz)/d2,0,1)
    if (!sample(t)) return false
  }
  const n=Math.ceil(Math.sqrt(d2)/.012)
  for(let j=1;j<n;j++) if(!sample(j/n)) return false
  return true
}
// 在凳脚、布偶、床尾与窗座边缘布置可见拐点。任意两点直达优先，其次比较可行路径。
const nodes=[{x:0,z:0},{x:.62,z:1.22},{x:.77,z:1.5},{x:-.32,z:1.52}]
for(const [center,r] of [[stool,.60],[L.plush,.60],[{x:.98,z:1.04},.35]]) {
  for (let i=0;i<18;i++) {
    const x=center.x + r*Math.sin(i*Math.PI/9),z=center.z+r*Math.cos(i*Math.PI/9)
    if(canStand({x,z})) nodes.push({x,z})
  }
}
const graph=nodes.map((a,i) => nodes.map((b,j) => j!==i && clear(a,b) ? distance(a,b) : Infinity))
export function planWalk(from,to) {
  if (!canStand(from) || !canStand(to)) return null
  const point = ({x,z})=>({x,z})
  const a=point(from), b=point(to)
  if(distance(a,b)<1e-6) return [a]
  if(clear(a,b)) return [a,b]
  const options=nodes.map(n=>clear(a,n)?distance(a,n):Infinity)
  const closed=new Set(), prev=new Map()
  let best=Infinity,last
  while(closed.size < nodes.length) {
    let j=-1,cost=best
    for (let i=0;i<nodes.length;i++) if(!closed.has(i) && options[i] < cost) {j=i;cost=options[i]}
    if(j<0) break
    closed.add(j)
    if(cost + distance(b,nodes[j]) < best && clear(nodes[j],b)) {
      best=cost+distance(b,nodes[j]);last=j
    }
    for (let i=0;i<nodes.length;i++) {
      if(cost+graph[j][i]<options[i]) {options[i]=cost+graph[j][i];prev.set(i,j)}
    }
  }
  if(last == null) return null
  const path=[b]
  while(last != null) {path.unshift(point(nodes[last]));last=prev.get(last)}
  return [a,...path]
}

// 站起时脚已在地上，但还留在常规通行区和家具之间的缓冲带。
// 只准从对应家具朝开阔侧离开，不把这条短连接段开放给点地或日常抄近路。
export const exits={
  window:{x:-.50,z:-.83},
  bed:{x:.64,z:-.062},
  desk:{x:-1.24,z:-.44}
}

export function planExit(site,from,to,plan=planWalk){
  if(canStand(from))return plan(from,to)
  if(!canStand(to))return null
  // 选出口时偏向下一站。确认后半段能直达时保留一条直线，不到入口再折回。
  const door=exits[site]
  if(!door)return null
  const dx=to.x-from.x,dz=to.z-from.z,d=Math.hypot(dx,dz)
  if(site==='window'&&from.z< -1.32&&Math.abs(from.yaw)<.1&&Math.abs(dx)>.78*dz){
    // 贴近垂毯的右脚先离开，两步穿过窄处才有足够空间横向转身。
    const tail=plan({x:from.x,z:from.z+.355},to)
    if(tail)return [from,{x:from.x,z:from.z+.16},...tail]
  }
  for(const length of [.18,.26,.35,.46,.56,.66]){
    const k=Math.min(1,length/d)
    const mid={x:from.x+dx*k,z:from.z+dz*k}
    if(!canStand(mid))continue
    const open=site==='desk'?dx>0&&dz<-.16*dx:site==='window'?dz>Math.abs(dx)*.39:-dx>Math.abs(dz)*.53
    if(open&&clear(mid,to))return [from,to]
    break
  }
  const pivot={...door}
  if(site==='window'){
    pivot.x=clamp(from.x+dx*.26,-.82,.28)
    pivot.z=Math.max(-1.10,-Math.sqrt(1.20**2-pivot.x**2))
  }else if(site==='bed'){
    pivot.x=.775
    pivot.z=clamp(from.z+dz*.26,-.62,.60)
  }else{
    pivot.x=-1.29
    pivot.z=clamp(from.z+Math.min(-.15,dz*.22),-.74,-.33)
  }
  const tail=plan(canStand(pivot)?pivot:door,to)
  return tail?[from,...tail]:null
}
