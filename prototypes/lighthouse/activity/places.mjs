// 平板和手机放在屋里的哪些地方。平时各有一个木架，在画桌靠海那头。看完随手也会搁在床沿，或者画桌靠门那头的空处。
// on 是搁在哪件家具上，跟着它一起隐藏。only 是那里只放得下一样。坐标以米计。yaw 是她伸手时面朝的方向，lean 是东西往后仰多少：0 竖直，PI/2 平放、屏幕朝上。
// far 是她站稳以后离东西多远，aside 是东西偏到她左手边多少。bow 是弯腰弯到底时胯沉多少、
// 往前送多少、胯和腰背各倒多少，按两腕够得着又不把裙子顶进家具来定。rise 是离开和落下时先提高几成，
// hinge 是平放着的东西要让手转多少，手腕才不折。askew 是随手一搁歪了多少。tilt 是她左手那边翘起多少。
// 床单是鼓的，床沿那两样的高低和斜度照布面算过：重心和布的顶力正好平衡，手机压下去两毫米，平板压下去四毫米。
import {Euler,Quaternion} from 'three'
import {canStand} from '../navigation.mjs'
import {knob} from '../motion/studio/cord.mjs'
const {sin,cos,hypot,PI}=Math

export const home='desk'
const table={on:'desk',yaw:-1.711,bow:{drop:.040,lean:.015,hip:.16,back:.43}}
const edge={on:'bed',yaw:PI/2,rise:.6,hinge:.95,bow:{drop:.13,lean:.045,hip:.34,back:.62}}
const corner={on:'desk',only:true,yaw:-1.471,lean:PI/2,rise:.6,hinge:.95,bow:{drop:.075,lean:0,hip:.30,back:.58}}
const spread={
  desk:{
    tablet:{...table,at:[-2.024,.5135,-.895],lean:.384,far:.325,aside:0,rise:1},
    phone:{...table,at:[-2.052,.4876,-.640],lean:.35,far:.300,aside:.045,rise:1},
  },
  bed:{
    tablet:{...edge,askew:-.09,at:[1.585,.3368,.185],lean:PI/2+.028,tilt:-.014,far:.366,aside:0,bow:{drop:.13,lean:.045,hip:.37,back:.65}},
    phone:{...edge,askew:.15,at:[1.560,.3405,-.062],lean:PI/2-.054,tilt:-.011,far:.345,aside:.045},
  },
  corner:{
    tablet:{...corner,askew:.07,at:[-2.043,.4145,.905],far:.322,aside:-.008},
    phone:{...corner,askew:-.2,at:[-2.020,.4135,.880],far:.312,aside:.045},
  },
}
// 走到跟前分两段：先到平时能走的地方，再迈小半步贴近家具。back 是这半步的起点。
function approach(spot){
  const {at:[x,,z],yaw,far,aside}=spot
  const ahead={x:sin(yaw),z:cos(yaw)},left={x:cos(yaw),z:-sin(yaw)}
  const stand={x:x-far*ahead.x-aside*left.x,z:z-far*ahead.z-aside*left.z,yaw}
  let back=stand
  for(let d=.02;d<.6&&!canStand(back);d+=.02)back={x:stand.x-d*ahead.x,z:stand.z-d*ahead.z}
  return {...stand,face:true,back}
}
export const places=Object.fromEntries(Object.entries(spread).map(([name,items])=>[name,
  Object.fromEntries(Object.entries(items).map(([item,spot])=>[item,{...spot,name,item,stand:approach(spot)}]))]))
export const spotOf=(name,item)=>places[name]?.[item]
// 东西放在那儿时朝哪。
export const restingAt=({lean,yaw,askew=0,tilt=0})=>new Quaternion().setFromEuler(new Euler(lean,yaw+askew,tilt,'YZX'))
export const allSpots=()=>Object.values(places).flatMap(items=>Object.values(items))
// 站着伸手就碰得到的：信匣里那张明信片，床头灯的拉绳，星星灯座上的铜帽。at 是手要去的地方，其余和上面一样。
export const within=Object.fromEntries(Object.entries({
  mail:{at:[-1.863,.630,1.571],yaw:-.960,far:.33,aside:.02,bow:{drop:.02,lean:-.005,hip:.10,back:.40}},
  cord:{at:knob.at,yaw:1.17,far:.331,aside:.133},
  star:{at:[-1.1746,.5825,2.1068],yaw:-.66,far:.372,aside:-.085},
}).map(([name,spot])=>[name,{...spot,stand:approach(spot)}]))
const stands=[...allSpots(),...Object.values(within)]

// 东西跟前贴着家具，平时的通行图不让走。进去时多迈小半步，出来时先退半步再转身，不让裙摆扫过桌沿。
const withdraw=.17
const near=(a,b,d=.004)=>hypot(a.x-b.x,a.z-b.z)<d
export function reachWalk(plan){
  // 她正站在谁跟前的那小半步里，还要退多远。
  const inside=from=>{
    let best=null
    for(const {stand} of stands) {
      const dx=stand.x-stand.back.x,dz=stand.z-stand.back.z,length=hypot(dx,dz)
      if(!length)continue
      const left=((from.x-stand.back.x)*dx+(from.z-stand.back.z)*dz)/length
      const off=Math.abs((from.x-stand.back.x)*dz-(from.z-stand.back.z)*dx)/length
      if(left>.002&&left<length+.03&&off<.06&&!(off>=best?.off))best={stand,left,off}
    }
    return best
  }
  // 旁边那样只差一两步，脸朝着家具横着挪过去，不用退出来转一圈。
  function beside(from,to) {
    const here=stands.find(({stand})=>stand!==to&&near(from,stand))?.stand
    if(!here)return null
    const dx=to.x-here.x,dz=to.z-here.z,length=hypot(dx,dz),turn=to.yaw-here.yaw
    if(length>.3||Math.abs(turn)>.3)return null
    const lead=dx*cos(here.yaw)>dz*sin(here.yaw)?1:-1,count=Math.ceil(length/.13)
    return [from,...Array.from({length:count},(_,i)=>{
      const rest=1-(i+1)/count // 从终点往回数，最后一步正好踩在那儿。
      return {x:to.x-rest*dx,z:to.z-rest*dz,yaw:to.yaw-rest*turn,tread:true,lead}
    })]
  }
  function out(from,to) {
    const direct=plan(from,to),nook=!direct&&!canStand(from)&&inside(from)
    if(!nook)return direct
    const {stand,left}=nook,{back,yaw}=stand
    const tail=canStand(to)?plan(back,to):null
    if(!tail)return null
    const d=Math.min(left,withdraw),step={x:from.x-d*sin(yaw),z:from.z-d*cos(yaw),yaw,tread:true}
    return [from,step,...(left-d<.03?tail.slice(1):tail)]
  }
  return (from,to)=>{
    const spot=stands.find(s=>s.stand===to)
    if(!spot)return out(from,to)
    if(near(from,to))return [from]
    const step=beside(from,to)
    if(step)return step
    const {back}=to,way=out(from,back)
    return way&&[...way,{x:to.x,z:to.z}]
  }
}
