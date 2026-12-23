// 点灯的光束和亮面同步变化。雪景球的雪片限定在球壳里，灯塔与海水同轴转动。
// 明信片绕挂钉左右轻摆，回落时不改变原件在墙上的位置。
import * as T from 'three'
import {approach} from '../approach.mjs'
import {props} from './routine.mjs'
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
    const point=lamp.localToWorld(V(.0295,.0625,.136))
    return {point,set(value){buttonPart.position.y=rest-.009*value}}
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
      f=approach(f,Number(on),1-Math.exp(-dt*9.8))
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
  const items={}
  let readingAt=-Infinity
  for(const key of props){
    const parts=registrations.filter(r=>r.key===key).map(r=>r.object)
    if(!parts.length)continue
    const org=parts[0]
    const plunger=key==='starLight'?brassButton(org):null
    const targets=parts.map(o=>{
      const point=o.getWorldPosition(V())
      if(plunger)point.copy(plunger.point)
      if(key==='orb')point.y+=.132
      return point
    })
    const bookSide=key==='bedLight'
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
    items[key]={parts,targets,response,trigger,act(t,p,wait){
      if(p&&key==='artwork')chosen=targets.reduce((i,b,j)=>p.distanceTo(b)<p.distanceTo(targets[i])?j:i,0)
      const point=targets[chosen].clone()
      const yaw=Math.atan2(point.x,point.z)
      const r=key==='orb'?1.921:1.94
      const where=bookSide?{x:.732,z:-.302}:key==='artwork'?{x:-.782,z:1.42}:
        {x:r*Math.sin(yaw)+.176*Math.cos(yaw),z:r*Math.cos(yaw)-.176*Math.sin(yaw)}
      where.yaw=bookSide||key==='artwork'?Math.atan2(point.x-where.x,point.z-where.z):yaw
      where.face=true
      return {point,where,text:wait?null:trigger(t)}
    },frame(dt,t,gesture){
      response?.frame(dt)
      const age=t-t0
      if(plunger){
        const b=gesture?.variant==='starLight' ? Math.min(t,gesture.until??t)-gesture.at:-9
        const w=1-phase(t-(gesture?.until??Infinity),0,.42)
        plunger.set(w*phase(b,1.081,1.172)*(1-phase(b,1.219,1.336)))
      }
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
    hit(key,time,point,wait=false){return items[key]?.act(time,point,wait)},
    trigger(key,time){return items[key]?.trigger(time)},
    lastLight(time){return {age:time-readingAt,state:(items.bedLight?.response?.value??1)>.5}},
    update({time,dt,gesture}){for(const key in items)items[key].frame(dt,time,gesture)},
    power(key){return items[key]?.response?.value??1},
    // 星星灯和床头灯一起亮或一起熄，跟着她的作息走。kept 里有你按过的，就照你的。
    light(lit,kept){for(const key in items)items[key].response?.set(kept?.[key]??lit)},
  }
}
