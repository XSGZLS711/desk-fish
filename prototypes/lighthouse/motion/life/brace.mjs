// 起床时两只手撑在床上哪里。先从被子上挪下来，按在身子两边，胳膊从弯着慢慢伸直，把身子撑起来；坐稳了去推被子（bed.mjs）；
// 推完落回床上，撑着转过身去。她胳膊短，坐直了手只够得着肩膀底下那一小块床面，转身时身子却要往床沿挪四十厘米，所以两手轮着抬起来重新落一次，不贴着床面滑。
// 右手搁在被子上面，第一次要绕过被边，落在外头的床单上，不从被子里穿下去。那里离肩膀远一点，身子坐起一半胳膊就伸直了，松开去扶被头，剩下的靠左手撑。
import {Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {putHand} from './arms.mjs'
const V=p=>new Vector3(...p)
// come 是从醒神算起第几秒抬手、第几秒按住，go 是第几秒离开床面、第几秒接上后面的动作。at 是手腕在屋里哪，单位米。
// 指尖、掌心、肘尖朝屋里的哪边：x 往墙，y 往上，z 往床尾。by 是来的半路上绕开多少，off 是走的半路上绕开多少。
export const STOPS={
 R:[
  {come:[1.10,1.72],go:[2.72,3.40],at:[1.592,.354,-.020],fingers:[-.80,-.04,.60],palm:[0,-1,0],elbow:[-.85,.60,-.20],by:[-.075,.045,-.040],off:[-.05,0,0]},
  {come:[4.32,5.26],go:[5.52,6.05],at:[1.572,.360,-.040],fingers:[-.92,-.04,-.30],palm:[0,-1,0],elbow:[.35,.10,-.93],by:[-.06,.01,0],off:[0,.02,0]},
 ],
 L:[
  {come:[1.20,1.80],go:[3.02,3.46],at:[2.140,.358,.035],fingers:[.33,-.04,.94],palm:[0,-1,0],elbow:[.28,.25,-.92],by:[.014,.010,0],off:[.06,.03,0]},
  {come:[4.30,5.10],go:[5.20,5.90],at:[1.937,.356,.298],fingers:[.07,-.04,1],palm:[0,-1,0],elbow:[.95,.10,-.15],by:[.11,.06,-.02],off:[.02,.03,.02]},
 ],
}
/** 把这只手的手腕、手掌、肘尖就地改成撑着床的样子。t 是从醒神算起第几秒，k 是照起床的动作做几成。返回撑住几成。 */
export function brace(rig,t,side,wrist,palm,elbow,up){
 let held=0
 for(const {come,go,at,fingers,palm:face,elbow:to,by,off} of STOPS[side]){
  const leaving=phase(t,...go),there=phase(t,...come)*(1-leaving),k=there*up
  if(!k)continue
  putHand(rig,side,k,{at:V(at),fingers:V(fingers),face:V(face),to:V(to)},wrist,palm,elbow)
  wrist.addScaledVector(V(leaving?off:by),up*Math.sin(Math.PI*there))
  held=Math.max(held,k)
 }
 return held
}
