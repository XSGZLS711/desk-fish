// 拿起、换着用、放下手机和平板的先后。姿势由接入方给，这里只管时间：
// 同一件东西换活动时不放下重拿，换成另一件先收好手里的，收好以前不迈步。
import {phase} from '@desk/room3d/actor/steps.mjs'
import {deviceOf} from '../activity/duty.mjs'
const raise=.48,lower=.64
export function carry(social) {
  let action=null,last=null
  function step(time,gesture) {
    const dt=last===null?0:Math.max(0,time-last)
    last=time
    const job=gesture?.name==='device'&&gesture.until===undefined?gesture.job:null
    const kind=job&&deviceOf(job.activity)
    const held=action?.weight>0?deviceOf(action.activity):null
    const current=()=>!!(kind&&action)&&action.activity===job.activity&&action.id===job.command.id
    if(kind&&!current()&&(!held||held===kind)) {
      // 连着换活动时，从眼下这一帧合成的姿势接过去，手和东西都不跳。
      action={activity:job.activity,id:job.command.id,t:0,weight:held?action.weight:0,previous:held?social.pose(action):null,mix:0}
    }
    if(!action)return null
    // 收手时手里还是上一件事，不能替刚接到的下一件报进度。
    const mine=current()
    if(mine) {
      action.t+=dt
      action.weight=Math.min(1,action.weight+dt/raise)
      if(action.previous&&(action.mix=phase(action.t,0,raise))===1)action.previous=null
    }else action.weight-=dt/lower
    if(!(action.weight>0)&&!kind){action=null;social.rest();return null}
    action.weight=Math.max(0,action.weight)
    return {weight:phase(action.weight,0,1),ready:mine&&action.t>=raise&&action.weight===1,
      complete:mine&&action.t>=social.duration(action.activity),action}
  }
  return {step,face:(a,held)=>social.face(a,held.action,held.weight),hands:held=>social.hands(held.action,held.weight)}
}
