// 窗座动作独立时钟，同一组真骨骼与变形后的两鞋，检查双脚投影距离、触地和头髋的额外下沉。
import {actor,go,world,mm,fmt} from './rig.mjs'
import {surface,hit} from './mesh.mjs'
const shoes=[]
actor.root.traverseVisible(m=>{if(m.isSkinnedMesh&&/^(28|29)__/.test(m.name))shoes.push(surface(m,m.name))})
const rate=+(process.env.RATE??60),cut=+(process.env.CUT??21.4)
let last,low=1,peak=0,hits=0,peakReach=0
for(let i=0;i<rate*(cut+12);i++){
 const t=i/rate,s=go(t,1/rate,cut,process.env.AUTO!=='1')
 if(!s.atWindow)break
 if(s.seated)continue
 const p=world('Hips'),h=world('Head')
 if(t>2.39&&(!s.returning||p.z<-1.36))continue
 if(t>2.39&&p.y<.46&&p.z<-1.354&&!last)continue
 const v=last&&t-last.t<2/rate?rate*Math.abs(last.p.y-p.y):0
 const d=Math.max(...['L','R'].map(side=>{
    const foot=world('Foot'+side),hip=world('Thigh'+side)
    return Math.hypot(foot.x-hip.x,foot.z-hip.z)
 }))
 last={p,t}
 low=Math.min(low,p.y);peak=Math.max(peak,v);peakReach=Math.max(peakReach,d)
 for(const shoe of shoes)shoe.refresh()
 const cross=hit(...shoes)?.count??0
 hits+=cross
 console.log(t.toFixed(4),s.phase,fmt(h),fmt(p),mm(d),v.toFixed(3),shoes.map(o=>mm(o.root.b.min.y)).join(','),cross)
}
console.log('最低髋高',mm(low),'髋最大垂直速度',peak.toFixed(3),'单腿最大水平跨度',mm(peakReach),'两鞋相交面数',hits)
