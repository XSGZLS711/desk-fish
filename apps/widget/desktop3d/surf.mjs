// 两件道具交接时刻为零。前后半段共享同一次视线移动和收脚动作。
import { smooth } from './motion.mjs'

const ramp = (a, b, t) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(a, b, t) * (1 - ramp(c, d, t))

export function crossing(from, to) {
  if (from === 'sleep') return 'dive'
  if (to === 'sleep') return 'nest'
  if (from === 'translate' && to === 'tablet') return 'boat'
  if (to === 'phone') return from === 'tablet' ? 'chime' : 'ring'
  if (to === 'laptop') return 'unfold'
  if (to === 'quiet') return 'rest'
  if (from === 'phone') return 'post'
  return 'study'
}

export function surf(t, beat = 'dive') {
  if (beat === 'boat') return sail(t)
  if (beat === 'ring' || beat === 'chime' || beat === 'post') return messageWave(t, beat)
  if (beat === 'unfold' || beat === 'rest') return settle(t, beat === 'unfold')
  // 鲸鱼先从左边扎进水里，一股浪从左脚边掠过。右脚先躲，随后才听见水花似的眨一下眼。
  if (beat === 'dive') {
    const sweep = ramp(-1.03, .54, t)
    const high = .68 * pulse(t, -1.06, -.67, -.48, .53)
    const liftR = pulse(t, -.89, -.49, -.37, .28)
    const liftL = .8 * pulse(t, -.64, -.24, -.1, .52)
    const tuck = (liftR + liftL) / 2
    const follow = pulse(t, -.59, -.26, -.17, .31) - .3 * pulse(t, .1, .38, .43, .74)
    const peer = pulse(t, -.82, -.41, .18, .75)
    return { sweep, high, liftL, liftR, tuck, follow, peer,
      spring: .16 * tuck - .064 * pulse(t, .04, .28, .31, .61),
      tilt: -.094 * liftR + .065 * pulse(t, -.27, .12, .26, .71),
      glance: peer * (1.17 * ramp(-.52, .18, t) - .78),
      surprise: pulse(t, -1.01, -.79, -.69, -.48),
      splash: .94 * pulse(t, -.77, -.43, -.31, .21),
      close: pulse(t, -.56, -.42, -.3, -.095),
      laugh: .86 * pulse(t, -.77, -.38, -.03, .67) }
  }
  // 回软垫时侧身望向来接她的鲸鱼。去书桌则先探身，腾出膝前的位置。
  const rest = beat === 'nest'
  const sweep = 1 - ramp(-.81, .84, t)
  const high = (rest ? .34 : .46) * pulse(t, -.81, -.29, .08, .85)
  const peer = pulse(t, -.93, -.41, .38, .99)
  const lean = pulse(t, -.65, .015, .15, .89)
  const liftL = (rest ? .69 : .38) * pulse(t, -.71, -.1, .22, .93)
  const liftR = .36 * pulse(t, -.44, .09, .29, .78)
  const follow = pulse(t, -.36, .14, .28, .96)
  return { sweep, high, liftL, liftR, peer, follow, tuck: 0,
    tilt: (rest ? -.133 : .067) * lean, spring: .075 * lean - .054 * follow,
    glance: peer * (rest ? .96 : -.53),
    surprise: rest ? 0 : .54 * pulse(t, -.41, -.09, .1, .57),
    splash: .38 * pulse(t, -.34, -.12, .13, .57),
    close: rest ? .86 * pulse(t, -.57, -.24, -.12, .28) : pulse(t, -.38, -.29, -.25, -.12),
    laugh: rest ? .24 * follow : .07 * lean }
}

// 提示只响一次。眼睛先去找声音，肩和头稍晚跟上，看到手机后才舒眉。
function messageWave(t, beat) {
  if (beat !== 'post') {
    const early = beat === 'chime' ? .33 : 0
    const peer = pulse(t, -1.04 - early, -.75 - early, .56, 1.04)
    const listen = pulse(t, -.88 - early, -.32 - early, .18, 1.03)
    const lift = pulse(t, -.78, -.4, -.13, .65)
    return {
      perch: beat === 'chime' ? 1 : 0, listen, peer, glance: .76 * listen,
      sweep: 1 - ramp(-.86, .77, t), high: .3 * lift,
      liftL: .12 * lift, liftR: .06 * lift, tuck: 0,
      spring: .034 * lift, tilt: -.081 * listen, follow: pulse(t, -.49, -.09, .24, .99),
      surprise: pulse(t, -.95 - early, -.62 - early, -.47, .28),
      question: pulse(t, -.78 - early, -.51 - early, -.51, .19),
      splash: .76 * pulse(t, -1 - early, -.81 - early, -.7 - early, -.31 - early),
      close: pulse(t, .19, .3, .34, .55), laugh: .29 * pulse(t, .23, .65, .73, 1.07),
    }
  }
  const tick = pulse(t, -.48, -.25, -.14, .26)
  const peer = pulse(t, -.92, -.51, .18, .83)
  const lean = pulse(t, -.47, .035, .12, .75)
  return {
    sweep: ramp(-.79, .79, t), high: .43 * tick,
    liftL: .57 * lean, liftR: .25 * tick, tuck: 0, spring: .057 * tick, tilt: -.107 * lean,
    glance: peer * (.83 - 1.43 * ramp(-.44, .27, t)), peer, follow: pulse(t, -.27, .12, .23, .81), surprise: 0,
    splash: tick, close: pulse(t, -.34, -.26, -.23, -.1), laugh: .41 * lean,
  }
}

// 小电脑要给键盘腾出两膝。空手坐回桌沿时则轻晃鞋尖，把最后一点水花甩掉。
function settle(t, reading) {
  const peer = pulse(t, -.95, -.43, .12, .89)
  const brace = pulse(t, -.74, -.21, .07, .83)
  const shake = pulse(t, -.57, -.34, -.24, .08) + .65 * pulse(t, .03, .23, .27, .59)
  const release = pulse(t, -.23, .13, .26, .76)
  return {
    sweep: ramp(-.81, .78, t), high: reading ? .32 * brace : .34 * shake,
    liftR: reading ? .46 * brace : .67 * shake, liftL: reading ? .47 * brace : .31 * release,
    tuck: 0, spring: .065 * brace - .08 * release, tilt: reading ? .066 * brace : -.073 * shake,
    glance: peer * (reading ? .27 : -.81), peer, follow: release, surprise: .3 * brace,
    splash: reading ? .38 * brace : .68 * shake,
    close: pulse(t, -.28, -.18, -.12, .13), laugh: reading ? .05 * release : .56 * brace,
  }
}

function sail(t) {
  const sweep = ramp(-.83, .82, t)
  const high = pulse(t, -.71, -.25, .18, .8)
  const tuck = pulse(t, -.52, -.085, .045, .48)
  const splash = pulse(t, -.28, -.02, .13, .54)
  const peer = pulse(t, -.84, -.48, .37, .82)
  // 先蹬一下脚再让浪托起来，落回去时轻轻弹两下。发尾比肩慢半拍。
  const spring = -.12 * pulse(t, -.71, -.56, -.50, -.34)
    + .285 * tuck - .084 * pulse(t, .20, .39, .44, .64) + .025 * pulse(t, .48, .62, .64, .78)
  const tilt = .105 * pulse(t, -.73, -.46, -.33, -.03)
    - .134 * pulse(t, -.15, .18, .31, .66)
  const follow = pulse(t, -.4, -.04, .13, .55) - .47 * pulse(t, .19, .44, .53, .76)
  return {
    boat: true, sweep, high: .82 * high, tuck, spring: spring * .8, tilt, splash, peer, follow,
    glance: peer * (2 * ramp(-.68, .36, t) - 1),
    close: pulse(t, -.22, -.066, .081, .245),
    liftL: pulse(t, -.53, -.1, .015, .38),
    liftR: pulse(t, -.39, .016, .105, .53),
    surprise: pulse(t, -.78, -.57, -.46, -.23),
    laugh: pulse(t, -.43, -.032, .14, .66),
  }
}
