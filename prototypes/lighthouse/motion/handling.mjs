// 拿起、放下、掏口袋、揣回去，各一段固定的时间表。这里只有先后快慢，姿势在 device.mjs 里合成。
// bow 弯腰，reach 手离开身侧去够，grip 手指合拢，there 东西还在原处的程度，look 低头看着它。
// 掏和揣不用停步：mouth 是手到了口袋口，deep 是手机沉进口袋，turn 是手机在指间转过来、手指贴平机背。
import {phase} from '@desk/room3d/actor/steps.mjs'
const beats={
  take:[1.94,t=>({bow:phase(t,.08,.80)*(1-phase(t,1.06,1.90)),reach:phase(t,.18,.86),grip:phase(t,.78,.98),
    there:1-phase(t,1.00,1.72),look:phase(t,0,.38)*(1-phase(t,1.26,1.82))})],
  put:[2.12,t=>({bow:phase(t,.20,.96)*(1-phase(t,1.36,2.10)),reach:1-phase(t,1.26,1.92),grip:1-phase(t,1.12,1.32),
    there:phase(t,.30,1.10),look:phase(t,0,.40)*(1-phase(t,1.52,2.02))})],
  draw:[1.42,t=>({bow:0,reach:phase(t,0,.44),grip:phase(t,.40,.54),deep:1-phase(t,.52,.92),mouth:1-phase(t,.78,1.38),
    turn:1-phase(t,.86,1.36),look:.55*phase(t,.04,.34)*(1-phase(t,.9,1.3))})],
  stow:[1.36,t=>({bow:0,reach:1-phase(t,.96,1.34),grip:1-phase(t,.86,.98),deep:phase(t,.46,.88),mouth:phase(t,0,.60),
    turn:phase(t,.04,.52),look:.55*phase(t,0,.3)*(1-phase(t,.72,1.1))})],
}
export const lasts=kind=>beats[kind][0]
export const beatAt=(kind,t)=>beats[kind][1](Math.max(0,t))
