// 离上一帧多久才画下一帧，单位为秒。走动和做事时每秒 60 帧，别的时候 30 帧，高刷屏上也不多画。
// 屏幕刷新偶尔晚到两毫秒，下一次就显得早。门槛要比一帧短一截，不然早到的那次会被跳过，走动时每秒少画一两帧。
export const due=(gap,lively)=>gap>=(lively?1/80:1/36)

// 她这会儿动得快不快：走动、拿放东西、做动作、坐下、起身都算快。躺着睡或捧着平板看久了动得慢，翻身和收尾时照常。
// 起身那几秒手上的事已经记作做完，gesture 是空的，只有 pose.busy 还认得出来。
const long=14
export const lively=({pose,errand,gesture,pressing,time})=>{
  if(pose.moving||errand)return true
  if(!gesture)return !!pose.busy
  return !gesture.job||pressing||gesture.until!==undefined||time-gesture.at<=long||pose.phase==='roll'
}
// 停下以后再照快的画这么多秒，头发和裙子还在晃。
export const settle=1.5
