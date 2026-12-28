// 她在屋里的两只耳朵。长什么样、转头时怎么落后，和桌面挂件是同一份，见 desktop3d/ears.mjs。这里只管屋里的事：
// 什么时候抬起、垂下，枕到枕头上时怎么往后收。
import {moodOf,wagging} from '@desk/desktop3d/ears.mjs'
const {sin}=Math
// 手从耳朵底下过时，抬起这么多弧度让开。
const DODGE=.36

// 要在 fitFace 之后调用，那里先换上新耳朵。
export function swingEars({root,bones}){
  const wag=wagging(root,bones)
  // 每帧摆好头以后调用。twitch 是动作里叫耳朵扇一下，face 是这一刻的表情，两样都让耳朵抬起或者垂下。站着不动时也轻轻扇着，走起来扇得大一点。
  return (time,{twitch,face},{active,look,tuckFin=0,raiseFins=0})=>{
    const up=.5*moodOf(face)+1.4*twitch+DODGE*raiseFins+sin(8.4*time-.39)*(.012+.03*active)
    // 朝屋里侧着睡时，右边那只压在枕头上，往后折平。
    wag(time,{L:up+.07*look,R:up-.07*look},{R:tuckFin})
  }
}
