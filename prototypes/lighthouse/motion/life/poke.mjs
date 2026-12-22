// 被戳时缩一下肩、歪头笑。睡着时只嘟囔着晃晃头，不睁眼。
// 分量叠在当下的表情上，双手、双脚和手里的东西仍由原来的动作决定。
import {phase} from '@desk/room3d/actor/steps.mjs'
export const flinchTime=1.5
export function flinch(a,poke,time) {
  const t=time-poke?.at
  if(!(t>=0&&t<flinchTime))return
  const pulse=(from,to,hold,end)=>phase(t,from,to)*(1-phase(t,hold,end))
  const start=pulse(0,.13,.17,.52),tilt=pulse(.12,.46,.82,flinchTime)
  if(poke.asleep) {
    a.roll+=.10*tilt
    a.pitch+=.05*start
    a.shoulders+=.03*tilt
    a.parted+=.16*tilt
    return
  }
  a.tilt+=.05*start
  a.pitch+=.09*start-.06*tilt
  a.roll+=.15*tilt
  a.shoulders+=.06*tilt
  a.close=Math.max(a.close,.85*pulse(.02,.10,.14,.34))
  a.smile+=.55*tilt
  a.notice+=.5*tilt
  a.twitch+=.09*start
}
