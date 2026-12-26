// 点灯的光束和亮面同步变化。雪景球的雪片限定在球壳里，灯塔与海水同轴转动。
// 墙上的明信片绕挂钉左右轻摆，回落时不改变原件在墙上的位置。匣子里那张归她拿，见 motion/life/postcard.mjs。
import * as T from 'three'
import {labels,props} from './routine.mjs'
import {within} from './places.mjs'
import {postcard} from '../motion/life/postcard.mjs'
import {pull} from '../motion/life/pull.mjs'
import {press,travel} from '../motion/life/press.mjs'
const V=(...a)=>new T.Vector3(...a)
const phase=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
function flakes(core){
  const geo=new T.BufferGeometry(),n=92
  const xyz=new T.BufferAttribute(new Float32Array(n*3),3)
  geo.setAttribute('position',xyz)
  const tint=new T.PointsMaterial({color:0xfffcde,size:.0043,transparent:true,depthWrite:false,toneMapped:false})
  const snow=new T.Points(geo,tint)
  snow.renderOrder=2;snow.frustumCulled=false;snow.visible=false
  core.add(snow)
  let drift=0
  return (dt,motion)=>{
    drift+=dt*(.33+.72*motion)
    snow.visible=motion>.006
    if(!snow.visible)return
    tint.opacity=Math.min(1,1.45*motion)
    for(let i=0;i<n;i++) {
      const az=i*2.399963+drift*1.81
      const radius=.042+.042*((i*.328661)%1)
      const y=Math.sqrt(.0081-radius*radius)*(1-2*((i*.638357+drift*(.45+.37*(i%4)/3))%1))
      xyz.setXYZ(i,radius*Math.sin(az),y,radius*Math.cos(az))
    }
    xyz.needsUpdate=true
  }
}
// 开关接在灯座前方，柱塞的最高点与手部共用。青铜圈固定、黄铜键帽独自下行 9 毫米。
function brassButton(lamp){
  const buttonPart=lamp.getObjectByName('tower_PressCap')
  if(buttonPart){
    const rest=buttonPart.position.y
    const point=lamp.localToWorld(V(.0295,.0625,.136)),star=lamp.localToWorld(V(0,.21,.055))
    return {point,star,set(value){buttonPart.position.y=rest-travel*value}}
  }
  throw Error('星灯缺少可按压的按钮')
}
function lamp(scene,objects,key) {
  const reading=key==='bedLight'
  const bulb=scene.getObjectByName(reading?'readingLamp':'starLamp')
  const power=bulb?.intensity??0
  const sprites=[],surfaces=[]
  for(const o of objects)o.traverse(n=>{
    if(n.isSprite)sprites.push([n.material,n.material.opacity])
    const m=n.material
    if(m?.name===(reading?'bedGlass':'starGlass'))surfaces.push([m,m.emissiveIntensity,m.color.clone()])
  })
  let on=true,f=1
  return {
    hit(){on=!on;return (reading?'床头灯':'星星灯')+(on?'亮了':'熄了')},
    set(lit){on=lit},
    get on(){return on},
    get value(){return f},
    frame(dt) {
      f+=(Number(on)-f)*(1-Math.exp(-dt*9.8))
      if(bulb)bulb.intensity=power*f
      for(const [m,intensity,c] of surfaces){
        m.emissiveIntensity=f*intensity
        m.color.copy(c).multiplyScalar(.34+.66*f)
      }
      for(const [m,k] of sprites)m.opacity=f*k
    }
  }
}
// pressed 在按下灯的开关后叫一声，带上两盏灯各自的开关，给挂件配音效和记住你的选择。
export function livingObjects(scene,registrations,pressed){
  scene.updateMatrixWorld(true)
  const items={},acts={}
  let readingAt=-Infinity
  const named=name=>registrations.find(r=>r.object.name===name)?.object
  const letter=named('tower_Letter'),cord=named('bed_LampCord')
  for(const key of props){
    const parts=registrations.filter(r=>r.key===key&&r.object.name!=='tower_Letter').map(r=>r.object)
    if(!parts.length)continue
    const org=parts[0]
    const plunger=key==='starLight'?brassButton(org):null
    const targets=parts.map(o=>{
      const point=o.getWorldPosition(V())
      if(plunger)point.copy(plunger.point)
      if(key==='orb')point.y+=.132
      return point
    })
    const response=key==='orb'||key==='artwork'?null:lamp(scene,parts,key)
    const core=org.getObjectByName('orbWorld')
    const snow=core&&flakes(core)
    const rest=parts.map(p=>({pos:p.position.clone(),q:p.quaternion.clone()}))
    let chosen=0,t0=-1e4,angle=0
    function trigger(t){
      if(key==='bedLight')readingAt=t
      t0=t
      if(!response)return key==='orb'?'灯塔下雪了':'看看墙上的风景'
      const text=response.hit()
      pressed?.(Object.fromEntries(Object.entries(items).filter(([,i])=>i.response).map(([k,i])=>[k,i.response.on])))
      return text
    }
    // 正对着她的那张和匣子里那张画的是同一幅。
    if(key==='artwork'&&letter)acts.artwork=postcard({letter,wall:targets[0].toArray(),spot:within.mail})
    if(key==='bedLight'&&cord)acts.bedLight=pull({cord,lamp:targets[0].toArray()})
    if(plunger)acts.starLight=press({button:plunger})
    items[key]={parts,targets,response,trigger,act(t,p,wait){
      if(key==='artwork'&&letter){
        // 点了墙上哪张，哪张先晃一晃。她自己想起来看的时候，墙上的不动。
        const near=targets.map(b=>p?.distanceTo(b)??9),j=near.indexOf(Math.min(...near))
        if(near[j]<.2)trigger(t,chosen=j)
        return {point:letter.getWorldPosition(V()),where:within.mail.stand,text:'看看墙上的风景'}
      }
      const point=targets[chosen].clone()
      // 她自己去碰的，等手碰到了灯才变，先说一声要去做什么。
      const text=!wait?trigger(t):response?(response.on?'去关':'去开')+labels[key]:null
      if(response)return {point,where:key==='bedLight'?within.cord.stand:within.star.stand,text}
      const yaw=Math.atan2(point.x,point.z),r=1.921
      const where={x:r*Math.sin(yaw)+.176*Math.cos(yaw),z:r*Math.cos(yaw)-.176*Math.sin(yaw)}
      where.yaw=yaw
      where.face=true
      return {point,where,text}
    },frame(dt,t){
      response?.frame(dt)
      const age=t-t0
      if(core){
        const strength=(1-phase(age,2.17,5.28))*phase(age,0,.22)
        angle+=dt*(.7+2.35*Math.exp(-age*1.35))*strength
        core.rotation.y=angle
        snow(dt,strength)
      }
      if(key==='artwork'&&age<4.1){
        for(const [j,o] of parts.entries()){
          const tilt=(j===chosen?.224:.044)*Math.sin(10.2*age)*Math.exp(-age*1.42)*(1-phase(age,3,3.8))
          const pin=j===2?.17:.102
          o.quaternion.copy(rest[j].q)
          o.position.copy(rest[j].pos).add(V(0,pin,0).applyQuaternion(o.quaternion))
          o.rotateZ(tilt)
          o.position.sub(V(0,pin,0).applyQuaternion(o.quaternion))
        }
      }
    }}
  }
  return {
    acts,
    hit(key,time,point,wait=false){return items[key]?.act(time,point,wait)},
    trigger(key,time){return items[key]?.trigger(time)},
    lastLight(time){return {age:time-readingAt,state:(items.bedLight?.response?.value??1)>.5}},
    update({time,dt,gesture}){
      for(const key in items)items[key].frame(dt,time)
      // 不管怎么收场，拿走的东西都回到原处。
      for(const key in acts)if(gesture?.variant!==key)acts[key].home?.(time)
    },
    power(key){return items[key]?.response?.value??1},
    // 灯此刻开着没有，不是灯就没有这一说。
    lit(key){return items[key]?.response?.on},
    // 星星灯和床头灯一起亮或一起熄，跟着她的作息走。kept 里有你按过的，就照你的。
    light(lit,kept){for(const key in items)items[key].response?.set(kept?.[key]??lit)},
  }
}
