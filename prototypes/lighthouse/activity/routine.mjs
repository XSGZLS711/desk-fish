// 用户选中的坐卧会一直保留。自主活动只有在无路线、无姿态、无投影时才可起步。
export const props=['starLight','orb','artwork','bedLight']
export const keys={2:'window',3:'plush',4:'desk',5:'bed',6:'starLight',7:'orb',8:'artwork',9:'bedLight'}
export const labels={window:'窗边读书',plush:'摸摸小鲸',desk:'坐下画画',bed:'上床睡觉',
   orb:'摇动雪景球',starLight:'星星灯',artwork:'看明信片',bedLight:'床头灯',laptop:'看看笔记本',actor:'打个招呼',
   story:'点亮黄铜灯',lamp:'黄铜灯',star:'点亮空心星',whale:'光鲸'}
export const manualSite=k=>k==='window'||k==='bed'
export function routine(){
  let enabled=true,available=28,count=0,previous='',since=null
  function renew(time){available=time+32;since=null}
  function toggle(t){
    enabled=!enabled
    available=t+2.4;since=null
    return enabled
  }
  function next(time,sky,blocked) {
    if(!enabled||blocked){since=null;return}
    since??=time
    if(time<available || time-since<2.2)return
    const todo=sky==='rain'?['window','artwork','plush','desk','orb','window','desk','plush']:
      sky==='night'?['orb','plush','window','desk','artwork','window','plush','desk']:
      ['plush','window','desk','orb','artwork','plush','desk','window']
    // 同一天气下交错访问，换天色后也不会连续走同一条路线。
    let pick=todo[count++%todo.length]
    if(pick===previous)pick=todo[count++%todo.length]
    available=time+17+(count%3)*4
    previous=pick;since=null
    return pick
  }
  return {renew,toggle,next,get enabled(){return enabled}}
}
