// 灯塔画室的啾啾。原站姿母版、手、步伐与发梢全部在同一套骨架上演出。
// 单位为米。局部 +Z 是身体正前方，+X 是啾啾本人的左边。
import * as T from 'three'
import { createRig, rotate } from '@desk/room3d/actor/rig.mjs'
import { createHair } from '@desk/room3d/actor/hair.mjs'
import { flatHand } from '@desk/desktop3d/desk-hands.mjs'
import { fluff } from '@desk/desktop3d/fluff.mjs'
import { phase } from '@desk/room3d/actor/steps.mjs'
import {greet,handover,restHands,supportArms,swingArms} from './life/arms.mjs'
import {onLap,onPad} from './life/palms.mjs'
import { hello,notice,presence } from './life/performance.mjs'
import { fond,petArms } from './life/fish.mjs'
import { bedView,bedVisit } from './life/bed.mjs'
import { windowVisit,windowView } from './life/window.mjs'
import { restCycle,blendRest,whole } from './life/rest.mjs'
import { watchFeet } from './life/shoes.mjs'
import { limbAngles } from './life/fit.mjs'
import { settle } from './life/cushion.mjs'
import { bearing } from './bearing.mjs'
import { pillowNow } from './studio/pillow.mjs'
import { fitNeck } from './life/neck.mjs'
import { yielding } from './life/ribbon.mjs'
import {canStand,planExit,exits} from '../navigation.mjs'
import {reachWalk} from '../activity/places.mjs'
import {staticSet} from '../art/studio/index.mjs'
import { walkFrame } from './walk.mjs'
import { carry } from './device.mjs'
import { flinch } from './life/poke.mjs'
import { acted,lasting,leaving,release } from './life/spans.mjs'
import { expressive } from './life/mien.mjs'
import { attentive } from './life/attend.mjs'
import { fitFace } from '../portrait/face.mjs'
import { followLamp } from '../portrait/lamp.mjs'
import { swingTemples } from '../portrait/temples.mjs'
import { swingBangs } from '../portrait/bangs.mjs'
import { swingEars } from '../portrait/ears.mjs'
import { shrinkHead } from '../portrait/head.mjs'
import { sewPouch } from '../portrait/pouch.mjs'
import { hangApron } from '../portrait/apron.mjs'
import { closeArmholes } from '../portrait/armholes.mjs'
import { loosenShoes } from '../portrait/shoes.mjs'
import { dressLegs } from '../portrait/drawers.mjs'
import { attachHair } from '../portrait/hair/index.mjs'
import { addScalp } from '../portrait/scalp.mjs'
import { shadeActor } from './finish.mjs'
import { deskVisit,applyDesk,study,drawingDuration } from './seat/visit.mjs'
import { stationery } from './seat/paint.mjs'
import { onDesk } from './seat/draft.mjs'
import { lapHands } from './seat/move.mjs'

export const gestureDurations = { plush: 5.75, wave: 3.25, notice:4.4, gaze: 7, window: 7, bed: 4, desk: drawingDuration, device: Infinity }
// view 是在那里看平板的一套动作。
const routines={window:{...windowVisit,view:windowView},bed:{...bedVisit,view:bedView}}
for(const [k,r] of Object.entries(routines))gestureDurations[k]=2*whole(r)+r.stay+(r.leave??.83)
const vec = (x,y,z) => new T.Vector3(x,y,z)
const pulse = (t,a,b,c,d) => phase(t,a,b) * (1 - phase(t,c,d))
const clamp = T.MathUtils.clamp
const angle = a => Math.atan2(Math.sin(a), Math.cos(a))
const lookYaw = (point,pose) => point ? angle(Math.atan2(point.x-pose.p.x,point.z-pose.p.z)-pose.yaw) : 0

function expression(pose,time,gesture,lookAt,cameraPosition,floorY) {
  const { happy, sleepy, curious, hurry, amble=0 } = pose.mood
  const { active, sway, beat } = pose
  const age = gesture ? Math.max(0,Math.min(time,gesture.until ?? Infinity)-gesture.at) : 0
  const weight = gesture ? 1-phase(time-(gesture.until ?? Infinity),0,release) : 0
  const act = (a,b,c,d) => weight*pulse(age,a,b,c,d)
  const breath = Math.sin(time*2.13)
  const peek = (pose.probe??0)+.54*curious*active
  const rest = 1-active, run = pose.run??0, stroll = active*(1-run), cycle = pose.cycle??0
  const down = .12+.04*stroll+.12*active*run+.37*sleepy+.18*peek-(.18*happy+.14*hurry)*active
  const a = {
    breath, sweep:0, steady:0, down, notice:.8*peek, close:.46*sleepy,
    smile:.25+.061*breath+.56*happy, intent:0, delight:0, round:0, parted:0, laugh:0, yawn:0,
    tilt:.01*breath+(.012-.022*Math.cos(2*cycle-.5))*stroll+.04*active*run+.13*hurry*active+.11*sleepy+.15*peek-.051*happy*active,
    // 捧着屏幕走时肩膀放稳，不带着平板左右甩。
    shoulders:(.165+.05*happy-.075*sleepy-.12*amble-.057*run)*beat-.013*sway+pose.shoulders,
    yaw:.89*pose.look-.025*beat+.043*rest*Math.sin(.96*time),
    pitch:.286*down+.014*breath-.030*Math.cos(2*cycle-1.1)*stroll, roll:(.075-.046*run)*sway+.163*peek+.051*happy*beat+.022*rest*Math.sin(time*1.31),
    eyes:5*(pose.eyes-pose.look), twitch:0, tuft:null, reach:0, bow:0, wave:0, hello:0, stretch:0,
  }
  // 走路时耳朵跟着每一步扇一下。
  a.twitch+=.085*stroll*Math.sin(2*cycle-1.3)
  a.tilt+=(.29+.046*Math.sin(cycle*2-.8))*run
  a.hipTilt=.064*run
  a.pitch-=.058*run
  a.smile+=.32*run
  a.shoulders+=.087*beat*run
  a.twitch+=.093*run*Math.sin(cycle-.18)
  if (!weight) return a
  switch(gesture.name){
    case 'plush':
      fond(a,pose,age,weight,time-(gesture.until??Infinity))
      break
    case 'gaze': {
      const wait = act(.06,.67,1.23,1.96)
      const lit = act(1.40,2.25,5.89,7)
      const surprise = act(1.44,1.84,2.36,3.56)
      const cameraYaw = gesture.cameraYaw ?? lookYaw(cameraPosition,pose)
      const back = clamp(cameraYaw,-1.21,1.21)*wait
      const sky = clamp(lookYaw(lookAt,pose),-.72,.72)
      const high = lookAt ? Math.atan2(lookAt.y-pose.p.y-.413,Math.hypot(lookAt.x-pose.p.x,lookAt.z-pose.p.z)) : .47
      a.yaw += back+sky*lit+.12*act(2.54,4.28,4.59,5.98)
      a.pitch -= .065*wait+lit*clamp(high,.32,.62)+.095*surprise
      a.tilt -= .125*lit
      a.roll += .12*wait-.092*lit
      a.eyes += 4*back-2*lit
      a.shoulders += .35*back
      a.notice+=.54*lit+.41*surprise
      a.down*=1-lit
      a.smile+=.19*wait+.45*lit
      a.parted=.50*surprise+.08*lit
      a.round=.96*surprise
      a.twitch=.15*surprise
      a.stretch=.58*surprise+.26*lit
      break
    }
    case 'wave':
      hello(a,pose,age,weight,gesture.cameraYaw??lookYaw(cameraPosition,pose),floorY)
      break
    case 'notice':
      if(!acted(gesture))notice(a,pose,age,weight,lookYaw(lookAt,pose),lookAt,gesture.variant)
      break
    case 'desk': {
      const examine=act(.08,1.01,2.90,4)
      a.down+=.61*examine
      a.pitch+=.39*examine
      a.tilt+=.19*examine
      a.yaw-=.19*act(.14,.96,1.50,2.6)-.12*act(1.68,2.44,2.80,3.64)
      a.notice+=.34*examine
      a.smile+=.39*act(1,2.14,2.8,3.9)
      break
    }
  }
  return a
}

// 躺着翻身：整个身子绕着胯、顺着身长转过去，胸和头再各自多转、少转一点。
function rollOver({root,hip},p,yaw,angle){
  root.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(vec(Math.sin(yaw),0,Math.cos(yaw)),angle))
  root.position.copy(p).sub(hip.clone().applyQuaternion(root.quaternion).multiplyScalar(root.scale.x))
  root.updateWorldMatrix(true,false)
}
function poseBody(rig,hair,pose,time,a) {
  const {active,sway,beat,twist} = pose, run = pose.run??0, cycle = pose.cycle??0
  const {pitch,yaw,roll,breath,tilt,shoulders} = a
  // 走路时胯往抬腿那侧沉，上身往反方向找平。小跑已经前倾，左右晃得少。
  const hips=(.062-.033*run)*sway+(a.hipRoll??0),ribs=-(.045-.019*run)*sway+(a.chestRoll??0)
  rig.root.rotation.set(0,0,0)
  rig.frame(pose.p,pose.yaw)
  if(pose.spin)rollOver(rig,pose.p,pose.yaw,pose.spin)
  pose.hips=rotate(a.hipTilt??0,twist,hips)
  rig.orient('Hips',pose.hips.clone())
  const chest=rotate(tilt,shoulders,ribs)
  if(a.side)chest.premultiply(rotate(0,0,a.side))
  // 枕着枕头时胸口往上抬一点，脖子再往上弯一点，把头垫起来。不管朝哪边侧着，都是朝上抬。
  const lift=(q,k)=>{
    const axis=vec(0,1,0).applyQuaternion(q).cross(vec(0,1,0).applyQuaternion(rig.root.quaternion.clone().invert()))
    return new T.Quaternion().setFromAxisAngle(axis.normalize(),k)
  }
  if(a.prop)chest.premultiply(lift(chest,a.prop.chest))
  pose.chest=chest.clone()
  rig.orient('Spine',chest.clone())
  rig.orient('ClavicleR',rotate(tilt,shoulders+.606*a.bow,ribs))
  const head=rotate(pitch,yaw,roll)
  if(a.nod)head.premultiply(rotate(0,0,a.nod))
  rig.neck(chest,head,breath,a.prop&&lift(chest,a.prop.neck))
  rig.orient('Head',head.clone())
  const flick=Math.sin(8.4*time-.39)*(.025+.047*active)+.12*pose.look+a.twitch
  hair(1+5.4*pose.sit+1.2*pose.sit**2,{head,headYaw:yaw,breath,flick,seconds:time,strands:pose.strands})
  // 呆毛绕着发根往后仰 back，尖往身后转 aside，往她左手边歪 roll，弧度，给脸前面的东西让开。
  if(a.tuft){
    const {Ahoge:tuft}=rig.bones,world=o=>o.getWorldQuaternion(new T.Quaternion()),now=world(tuft),own=world(rig.root)
    tuft.quaternion.copy(world(tuft.parent).invert()).multiply(own).multiply(rotate(-a.tuft.back,-a.tuft.aside,-a.tuft.roll)).multiply(own.invert()).multiply(now)
  }
  // 裙摆随转胯甩开，比胯慢半拍。走路和招手点步时，大腿抬到身前就把这一侧往前顶，膝盖不会从裙边里钻出来。
  const stroll=active*(1-run),swish=.13*Math.cos(cycle-.55)*stroll,lean=.06*Math.sin(cycle-.35)*stroll
  const place=name=>rig.root.worldToLocal(rig.bones[name].getWorldPosition(vec()))
  let hem=0
  for (const side of ['L','R']) {
    const sign=side==='L'?1:-1
    rig.poseLeg(side,pose[side])
    const thigh=place('Shin'+side).sub(place('Thigh'+side)),raise=Math.atan2(thigh.z,-thigh.y)-.33
    const push=-.36*(raise*stroll+Math.max(0,raise)*(a.pointing??0))
    // 躺下时裙子跟着胯一起放平，像站着时一样顺着腿铺，不再是坐着的样子。
    rig.orient('Skirt'+side,rotate(push-.105*sign*beat*run+(a.lay?a.hipTilt:0),swish,lean-.042*sway*run))
    hem+=push/2
  }
  // 平时围裙跟着髋。弯腰时下半截不跟着往后贴，和蓝裙一样垂着、一样被大腿往前顶。
  rig.orient('Apron',pose.hips.clone().multiply(rotate(a.apron?hem-a.apron:0,0,0)))
  rig.expression({...a,bed:a,gaze:clamp(7*yaw+a.eyes,-11,11),sit:pose.sit*(1-(a.lay??0))})
}

function poseArms(rig,pose,a) {
  const {active,cycle}=pose
  const {happy,hurry,sleepy}=pose.mood
  for (const side of ['L','R']) {
    const sign=side==='L'?1:-1
    const swing=sign*Math.cos(cycle-.27-.15*happy)*active*(1-.47*sleepy)
    const lift=active*(.42*hurry+.16*happy)+.09*happy*swing+.68*(pose.run??0)
    const width=1.315-.108*swing-.044*swing**2+active*(.105*happy+.063*hurry)
    // 胳膊垂在身侧，手挨着裙边，只比胯略靠前。
    const wrist=vec(sign*(width+.14*a.stretch),-1.06,.37-.031*active+(.351+.047*happy)*swing+.13*hurry*active)
    const soft=a.sleeve??0
    const open=side==='L'?(a.leftArm??0):0
    wrist.x+=sign*(.23*open-.018*soft+.043*active*Math.sin(cycle-.45))
    wrist.z-=.54*open
    wrist.z+=soft*(.052*sign+.046*Math.sin(pose.lifeTime*1.27+.68*sign))
    wrist.z+=(.048+.156*swing)*(pose.run??0)
    const gentle=(a.idle??0)*Math.sin(pose.lifeTime*1.71-.78*sign)
    wrist.z+=.056*gentle
    wrist.x+=.043*sign*gentle
    if(a.loose)wrist.x-=sign*a.loose*.05
    if(side==='L')wrist.z+=.25*a.bow
    wrist.z+=a.front?.[side]??0
    rig.poseHand(side,wrist,flatHand(side),0,0,{weight:0,free:1,back:Math.max(0,-swing)**2,
      bend:.31+.06*gentle+(.035+.025*sign)*soft-.29*open+.042*active-.152*sign*pose.beat+lift+.053*a.breath*(1-active)+.21*a.stretch,
      trail:.086+.061*sign*soft+.09*open+(.147*sign*Math.cos(cycle-.5)-.09)*active})
  }
  // 平时手指松松地弯着，小跑半握拳。两手在身前交叠时左手轻轻搭在右手上。
  const fist=.8*(pose.run??0)*active,fold=a.foldHands??0
  rig.hands.L.set('relaxed').toward('fist',fist).toward('foldOver',fold)
  rig.hands.R.set('relaxed').toward('fist',fist).toward('foldUnder',fold)
  swingArms(rig,pose)
  if(a.idle)restHands(rig,pose,a)
  if(a.wave)greet(rig,a)
}

// 平板一直摆在屋里，不动的小零件按材质并到一起画。keep 点名的几件还要自己动。
const pack=(o,keep)=>{
  o.traverse(c=>{if(c.isMesh&&keep(c.name))c.userData.keep=true})
  staticSet(o)
}
// social 给出手机和平板拿着看的姿势，没有就没有这两样东西。keep 由外面保管，画面收回再打开，桌上的稿纸还是她走时那样。
export function createMotion({scene,model,layout,planWalk,floorY=()=>0,seating=true,painting=true,response,parts,social,keep={}}) {
  const papers=keep.papers??=onDesk()
  const pen=seating&&painting?stationery(scene,layout,parts?.desk,papers):null
  const chair=seating?deskVisit(layout,painting,papers):null
  const life=restCycle(layout,routines)
  const pouch=sewPouch(model.scene)
  hangApron(model.scene)
  closeArmholes(model.scene)
  const shoes=loosenShoes(model.scene)
  const rig=createRig(model,.2)
  rig.neck=fitNeck(rig,parts?.neck)
  dressLegs(rig.root)
  const loungeLegs=limbAngles(rig)
  const gait={start:layout.start}
  const route=reachWalk((from,to)=>gait.depart?planExit(gait.depart,from,to,planWalk):to.trail?[from,...to.trail(from)]:planWalk(from,to))
  const hair=createHair(rig,()=>({p:vec(0,.475,0),yaw:0,active:0,sway:0,beat:0}))
  fitFace(rig)
  swingTemples(rig)
  const bangs=swingBangs(rig),ears=swingEars(rig)
  const mane=attachHair(rig,parts?.hair,layout)
  addScalp(rig)
  const light=shadeActor(rig),faceLamp=followLamp(rig,scene)
  pouch.stitch()
  const part=(zone,name)=>parts?.[zone]?.getObjectByName(name)
  const device=social?carry({rig,social:social(rig,pack),scene,pouch,hosts:{desk:part('desk','desk_Bench'),bed:part('bed','bed_Suite')}}):null
  const cushion=settle(rig,layout),weigh=bearing(rig),pillow=pillowNow()
  // 上一格垫子的样子。手照着它搁，见 life/palms.mjs。
  let pad=null
  const cloth=yielding(rig),attend=attentive(),mien=expressive()
  fluff(rig.root)
  shrinkHead(rig)
  const sleeves=[rig.root.getObjectByName('19__左泡袖'),rig.root.getObjectByName('21__右泡袖')]
  scene.add(rig.root)
  let previous,freeSince=0,lastStill=0
  function update({time,target=null,reenter=null,style='daily',gesture=null,poke=null,lookAt=null,cameraPosition=null,things=null,errand=null,sky=null}) {
    // 离线重播从头开始时，不能把上一次离场的脚印当作新的初始站位。
    if(time<gait.gait?.time){
      gait.depart=null
      gait.start=layout.start
      gait.gait=null
      previous=null
      freeSince=lastStill=time
    }
    // 先卸手，再接受最后一个行走目标。相机换位不会突然改变正在回头的角度。
    if (gesture && (!previous || previous.at!==gesture.at || previous.name!==gesture.name)) {
      previous={...gesture}
    } else if (previous && Number.isFinite(gesture?.until)) previous.until=gesture.until
    if (!gesture && previous && previous.until==null) previous.until=time
    if (previous && (time>=previous.until+leaving(previous) || time>=previous.at+lasting(previous,gestureDurations[previous.name]))) previous=null
    if(chair && previous?.name==='desk')previous=null
    // 原站位只是导航锚点，只有明确复选且仍是当前目标时才就地重入。
    gait.reenter=reenter&&layout.spots[reenter]===target?reenter:null
    let seat=chair?.update({time,gesture},gait)
    let activity=life.update(time,gesture,gait)
    if(routines[previous?.name])previous=null
    const releasing=previous && time>=previous.until
    const held=things&&device?.step(time,{gesture,settled:!!activity?.free&&!activity.returning,
      roomy:activity?.roomy??true,spare:activity?.spare??true,things,errand})
    if(!seat&&!activity){
      if(!gait.gait&&gait.start.exit)gait.depart=gait.start.exit
      const leaving=gait.depart
      const automatic=leaving&&gesture?.name===leaving&&gesture.until==null
      gait.target=leaving?(!target||automatic?exits[leaving]:target):releasing||errand?null:target
    }
    gait.style=style
    const {pose,walk}=walkFrame(gait,time,{planWalk:route,floorY})
    if(gait.depart){
      const site=gait.depart
      const automatic=gesture?.name===site&&gesture.until==null
      if(canStand(walk)&&(!walk.moving||gait.target!==exits[site])&&!automatic)gait.depart=null
      else {
        Object.assign(walk,{site,returning:true,phase:'return',busy:true,moving:false})
      }
    }
    if(chair && !seat && gesture?.name==='desk' && time-gesture.at<.20){
      chair.start(walk,gesture,time)
      seat=chair.update({time,gesture},gait)
    }
    if(!seat&&!activity)activity=life.update(time,gesture,gait,walk)
    if(activity){blendRest(pose,walk,activity);previous=null}
    if(seat){applyDesk(pose,walk,seat);previous=null}
    if(previous && previous.cameraYaw==null && !walk.moving && cameraPosition) previous.cameraYaw=lookYaw(cameraPosition,pose)
    pose.lifeTime=time
    // 刚从座位交还导航时先站稳。小动作只在真正闲置后出现，不能从全局时钟中途跳入。
    const engaged=!!(activity||seat||walk.moving||previous||held)
    if(!engaged)lastStill=time
    // 刚才站在家具入口时，原地重新坐下也要先松开手。保存指令到来前最后一帧的空闲秒数。
    pose.idleClock=Math.max(0,(engaged?lastStill:time)-freeSince)
    pose.idleWeight=engaged?1-phase(time-lastStill,0,.37):1
    if(engaged&&time-lastStill>.37)freeSince=time
    const a=expression(pose,time,walk.moving?null:previous,lookAt,cameraPosition,floorY)
    if(activity){activity.routine.expression(a,activity);watchFeet(a,activity)}
    if(seat) study(a,pose,lookYaw(cameraPosition,pose))
    presence(a,pose,time,previous,poke)
    flinch(a,poke,time)
    // 边走边看，隔几秒抬眼看看路。坐在飘窗时偶尔望望海。
    if(held)device.face(a,pose,held,{lean:activity?.lean,
      ahead:activity?activity.ahead??0:.85*pose.active*pulse(time%6.9,4.2,4.72,5.5,6.2)})
    const reacting=previous?.name==='notice'&&!walk.moving
    if(reacting)response?.body?.(a,pose,previous,time,lookAt)
    if(activity?.site==='bed')response?.rest?.(a,pose,time)
    attend(a,activity,pose,time,walk.moving?null:previous)
    a.face=mien(a,{pose,time,gesture:walk.moving?null:previous,held,poke,camera:cameraPosition,rain:sky==='rain'})
    poseBody(rig,hair,pose,time,a)
    poseArms(rig,pose,a)
    if(held){
      if(!activity)device.hands(held,pose)
      if(held.action)walk.told=held
    }
    const support=(a.fish||seat?.lift)?supportArms(rig):null
    if(a.fish){walk.palm=petArms(rig,a,pose,layout);walk.touch=a.fish.push;walk.site='plush';walk.phase=walk.touch>0?'pet':a.fish.feel?'reach':'watch'}
    if(reacting)response?.hands?.(rig,a,pose,previous,time,lookAt)
    if(activity){
      loungeLegs(activity)
      const {routine}=activity
      routine.arms(rig,activity)
      if(held)device.hands(held,pose,{seat:activity.desk,weight:activity.sit,reach:(...a)=>handover(rig,...a)})
    }
    if(seat) lapHands(rig,pose)
    if(seat?.draw)pen.paint(rig,seat.draw)
    if(a.fish)support(a.fish.crouch,a.fish.reach)
    if(seat?.lift)support(seat.lift,seat.lift)
    shoes(activity?.shoes)
    // 手臂和手势都定了，再把手指写进骨架，翻掌的扭转也在这时分给小臂。
    rig.hands.apply()
    rig.root.updateMatrixWorld(true)
    if(activity?.site==='window')onPad(rig,activity,pad)
    if(seat?.fold)onLap(rig,seat)
    pad=walk.support=weigh(activity?.support??seat?.support,time)
    walk.pillow=pillow(time,activity)
    cloth(pose)
    mane?.follow(time,activity)
    ears(time,a,pose)
    bangs(time,a.steady)
    cushion(activity,pose,walk)
    // 手指按本帧床面与身体坐标测量，早一帧的逆矩阵会把上一帧的速度再叠给指尖。
    if(activity?.finishHands){
      activity.finishHands(held?held.loose:1)
      rig.bones.UpperArmR.updateWorldMatrix(true,true)
    }
    // 胳膊弯起来，袖口往肩膀收，不盖住小臂。平时只收一点，收多了露出上头的断口；肘弯到底时小臂把袖口再顶上去一截。
    for(const {morphTargetInfluences:w} of sleeves)w[0]=.14*(1-(1-w[0])**3)+.4*phase(w[0],.85,1)
    light()
    faceLamp(time)
    if(seat){
      if(seat.told)walk.told=seat.told
      walk.busy=true;walk.site='desk';walk.age=seat.time
      walk.phase=seat.returning?'return':seat.draw?.age>0?'paint':'sit'
    }
    // 手脚回到入座前的姿势，可以当场再坐下，这时不算在起身。算的话下一格会把同一件事重派一遍，她就卡在座位边上。
    if(activity?.reenter||seat?.reenter)Object.assign(walk,{reenter:activity?.reenter??seat.reenter,returning:false})
    return walk
  }
  return {root:rig.root,update,dispose(){pen?.dispose();rig.root.removeFromParent()}}
}
