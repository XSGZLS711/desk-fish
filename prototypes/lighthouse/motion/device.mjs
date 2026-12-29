// 平板和手机在她手里时怎么拿：看着、抱在胸前、从架子上拿起来、放回去、揣进围裙上的小兜。
// 东西一直是同一件实物。先定它此刻在哪、朝哪，两手再按它身上的握点跟过去，不会东西到了手还没到。
// 去哪儿拿、什么时候放由 activity/belongings.mjs 安排，看的样子由 social 给，时间表在 handling.mjs。
import * as T from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {place} from '@desk/hands/rig.mjs'
import {grips as table} from '@desk/hands/grips.mjs'
import {deviceOf} from '../activity/duty.mjs'
import {spotOf,restingAt} from '../activity/places.mjs'
import {beatAt} from './handling.mjs'
import {stoop} from './life/reach.mjs'
import {lowerElbow,slacken} from './life/arms.mjs'
import {inPouch,sideways} from '../portrait/pouch.mjs'
const V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion()
const {sin,PI,max,min}=Math
const raise=.48,lower=.64,turnBack=22
const names=['tablet','phone']
// 抬到一半就要放下时，手先慢下来再往回走，不会一下子折返。
function slide(up,down){
  let x=0,rate=0
  return {
    toward(want,dt){
      const to=want?1/up:-1/down,still=x<=0||x>=1
      rate=still?to:rate+max(-turnBack*dt,min(turnBack*dt,to-rate))
      x=max(0,min(1,x+rate*dt))
    },
    get raw(){return x},
    get value(){return phase(x,0,1)},
    set(v){x=v;rate=0},
  }
}
// 走路和坐下时平板竖着贴在胸前，屏幕朝里，左小臂横过来搂住，右手空着。位置从髋心量，单位米。
const hug={at:[0,.120,.166],lean:-.19}
// 手机揣在围裙正中的小兜里，横着，屏幕贴着肚子。往外抽时先顺着围裙的坡，出了兜口再往身前让，不蹭腰带和领结。
// 机头那一头先翘起来，整个往她左手边斜着出来，手腕不用往下折。
const nook=deep=>{
  const s=1-deep,clear=phase(s,.30,1),swing=phase(s,0,.6)
  return {at:inPouch(.06*phase(s,.4,1),.2475-.50*s,.045-.045*phase(deep,.6,1)+.09*clear),
    turn:rotate(.40*clear,0,0).multiply(sideways).multiply(rotate(0,0,-.46*swing))}
}
const lerp=(a,b,k)=>({at:a.at.clone().lerp(b.at,k),turn:a.turn.clone().slerp(b.turn,k)})
// 手握着东西：知道东西在哪，算出手在哪；知道手在哪，算出东西在哪。
const handOn=(body,g)=>({at:g.at.clone().applyQuaternion(body.turn).add(body.at),turn:body.turn.clone().multiply(g.turn)})
const heldBy=(hand,g)=>{
  const turn=hand.turn.clone().multiply(g.turn.clone().invert())
  return {at:hand.at.clone().sub(g.at.clone().applyQuaternion(turn)),turn}
}
// 东西平放着时，手从近身这边贴着两侧伸过去，指尖朝前。绕握着的那条横轴转，拿起来以后再转回去。
const axle=V(0,-.10,0)
const hinge=(g,k)=>{
  const q=rotate(-k,0,0)
  return {...g,at:g.at.clone().sub(axle).applyQuaternion(q).add(axle),turn:q.multiply(g.turn)}
}

// hosts 是每处家具的那一组：东西放下以后归它，跟着一起隐藏、一起点选。pouch 是围裙上的小兜。
export function carry({rig,social,hosts={},scene,pouch}){
  const {root}=rig,{items,grasp}=social
  const hip=rig.hip.clone(),unit=.2
  const fromHip=([x,y,z])=>V(x,y,z).divideScalar(unit)
  const spine=()=>root.worldToLocal(rig.bones.Spine.getWorldPosition(V()))
  // 抱着时平板下半截挨着小兜。上身往前倾、裙子往前摆时兜面会顶上来，平板就在手底下跟着斜过去，上沿往怀里靠。
  // 靠到快碰着领结时不再往里，改成整块往外让。斜过去以后慢慢才放回来，不跟着每一步扇，也不一下子顶开。
  // 小步快走、踮着脚探路时头一步抬腿高，兜面来得快，照它眼下的快慢提前 soon 秒让。
  const tall=.49,room=.08,soon=.10
  let want=0,slant=0,before=[]
  function against(body,k,dt){
    const back=body.turn.clone().invert()
    want=max(0,want-.12*dt)
    for(const [i,world] of pouch.front().entries()){
      const {x,y,z}=root.worldToLocal(world).sub(body.at).applyQuaternion(back),near=z+.075
      const deep=near+(dt&&before[i]<near?(near-before[i])/dt*soon:0)
      before[i]=near
      if(deep>0&&y<0)want=max(want,min(deep/-y,(deep+room)/(tall-y))*phase(y,-.64,-.46)*(1-phase(Math.abs(x),.60,.72)))
    }
    slant+=(want-slant)*(1-Math.exp(-dt/(want>slant?.04:.08)))
    body.turn.multiply(rotate(-k*slant,0,0))
    body.at.add(V(0,0,k*max(0,tall*slant-room)).applyQuaternion(body.turn))
    return k*slant
  }
  // 站直时脊柱在哪儿只量这一次。弯腰、坐着、躺着时，拿着的东西跟着上身搬过去。
  const upright=spine()
  const embrace={at:fromHip(hug.at).add(hip),turn:rotate(hug.lean,0,0)}
  const wrap=place('L',table.tabletHug),flat=place('L',table.handsetPocket)
  const over=place('L',table.tabletHugOver),under=place('R',table.tabletHugUnder)
  const look=slide(raise,lower),clasp=slide(.70,.68),aid=slide(.62,.85),loose=slide(.30,.10)
  aid.set(1)
  const size=Object.fromEntries(names.map(name=>[name,items[name].scale.x]))
  const at=Object.fromEntries(names.map(name=>[name,null]))
  let action=null,last=null

  function along(k,{tilt=0,lift=0,out=0},chest){
    const full=chest.clone().multiply(rotate(tilt,0,0))
    const to=spine().add(V(0,lift,out).divideScalar(unit).applyQuaternion(full))
    const turn=Q().slerp(full,k),end=upright.clone().lerp(to,k)
    return p=>({...p,at:p.at.clone().sub(upright).applyQuaternion(turn).add(end),turn:turn.clone().multiply(p.turn)})
  }
  // 坐着时膝盖离上身越近，围裙顶得越高，坐下去那一下还会鼓起来。平板下沿一直留在它上面，差多少就举高多少。
  const joint=name=>root.worldToLocal(rig.bones[name].getWorldPosition(V()))
  function overLap(body,chest,sit){
    const up=V(0,1,0).applyQuaternion(chest),flex=max(...['L','R'].map(k=>joint('Shin'+k).sub(joint('Thigh'+k)).angleTo(up.clone().negate())))
    const lap=-.10+.12*phase(flex,.17,1.05)+.17*phase(flex,1.40,2.75)+.036*sin(PI*sit)
    const low=V(0,-.0985/unit,0).applyQuaternion(body.turn).add(body.at).sub(spine()).dot(up)*unit
    return max(0,lap+.016-low)
  }
  // 坐着低头时刘海往前垂。平板上沿离头近过 brow，就往外斜，下沿不动。
  // 弯腰站起来的那一下头低得急，刘海还要往前荡一截。平板下沿到了嘴边就是这时候：整块往外让到离头 chin，上沿再多斜出去 swing。
  const brow=.285,swing=.02,chin=.19,half=.0985
  function offBrow(body,k){
    const turn=root.quaternion.clone().invert().multiply(rig.bones.Head.getWorldQuaternion(Q())).invert(),up=()=>V(0,half/unit,0).applyQuaternion(body.turn)
    const fromHead=p=>p.sub(joint('Head')).applyQuaternion(turn).multiplyScalar(unit),low=body.at.clone().sub(up()),edge=fromHead(low.clone())
    // 平板让到身子旁边时不在脸前头，不管。
    const ahead=p=>1-phase(Math.abs(p.x),.12,.22),bent=phase(edge.y,-.09,-.03)*ahead(edge)
    low.add(V(0,0,k*bent*max(0,chin-edge.z)/unit).applyQuaternion(turn.clone().invert()))
    const top=fromHead(low.clone().add(up()).add(up()))
    body.turn.multiply(rotate(k*max(0,brow+swing*bent-top.z)/(2*half)*phase(top.y,.07,.12)*ahead(top),0,0))
    body.at.copy(low.add(up()))
  }
  const resting=(name,item)=>{
    const spot=spotOf(name,item)
    return {at:root.worldToLocal(V(...spot.at)),turn:root.quaternion.clone().invert().multiply(restingAt(spot))}
  }
  // 放在家具上的东西归那件家具，只在换地方时摆一次。
  function settle(name,where){
    const item=items[name]
    item.visible=where!=='pocket'
    if(at[name]===where)return
    at[name]=where
    if(where==='pocket')return
    const spot=spotOf(where,name),host=hosts[spot.on]??scene
    host.updateWorldMatrix(true,false)
    const world=new T.Matrix4().compose(V(...spot.at),restingAt(spot),V(1,1,1).multiplyScalar(unit*size[name]))
    host.add(item)
    world.premultiply(host.matrixWorld.clone().invert()).decompose(item.position,item.quaternion,item.scale)
  }
  // 拿到手里就归她，往后的位置都在她自己的坐标里算。
  function own(name){
    if(at[name]==='hand')return
    at[name]='hand'
    root.add(items[name])
    items[name].scale.setScalar(size[name])
    items[name].visible=true
  }
  function put(name,{at:p,turn}){
    const item=items[name]
    item.visible=true
    item.position.copy(p)
    item.quaternion.copy(turn)
    item.updateWorldMatrix(true,true)
  }

  // things 是每样东西此刻在哪。errand 是正在拿或放的那一下。settled 表示她在飘窗或床上已经坐好、躺好，两手空出来了。
  // roomy 是怀里放得下平板。坐下去膝盖和裙子会顶上来，那时要举在身前。spare 是右手腾得开，
  // 撑着坐下、挪腿、拉被子的时候腾不开，平板由左手举着。
  function step(time,{gesture=null,settled=false,roomy=true,spare=true,things,errand=null}){
    const dt=last===null?0:max(0,time-last)
    last=time
    const item=errand?.item??names.find(name=>things[name]==='hand')??null
    const job=item&&!errand&&(gesture?.name==='device'||settled)&&gesture.until===undefined?gesture.job:null
    const watching=!!job&&deviceOf(job.activity)===item
    const current=()=>watching&&!!action&&action.activity===job.activity&&action.id===job.command.id
    // 连着换活动时，从眼下这一帧合成的姿势接过去，手和东西都不跳。
    if(watching&&!current())action={activity:job.activity,id:job.command.id,t:0,previous:action&&look.raw>0?social.pose(action):null,mix:0}
    const mine=current()
    look.toward(mine,dt)
    clasp.toward(item==='tablet'&&!errand&&!mine&&roomy,dt)
    if(mine){
      action.t+=dt
      if(action.previous&&(action.mix=phase(action.t,0,raise))===1)action.previous=null
    }else if(!look.raw)action=null
    aid.toward(spare,dt)
    // 右手整只离开平板以后，手指才慢慢去贴别的东西。
    loose.toward(!aid.raw,dt)
    if(aid.raw)loose.set(0)
    if(item!=='tablet')clasp.set(0)
    if(!clasp.raw){want=slant=0;before=[]}
    social.light(item==='tablet'?look.value:0)
    for(const name of names)if(name!==item)settle(name,things[name])
    const beat=errand?beatAt(errand.kind,time-errand.at):null
    // 手机在兜里时兜面微微鼓着，手伸进来时撑开。
    pouch.shape(beat?.deep??Number(things.phone==='pocket'),beat?.open??0)
    if(!item)return null
    return {item,errand,beat,action,dt,look:look.value,clasp:clasp.value,aid:aid.value,loose:loose.value,spot:errand?.place?spotOf(errand.place,item):null,
      // 收手时手里还是上一件事，不能替刚接到的下一件报进度。
      ready:mine&&action.t>=raise&&look.raw===1,complete:mine&&action.t>=social.duration(action.activity)}
  }
  // 眼睛先看东西，再弯腰。ahead 是边走边看时抬眼看路的那一下，头和眼睛先离开屏幕，手不动。
  function face(a,pose,held,{lean=0,ahead=0}={}){
    if(held.action)social.face(a,held.action,held.look*(1-ahead),lean)
    const {beat,spot}=held
    if(spot)stoop(a,pose,spot,beat)
    else if(beat){
      // 低头看着小兜。
      a.pitch+=.40*beat.look;a.down+=.6*beat.look
    }
  }
  const idle={tablet:{activity:'view',t:0},phone:{activity:'message',t:0}}
  // seat 是坐着、躺着时上身怎么带着平板走，both 是右手也搂着平板的程度。reach 把右手从撑着的地方送过去。
  function hands(held,pose,{seat=null,weight=0,reach=rig.hold}={}){
    const {item,errand,beat,action,look,clasp,aid,spot}=held
    own(item)
    const calm=social.hold(idle[item],weight),lean=max(beat?.bow??0,weight,1-look)
    let now=calm
    if(action&&look){
      const busy=social.hold(action,weight)
      now={...lerp(calm,busy,look),p:busy.p,hands:Object.fromEntries(['L','R'].map(side=>[side,
        {...lerp(calm.hands[side],busy.hands[side],look),weight:busy.hands[side].weight*look+calm.hands[side].weight*(1-look)}]))}
    }
    let body=along(lean,seat?{tilt:seat.tilt*weight,lift:seat.lift*weight,out:seat.out*weight}:{},pose.chest)(now)
    const grips={L:{...now.hands.L},R:{...now.hands.R}}
    // 拉被子、推被子时平板让到身子左边，竖着夹在手里，不挡着被子。右手还扶着就先不动，等它松开。
    const away=(seat?.aside?.k??0)*(1-aid)
    if(seat&&weight){
      const apart=1-clasp,rise=overLap(body,pose.chest,weight)*phase(weight,0,.12)*(1-look)*apart*(1-(seat.flat??0))
      // 平板是斜着捧的，手从下面托上来，指尖朝上，手腕才不往小指那边折。举得越高，手越往下角挪，也离脸远一点。
      const high=min(1,rise/.16)
      body.at.add(V(0,rise,.022*high).divideScalar(unit).applyQuaternion(pose.chest))
      for(const side of ['L','R']){
        grips[side]=hinge(grips[side],(seat.cup*weight+.4*high)*apart*(1-away))
        grips[side].at.y-=.05/unit*high*apart
      }
    }
    if(away){
      const {at:p,turn}=seat.aside
      body=lerp(body,{at:root.worldToLocal(p.clone()),turn:root.quaternion.clone().invert().multiply(turn)},away)
      // 从鬓角外面绕过去，也不蹭着围裙。round 是绕多宽，躺着要起身时本来就举得高，再抬胳膊就绷直了，那时收着一点。
      body.at.add(seat.aside.round.clone().multiplyScalar(sin(PI*away)/unit))
      // 左手够不到那么远，平板就跟着手往肩膀这边收，不从手里飞出去，胳膊也不绷直。
      const wrist=handOn(body,grips.L).at,far=wrist.clone()
      slacken(wrist,joint('UpperArmL'),phase(away,0,.1),1/unit)
      body.at.add(wrist.sub(far))
    }
    // 躺平了刘海往两边落，不往前垂，照旧捧得近一点，胳膊才弯得住。
    if(seat&&item==='tablet')offBrow(body,weight*(1-(seat.flat??0)))
    const full=beat?beat.reach:1,grip=beat?beat.grip:1
    // 右手去拉被子以前先整只离开平板，后面按被面摆手的那一步才接得上。
    const both=phase(seat?.both??0,.12,1)
    let left=0
    if(clasp){
      // 躺着时下沿搁在被头上面，不压进被子里。
      // 抱进怀里：平板先贴过来，左手绕过边框搂到外面，搂稳了右手才松开。半路往外让开，拇指从边框外面绕，不从平板里穿。
      const near=phase(clasp,0,.82),lying=seat?.flat??0
      const chest=along(1,seat?{lift:.4*seat.lift*weight*(1-lying)+.020*lying,out:.012*lying}:{},pose.chest)(embrace)
      body=lerp(body,chest,near)
      const leaning=against(body,(1-weight)*phase(clasp,0,.12),held.dt)
      // 躺着时平板举得高，先往怀里收一截，手再绕过去。
      left=phase(clasp,.08+.12*lying,.72+.12*lying)
      // 平板斜过去时手指跟着往下偏一点，手腕才不往拇指那边折。
      grips.L=lerp(grips.L,lerp({...wrap,turn:rotate(0,0,.45*leaning).multiply(wrap.turn)},over,both),left)
      grips.L.at.add(V(.32,0,.04).multiplyScalar(sin(PI*left)))
      if(both){
        grips.R={...lerp(grips.R,under,left),weight:grips.R.weight}
        grips.R.at.add(V(-.32,0,.04).multiplyScalar(sin(PI*left)))
      }
      grips.R.weight*=1-phase(clasp,.62,1)*(1-both)
    }
    grips.R.weight*=aid
    // 右手松开、扶回来都从边框外面绕，拇指不从平板里穿。
    if(aid>0&&aid<1)grips.R.at.add(V(-.10*sin(PI*aid),0,0))
    if(spot){
      const rest=resting(errand.place,item)
      body=lerp(body,rest,beat.there)
      // 先提起来离开架子，再收到身前。放回去时从上面落下。
      body.at.add(V(0,.16*sin(PI*beat.there)*spot.rise,0))
      if(spot.hinge)for(const side of ['L','R'])grips[side]=hinge(grips[side],spot.hinge*beat.there)
    }else if(errand){
      // 小兜跟着髋走。手机从兜里抽出来，过了兜口才抬到眼前，在指间转四分之一圈。
      const hips=pose.hips??Q(),stowed=nook(beat.deep)
      body=lerp(body,{at:stowed.at.sub(hip).applyQuaternion(hips).add(hip),turn:hips.clone().multiply(stowed.turn)},beat.mouth)
      body.at.add(V(0,0,.20).multiplyScalar(sin(PI*beat.mouth)))
      grips.L={...lerp(grips.L,flat,beat.turn),weight:1}
    }
    put(item,body)
    if(errand?.kind==='stow'||errand?.kind==='draw')items[item].visible=beat.deep<.995
    for(const side of ['R','L']){
      const n=side==='L'?1:-1,g=grips[side],w=full*(g.weight??1)
      if(!w)continue
      // 手指还没合上时，手腕先让在两边。去兜里拿时先停在兜口上方、离开肚子一点，再顺着指尖的方向伸进去，出来时原路退回。
      const aside=spot?V(n*.17*(1-grip),0,0):beat?V(0,-.32*(1-beat.dip),0).applyQuaternion(g.turn).add(V(0,0,.10*phase(1-beat.dip,.4,1))):V()
      const {at:p,turn:palm}=handOn(body,{at:g.at.clone().add(aside),turn:g.turn})
      if(side==='R'&&w<1)reach(side,p,palm,w)
      else rig.hold(side,p,palm,w)
      // 单手托着手机不看时胳膊肘收下来，伸进小兜时往外张开，手腕才是直的。
      if(item==='phone'&&side==='L')lowerElbow(rig,side,(.32*(1-look)*(1-phase(beat?.mouth??0,0,.35))-(.6+.6*(beat?.deep??0))*phase(beat?.mouth??0,.40,1))*w)
      if(seat?.elbows)lowerElbow(rig,side,-seat.elbows[side]*(1-clasp)*weight*w)
    }
    if(now.p&&action&&look)social.swipe(now.p,look*(1-clasp))
    rig.hands.L.toward(grasp.L,full).toward('handsetPocket',(beat?.turn??0)*full).toward('lap',left).toward('offer',.8*(1-grip)*full)
    const right=full*(grips.R.weight??1)
    rig.hands.R.toward(grasp.R,right).toward('lap',left*both*right).toward('offer',.8*(1-grip)*right)
  }
  return {step,face,hands}
}
