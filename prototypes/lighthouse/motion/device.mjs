// 拿起、换着用、放下手机和平板的先后。姿势由接入方给，这里只管时间：
// 同一件东西换活动时不放下重拿，换成另一件先收好手里的，收好以前不迈步。
import {phase} from '@desk/room3d/actor/steps.mjs'
import {deviceOf} from '../activity/duty.mjs'
const raise=.48,lower=.64,turnBack=22
export function carry(social) {
  let action=null,last=null
  // settled 表示她在飘窗或床上已经坐好、躺好，两手空出来了。
  function step(time,gesture,settled=false) {
    const dt=last===null?0:Math.max(0,time-last)
    last=time
    const job=(gesture?.name==='device'||settled)&&gesture.until===undefined?gesture.job:null
    const kind=job&&deviceOf(job.activity)
    const held=action?.weight>0?deviceOf(action.activity):null
    const current=()=>!!(kind&&action)&&action.activity===job.activity&&action.id===job.command.id
    if(kind&&!current()&&(!held||held===kind)) {
      // 连着换活动时，从眼下这一帧合成的姿势接过去，手和东西都不跳。
      action={activity:job.activity,id:job.command.id,t:0,weight:held?action.weight:0,rate:action?.rate??0,previous:held?social.pose(action):null,mix:0}
    }
    if(!action)return null
    // 收手时手里还是上一件事，不能替刚接到的下一件报进度。
    const mine=current()
    // 抬到一半就要放下时，手先慢下来再往回走，不会一下子折返。
    const want=mine?1/raise:-1/lower,still=action.weight<=0||action.weight>=1
    action.rate=still?want:action.rate+Math.max(-turnBack*dt,Math.min(turnBack*dt,want-action.rate))
    action.weight=Math.max(0,Math.min(1,action.weight+action.rate*dt))
    if(mine) {
      action.t+=dt
      if(action.previous&&(action.mix=phase(action.t,0,raise))===1)action.previous=null
    }
    if(!(action.weight>0)&&!kind){action=null;social.rest();return null}
    return {weight:phase(action.weight,0,1),ready:mine&&action.t>=raise&&action.weight===1,
      complete:mine&&action.t>=social.duration(action.activity),action}
  }
  // ahead 是边走边看时抬眼看路的那一下，头和眼睛先离开屏幕，手不动。
  return {step,face:(a,held,{lean=0,ahead=0}={})=>social.face(a,held.action,held.weight*(1-ahead),lean),
    hands:(held,place,reach)=>social.hands(held.action,held.weight,place,reach)}
}
