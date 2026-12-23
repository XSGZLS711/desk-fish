// 拿起、放下、从小兜里掏出来、揣回去，各一段固定的时间表。这里只有先后快慢，姿势在 device.mjs 里合成。
// bow 弯腰，reach 手离开身侧去够，grip 手指合拢，there 东西还在原处的程度，look 低头看着它。
// 掏和揣就地站着做：dip 是手指伸进兜里，open 是兜口撑开，deep 是手机沉在兜里的程度，mouth 是手机到了兜口，turn 是手机在指间横过来。
import {phase} from '@desk/room3d/actor/steps.mjs'
const beats={
  take:[1.94,t=>({bow:phase(t,.08,.80)*(1-phase(t,1.06,1.90)),reach:phase(t,.18,.86),grip:phase(t,.78,.98),
    there:1-phase(t,1.00,1.72),look:phase(t,0,.38)*(1-phase(t,1.26,1.82))})],
  put:[2.12,t=>({bow:phase(t,.20,.96)*(1-phase(t,1.36,2.10)),reach:1-phase(t,1.26,1.92),grip:1-phase(t,1.12,1.32),
    there:phase(t,.30,1.10),look:phase(t,0,.40)*(1-phase(t,1.52,2.02))})],
  draw:[1.70,t=>({bow:0,reach:phase(t,0,.46),dip:phase(t,.34,.66),grip:phase(t,.60,.74),deep:1-phase(t,.72,1.18),
    mouth:1-phase(t,1.04,1.66),turn:1-phase(t,1.06,1.60),open:phase(t,.26,.52)*(1-phase(t,1.06,1.42)),
    look:phase(t,.04,.36)*(1-phase(t,1.10,1.50))})],
  stow:[1.72,t=>({bow:0,reach:1-phase(t,1.24,1.70),dip:1-phase(t,1.06,1.34),grip:1-phase(t,.98,1.10),deep:phase(t,.54,1.00),
    mouth:phase(t,0,.64),turn:phase(t,.04,.58),open:phase(t,.30,.56)*(1-phase(t,1.18,1.50)),
    look:phase(t,.02,.34)*(1-phase(t,1.0,1.4))})],
}
export const lasts=kind=>beats[kind][0]
export const beatAt=(kind,t)=>beats[kind][1](Math.max(0,t))
