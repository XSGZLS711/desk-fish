// 看明信片。信匣里那张是真的东西：手捏住它右边拿出来，低头看画，抬头找墙上哪张和它一样，再低头细看一遍，
// 举到墙上那张旁边比一比，放回匣子里。身子、头和胳膊照真人看一张纸的那一段从头演到尾，见 takes.mjs 的 card。
// 先定明信片此刻在哪、朝哪，手再捏着它的边跟过去，不会明信片到了手还没到。
import {Matrix4,Quaternion,Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {place} from '@desk/hands/rig.mjs'
import {grips} from '@desk/hands/grips.mjs'
import {armOf,curls,elbow,embody,enact,makeWay,shoulderOf} from './act.mjs'
import {clock} from './clock.mjs'
import {gaze,stoop} from './reach.mjs'
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion()
const {PI,max,min,sin}=Math
const unit=.2

// 左边是屋里的第几秒，右边是真人那一段的第几秒。看画的时候多停一停，手去够、去放的快慢不动。
const knots=[[0,0],[2.45,2.45],[2.85,2.72],[3.8,3.62],[5.05,4.3],[6.55,5.8],[7.05,6.25],[8.3,6.7],[9.2,7.5],[10.8,9.1],[11.95,10.2],[12.3,10.45],[13.55,11.7]]
// 手指碰到明信片、把它捏着提起来、放好松开，各在第几秒。中途叫走她时，手里拿着的先放回去，从 back 这一秒接着演，走得快一点。
const pinched=2.5,lifting=2.72,let_go=10.42
export const {seconds,leaving,course}=clock({knots,grab:lifting,free:let_go,clear:11,undo:[[1.3,11.02],[1.5,10.93],[1.82,10.7],[2.1,10.43],[pinched,let_go],[lifting,10.2]],back:9.2,haste:1.3})
// 从第几秒到第几秒在细看那张画，眼睛从左到右扫一道要多久。
const scanning=[6.95,8.6,.55]

// 明信片在她面前的几个位置，从胯心量，单位米：低头看的时候、举起来比的时候。lean 是往后仰多少，aside 是画面往她左边转多少，roll 是歪了多少。
const held={
  look:{s:4.2,at:[-.02,.245,.285],lean:.35,aside:.18,roll:.05},
  raise:{s:8.1,at:[-.098,.335,.288],lean:0,aside:.5,roll:.03},
}
// 捏着右边那条边，比正中高两厘米，小指才让得开匣子的边板。明信片画面朝 +Z，按人物单位量，宽 .16 米。从头到尾都是这一种捏法，纸在指间不转。
const grip=place('R',grips.card)
grip.at.add(V(.08/unit,.107,0))
const handOn=(card,aside=0)=>({at:grip.at.clone().add(V(aside,0,0)).applyQuaternion(card.turn).add(card.at),turn:card.turn.clone().multiply(grip.turn)})
// 真人手里那张纸此刻在哪，从肩膀量。
function sheet(s){
  const {at,turn}=armOf(enact('card',s),'R'),q=turn.multiply(grip.turn.clone().invert())
  return {at:at.sub(grip.at.clone().applyQuaternion(q)),turn:q}
}
const anchor=Object.fromEntries(Object.entries(held).map(([name,{s,at,lean,aside,roll}])=>{
  const real=sheet(s)
  return [name,{shift:V(...at).divideScalar(unit).sub(real.at),turn:rotate(-lean,PI-aside,0).multiply(rotate(0,0,roll)).multiply(real.turn.invert())}]
}))
// 真人从低头看到举起来，手走到了几成。
const low=sheet(held.look.s).at,rise=sheet(held.raise.s).at.sub(low),raised=s=>s>=held.raise.s?1:min(1,max(0,sheet(s).at.sub(low).dot(rise)/rise.lengthSq()))
// 在身前时跟着真人的手走，只把位置和朝向挪到她看得见的地方。
function before(s,hip){
  const k=raised(s),{at,turn}=sheet(s)
  return {at:at.add(anchor.look.shift.clone().lerp(anchor.raise.shift,k)).add(hip),turn:anchor.look.turn.clone().slerp(anchor.raise.turn,k).multiply(turn)}
}
// out 是离开匣子多远，lifted 是提起来多高，turned 是朝她转过来多少：拿的时候先提后收，放的时候先转回去，过去了再落下。
const beats=s=>({
  reach:phase(s,1.82,2.5)*(1-phase(s,10.5,11.1)),grip:phase(s,2.5,2.72)*(1-phase(s,10.2,10.42)),
  lifted:phase(s,2.72,3.3)*(1-phase(s,8.7,10.2)),out:phase(s,2.82,3.62)*(1-phase(s,8.8,9.95)),
  turned:phase(s,2.95,3.8)*(1-phase(s,8.8,9.95)),
  bow:phase(s,1.7,2.55)*(1-phase(s,2.9,3.6))+phase(s,9.25,10.05)*(1-phase(s,10.4,11.2)),
})
const towards=(s,...spans)=>spans.reduce((sum,[a,b,c,d])=>sum+phase(s,a,b)*(1-phase(s,c,d)),0)

// letter 是匣子里那张，平时归匣子，拿起来归她。look 是墙上要对照的那张画的正中。
export function postcard({letter,wall,spot}){
  const box=letter.parent,rest={at:letter.position.clone(),turn:letter.quaternion.clone(),size:letter.scale.x}
  box.updateWorldMatrix(true,false)
  const lying=new Matrix4().compose(rest.at,rest.turn,V(1,1,1)).premultiply(box.matrixWorld),at=V(),turn=Q()
  lying.decompose(at,turn,V())
  const mail={...spot,at:at.toArray()}
  // 上一格明信片在哪，眼睛看着它。
  let seen=null
  function home(){
    seen=null
    if(letter.parent===box)return
    box.add(letter)
    letter.position.copy(rest.at);letter.quaternion.copy(rest.turn);letter.scale.setScalar(rest.size)
  }
  const resting=root=>({at:root.worldToLocal(at.clone()),turn:root.quaternion.clone().invert().multiply(turn)})
  function cardAt(s,root,hip){
    const {lifted,out,turned}=beats(s),low=resting(root)
    if(!lifted&&!out&&!turned)return low
    const near=before(s,hip)
    return {at:V(0,low.at.y+(near.at.y-low.at.y)*lifted,0).add(V(low.at.x,0,low.at.z).lerp(V(near.at.x,0,near.at.z),out)),turn:low.turn.slerp(near.turn,turned)}
  }
  function body(a,pose,gesture,time){
    const {moments,up,...rest}=course(gesture,time)
    for(const [s,w] of moments){
      const k=w*up,{bow}=beats(s)
      embody(a,pose,enact('card',s),k)
      const tray=towards(s,[1.7,2.3,2.95,3.5],[9.05,9.6,10.5,11.1])
      stoop(a,pose,mail,{bow:bow*k,look:tray*k})
      gaze(a,pose,wall,towards(s,[.2,.75,1.65,2.2],[4.4,4.9,5.75,6.1],[7.25,7.8,8,8.4])*k*.8)
      // 俯下身去，左脸边就是敞开的柜门，鬓角先稳住，不荡到门板上。
      a.steady+=.7*towards(s,[1.6,2,3.3,3.7],[9,9.45,10.85,11.25])*k
      if(seen)gaze(a,pose,seen,towards(s,[2.95,3.5,4.35,4.8],[5.8,6.15,7.3,7.7],[8.05,8.5,9.05,9.5])*k)
    }
    makeWay(a,{L:.42},rest,{L:.2,R:.4})
    // 细看的时候眼睛从左到右一道一道扫过去。
    const [from,to,line]=scanning,t=time-gesture.at
    if(t>from&&t<to&&gesture.until===undefined){
      const along=(t-from)%line/line
      a.eyes+=2.9*(along<.8?1-2.5*along:2*phase(along,.8,1)-1)*phase(t,from,from+.15)*(1-phase(t,to-.15,to))
    }
  }
  function hands(rig,a,pose,gesture,time){
    const {moments,left}=course(gesture,time),{root}=rig,hip=rig.hip
    let hand=null,card=null,holding=0,weight=0,near=0,total=0
    const pole=V()
    for(const [s,w] of moments){
      const act=enact('card',s),{joint,out}=shoulderOf(rig,pose,'R'),arm=armOf(act,'R'),free=out(arm),{reach,grip:closed}=beats(s)
      const own=cardAt(s,root,hip),on=handOn(own,.17*(1-closed))
      free.at.lerp(on.at,reach);free.turn.slerp(on.turn,reach)
      // 从匣子边板上头绕过去，不从板里穿。收回来时先离开柜子再往下放，指尖不碰柜沿。
      free.at.add((s>let_go?V(0,.2,-.15):V(0,.3,0)).multiplyScalar(sin(PI*reach)))
      pole.addScaledVector(elbow(arm,free.at.clone().sub(joint)),w)
      total+=w
      const k=w/total,mix=(a,b)=>a*(1-k)+b*k
      if(!hand){hand=free;card=own}
      else{
        hand.at.lerp(free.at,k);hand.turn.slerp(free.turn,k)
        card.at.lerp(own.at,k);card.turn.slerp(own.turn,k)
      }
      holding=mix(holding,closed);near=mix(near,reach)
      weight=mix(weight,towards(s,[1.3,1.8,11.05,11.6]))
      rig.hands.R.add(curls(act,'R'),w*left*(1-reach))
    }
    const taken=moments.some(([s])=>s>=pinched&&s<let_go)
    if(taken){
      if(holding===1)hand=handOn(card)
      if(letter.parent!==root)root.add(letter)
      letter.position.copy(card.at);letter.quaternion.copy(card.turn);letter.scale.setScalar(rest.size/unit)
    }else home()
    const k=weight*left
    rig.hold('R',hand.at,hand.turn,k,pole)
    rig.hands.R.toward('offer',.85*near*(1-holding)*k).toward('card',holding*k)
    seen=taken?letter.getWorldPosition(V()).toArray():null
  }
  return {body,hands,home}
}
