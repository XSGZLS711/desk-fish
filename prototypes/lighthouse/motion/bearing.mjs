// 她坐着、躺着时身上哪几截压着垫子。照真实骨架取，翻身、呼吸、往后靠时垫子跟着变，不另外编一套深浅。
import {MathUtils,Vector3} from 'three'
import {layout} from '../layout.mjs'
import {SMALL} from '../portrait/head.mjs'
import {round,springs} from './springy.mjs'
const {max,min,exp,hypot}=Math,{lerp,smoothstep}=MathUtils
const V=(...p)=>new Vector3(...p)
// 每截是一根两头圆的柱子，a、b 是两头在哪根骨头上。under 是柱子轴线到贴着垫子那一面多远，两头不一样粗的写两个数。
// round 是那一面有多平，越大越平。flank 是侧过来以后换成身侧贴着垫子，那一面有多远，不写就一样远。
const parts=[
  {a:'ThighL',b:'ThighR',under:.073,flank:.058,round:.15},
  {a:'Spine',b:'ClavicleL',under:.056,flank:.112,round:.14},
  {a:'UpperArmL',b:'UpperArmR',under:.058,flank:.044,round:.075},
  {a:'ThighL',b:'ShinL',under:[.070,.048],round:.07},
  {a:'ThighR',b:'ShinR',under:[.070,.048],round:.07},
  {a:'ShinL',b:'FootL',under:[.050,.038],round:.05},
  {a:'ShinR',b:'FootR',under:[.050,.038],round:.05},
  {a:'HandL',b:'HandL',under:.016,round:.05},
  {a:'HandR',b:'HandR',under:.016,round:.05},
  // 脚跟比小腿往后凸一截，见 portrait/foot.mjs。
  {a:'FootL',b:'FootL',middle:[.367,-3.245,.262],under:.037,round:.045},
  {a:'FootR',b:'FootR',middle:[-.367,-3.245,.262],under:.037,round:.045},
  // 头隔着枕头压在床垫上，半径连压扁的枕头一起算。middle 是头心，模型站直时的坐标。
  {a:'Head',b:'Head',middle:[0,1.25,.2],under:.232*SMALL,round:.30*SMALL},
]
export const bearings=parts.length
// 胯和肩各侧过来几成：两边一高一低，差得越多越是侧着。
const turned=(rig,a,b)=>{const p=rig.bones[a].getWorldPosition(V()),q=rig.bones[b].getWorldPosition(V());return smoothstep(Math.abs(p.y-q.y)/p.distanceTo(q),.45,.9)}
// 松开以后这么多秒鼓回来一大半。
const BACK=.32
// 离垫子边沿多远，在垫子上是正数。垂在床沿外面的小腿不算压着。
const onto={bed:x=>x-1.437,window:(x,z)=>hypot(x,z)-1.62,desk:(x,z)=>round.r-hypot(x-layout.stool.x,z-layout.stool.z)}
const AWAY=9
// 画凳的垫子小，大腿实打实压在上面，多让出这么多才不会陷进垫子里。
const THIN=.008
// 高过这里就没有压着。
const level={window:.246,desk:.258,bed:.346}
export function bearing(rig){
  let bind
  rig.root.traverse(o=>{if(o.isSkinnedMesh&&!bind)bind=o.skeleton})
  const ends=parts.map(({a,b,middle})=>{
    const inverse=bind.boneInverses[bind.bones.findIndex(o=>o.name===a)]
    return {a:rig.bones[a],b:rig.bones[b],middle:middle&&V(...middle).applyMatrix4(inverse),u:V(),v:V()}
  })
  // 每截贴着垫子的那条线此刻在哪：两头各是 x、最低处的 y、z。
  const now=({site})=>{const over=site==='bed'?[turned(rig,'ThighL','ThighR'),turned(rig,'UpperArmL','UpperArmR')]:[0,0];return ends.map(({a,b,middle,u,v},i)=>{
    const part=parts[i],{under,round,flank}=part,side=flank?over[part.a==='ThighL'?0:1]:0
    const [p,q]=[under,under].flat().map(r=>lerp(r,flank??r,side)+(site==='desk'?THIN:0))
    if(middle){a.localToWorld(u.copy(middle));v.copy(u)}
    else{a.getWorldPosition(u);b.getWorldPosition(v)}
    // 侧着时一边叠在另一边上面，只有底下那一头挨着垫子。
    if(side&&part.a!=='Spine')u.y>v.y?u.lerp(v,side):v.lerp(u,side)
    const c={ax:u.x,ay:u.y-p,az:u.z,bx:v.x,by:v.y-q,bz:v.z,under:p,over:q,round}
    // 伸到垫子外面的那一头截到边沿上。
    const s=onto[site](u.x,u.z),t=onto[site](v.x,v.z)
    if(s<0&&t<0)c.ay=c.by=AWAY
    else if(s<0||t<0){
      const k=s/(s-t),x=c.ax+k*(c.bx-c.ax),y=c.ay+k*(c.by-c.ay),z=c.az+k*(c.bz-c.az)
      if(s<0)Object.assign(c,{ax:x,ay:y,az:z});else Object.assign(c,{bx:x,by:y,bz:z})
    }
    return c
  })}
  // 压下去是当场的，抬起来以后坑慢慢鼓回来，人走开了还要留一会儿。
  // 四周跟着塌的一大片照身子真正在哪算，见 springy.mjs，她被弹起来时它也跟着起来。
  let marks=null,where=null,last=0
  const fields={window:springs('window'),bed:springs('bed'),desk:springs('desk')}
  return (support,time)=>{
    const dt=time-last,jumped=!(dt>=0&&dt<.5),k=1-exp(-dt/BACK)
    last=time
    if(support){
      // 起来就坐到另一张上去的，前一张不再算，下回坐上去从鼓满的样子开始。
      if(where&&where.site!==support.site)fields[where.site].reset()
      const body=now(support),press=body.map(c=>({...c})),field=fields[support.site]
      if(marks&&!jumped&&where?.site===support.site)press.forEach((c,i)=>{
        const old=marks[i]
        // 离开垫子的那一截，坑留在原来的地方。
        const free=level[support.site]
        if(min(c.ay,c.by)>free)for(const key of ['ax','az','bx','bz'])c[key]=old[key]
        for(const key of ['ay','by'])if(c[key]>old[key])c[key]=old[key]+(min(c[key],free+.05)-old[key])*k
      })
      support.press=marks=press
      support.swell=jumped?field.settle(body,support.slump):field.step(dt,body,support.slump)
      where=support
    }else if(where){
      const full=level[where.site]+.02,field=fields[where.site]
      if(jumped)field.reset()
      else{
        marks=marks.map(c=>({...c,ay:c.ay+max(0,full-c.ay)*k,by:c.by+max(0,full-c.by)*k}))
        field.step(dt,[],where.slump)
      }
      where=!jumped&&(marks.some(c=>min(c.ay,c.by)<full-.021)||!field.still)?{...where,load:0,press:marks}:null
    }
    return where
  }
}
