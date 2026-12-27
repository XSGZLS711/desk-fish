// 上床、上飘窗都先脱鞋。坐稳、两脚还踩着地的时候插进来这一段：抬起脚跟，脚从鞋里抽出来，左脚先，右脚跟着。
// 起身时照原路把脚伸回去踩实。鞋一直留在坐下时那两个脚印上，不收走，也不变没。
import {phase} from '@desk/room3d/actor/steps.mjs'
const {sin,cos,PI}=Math
/** 这一段有多长，秒。 */
export const SLIP=1.94
// 每只脚从第几成开始抽，抽多久。
const turns={L:[.10,.60],R:[.38,.88]}
// 脚趾离脚踝多远。脚跟抬起 a 时脚尖不动，脚踝往前送多少、往上抬多少。
const toe={ahead:.115,below:.070}
const roll=a=>({ahead:toe.ahead*(1-cos(a))+toe.below*sin(a),up:toe.ahead*sin(a)-toe.below*(1-cos(a))})
/** u 是这一段走了几成。脚离开鞋以后悬在鞋上方，s.plants 跟着换成这个位置，抬腿和落脚都从这里算。
 * 先抬脚跟，脚踝不往前送，再往后往上抽，脚尖正好从鞋带底下退出来，过了后帮才往前伸。
 * 飘窗矮，坐着膝盖本来就高。low 时先把腿往前伸开再脱，脱完两脚伸在前面，膝盖不会把裙子顶起来。 */
export function slip(s,u,low){
  if(!(u>0))return
  s.shoes={}
  for(const side of ['L','R']){
    const [from,to]=turns[side],e=phase(u,from,to),n=side==='L'?1:-1
    if(!(u>from))continue
    const {position,yaw}=s[side],shoe=position.clone()
    const reach=low?.10*phase(e,0,.34):0,hop=low?.012*sin(PI*phase(e,0,.34)):0
    const lift=.46*phase(e,0,.36)-.20*phase(e,.70,1)
    const ahead=reach-.070*phase(e,.24,.64)+(low?.066:.080)*phase(e,.60,1)
    // 抽出来以后脚尖抖两下。
    const free=phase(e,.86,1),wiggle=free*(1-phase(u,to+.02,to+.26))*sin(26*(u-to))
    position.x+=sin(yaw)*ahead+n*cos(yaw)*.006*free
    position.z+=cos(yaw)*ahead-n*sin(yaw)*.006*free
    position.y+=roll(lift).up+.075*phase(e,.24,.66)+hop
    s[side].pitch+=lift+.13*wiggle
    // 鞋被脚带着翘一下后跟，往后蹭一点，歪一点，不会一直像刚摆好那样齐。
    const drag=phase(e,.16,.52),pitch=.08*sin(PI*phase(e,.05,.5)),slide=reach-.012*drag+roll(pitch).ahead
    shoe.x+=sin(yaw)*slide;shoe.z+=cos(yaw)*slide;shoe.y+=hop+roll(pitch).up
    s.shoes[side]={position:shoe,yaw:yaw+(n>0?.10:-.17)*drag,pitch}
    s.plants[side]={position:position.clone(),yaw,pitch:s[side].pitch}
  }
  s.kick=phase(u,0,.16)*(1-phase(u,.86,1))
  s.kickSide=phase(u,.08,.30)*(1-phase(u,.34,.52))-phase(u,.40,.58)*(1-phase(u,.80,.96))
}
/** 低头看着脚，抽哪只脚身子就往另一边歪一点。 */
export function watchFeet(a,s){
  if(!s.kick)return
  a.pitch+=.30*s.kick
  a.tilt+=.17*s.kick
  a.down+=.30*s.kick
  a.roll-=.07*s.kickSide
  a.chestRoll=(a.chestRoll??0)-.075*s.kickSide
  a.smile+=.10*s.kick
}
