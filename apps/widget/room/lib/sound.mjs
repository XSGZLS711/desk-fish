/**
 * 房间音效（2026-11-09）：Web Audio 现场合成，零素材文件。
 *   poke  戳她：一声小「啾」（正弦上滑 + 快速衰减）
 *   click 台灯：「咔哒」（一下短噪声 + 低频咚）
 *   ding  手机亮屏：轻「叮」（高音正弦 + 泛音，慢衰减）
 *   rain  窗户：循环的滤波白噪声当雨声，开 / 关有渐变
 * 托盘「房间音效」开关记在 ~/.desk-fish/widget.json，默认开、音量约 0.3；她睡着的作息时段减半；房间窗口不在前台时不出声。
 * soundGain / toneSpec 是纯函数（test/interact.test.mjs 测），createSoundPlayer 要 AudioContext（浏览器 / Electron 里才有）。
 */
export const SOUND_VOLUME = 0.3
export const SOUND_NAMES = Object.freeze(['poke', 'click', 'ding'])
/** 雨声的滤波和响度（相对总音量）。 */
export const RAIN_LOWPASS_HZ = 900
export const RAIN_LEVEL = 0.6
export const RAIN_FADE_S = 0.8

/** 这一刻该多响：关了 / 不在前台 → 0；睡着的时段减半。 */
export function soundGain({ enabled = true, asleep = false, focused = true, volume = SOUND_VOLUME } = {}) {
  if (!enabled || !focused) return 0
  const v = Math.max(0, Math.min(1, Number(volume) || 0))
  return asleep ? v / 2 : v
}

/**
 * 每个音效的配方（纯数据，播放器照着搭节点）：
 * tones：[{ type, from, to, ms, gain, delayMs? }]（振荡器，from → to 赫兹滑音）；noise：{ ms, gain, bandpassHz? }（一下噪声）。
 */
export function toneSpec(name) {
  switch (name) {
    case 'poke': return { tones: [{ type: 'sine', from: 880, to: 1480, ms: 140, gain: 1 }, { type: 'triangle', from: 1760, to: 2200, ms: 90, gain: 0.25, delayMs: 20 }], noise: null }
    case 'click': return { tones: [{ type: 'square', from: 180, to: 120, ms: 45, gain: 0.5 }], noise: { ms: 25, gain: 0.9, bandpassHz: 2600 } }
    case 'ding': return { tones: [{ type: 'sine', from: 1568, to: 1568, ms: 520, gain: 0.8 }, { type: 'sine', from: 3136, to: 3136, ms: 320, gain: 0.25 }], noise: null }
    default: return null
  }
}

/**
 * 播放器：play(name) 合成一声；rain(on) 开 / 关雨声；setGain(g) 改总音量（0 = 静音，雨声也停）。
 * AudioContext 第一次要在用户手势里建（autoplay 策略），所以 ctx 是懒建的；建不了（没有 AudioContext、被拒）就什么都不做。
 */
export function createSoundPlayer({ AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null, gain = SOUND_VOLUME } = {}) {
  let ctx = null
  let master = null
  let level = gain
  let rain = null // { source, gain }
  let noiseBuffer = null

  function context() {
    if (ctx) return ctx
    if (typeof AudioContextClass !== 'function') return null
    try {
      ctx = new AudioContextClass()
      master = ctx.createGain()
      master.gain.value = level
      master.connect(ctx.destination)
    } catch { ctx = null }
    return ctx
  }
  function resume() {
    const c = context()
    if (c?.state === 'suspended' && typeof c.resume === 'function') { try { c.resume().catch?.(() => {}) } catch { /* 无所谓 */ } }
    return c
  }
  function noise(c, seconds) {
    if (noiseBuffer && noiseBuffer.duration >= seconds) return noiseBuffer
    const frames = Math.ceil(c.sampleRate * seconds)
    const buffer = c.createBuffer(1, frames, c.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1
    noiseBuffer = buffer
    return buffer
  }

  return {
    /** 一声音效；关着（gain 0）或建不了 AudioContext 时什么都不做。返回有没有发出来。 */
    play(name) {
      const spec = toneSpec(name)
      if (!spec || level <= 0) return false
      const c = resume()
      if (!c) return false
      const t0 = c.currentTime
      for (const tone of spec.tones) {
        const osc = c.createOscillator()
        const env = c.createGain()
        const start = t0 + (tone.delayMs ?? 0) / 1000
        const end = start + tone.ms / 1000
        osc.type = tone.type
        osc.frequency.setValueAtTime(tone.from, start)
        if (tone.to !== tone.from) osc.frequency.exponentialRampToValueAtTime(tone.to, end)
        env.gain.setValueAtTime(0.0001, start)
        env.gain.exponentialRampToValueAtTime(tone.gain, start + 0.008)
        env.gain.exponentialRampToValueAtTime(0.0001, end)
        osc.connect(env)
        env.connect(master)
        osc.start(start)
        osc.stop(end + 0.02)
      }
      if (spec.noise) {
        const source = c.createBufferSource()
        source.buffer = noise(c, 0.5)
        const env = c.createGain()
        env.gain.setValueAtTime(spec.noise.gain, t0)
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + spec.noise.ms / 1000)
        let node = source
        if (spec.noise.bandpassHz) {
          const bp = c.createBiquadFilter()
          bp.type = 'bandpass'
          bp.frequency.value = spec.noise.bandpassHz
          bp.Q.value = 1.2
          source.connect(bp)
          node = bp
        }
        node.connect(env)
        env.connect(master)
        source.start(t0)
        source.stop(t0 + spec.noise.ms / 1000 + 0.02)
      }
      return true
    },
    /** 雨声开 / 关（循环的低通白噪声，0.8 秒渐变）。返回现在开着没有。 */
    rain(on) {
      if (on && level <= 0) return false
      const c = on ? resume() : ctx
      if (!c) return false
      if (on && !rain) {
        const source = c.createBufferSource()
        source.buffer = noise(c, 2)
        source.loop = true
        const lp = c.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = RAIN_LOWPASS_HZ
        const g = c.createGain()
        g.gain.setValueAtTime(0.0001, c.currentTime)
        g.gain.exponentialRampToValueAtTime(RAIN_LEVEL, c.currentTime + RAIN_FADE_S)
        source.connect(lp)
        lp.connect(g)
        g.connect(master)
        source.start()
        rain = { source, gain: g }
      } else if (!on && rain) {
        const { source, gain: g } = rain
        rain = null
        try {
          g.gain.cancelScheduledValues(c.currentTime)
          g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), c.currentTime)
          g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + RAIN_FADE_S)
          source.stop(c.currentTime + RAIN_FADE_S + 0.05)
        } catch { try { source.stop() } catch { /* 无所谓 */ } }
      }
      return Boolean(rain)
    },
    raining() { return Boolean(rain) },
    /** 总音量（0 = 静音：正在下的雨声也停）。 */
    setGain(g) {
      level = Math.max(0, Math.min(1, Number(g) || 0))
      if (master && ctx) { try { master.gain.setTargetAtTime(level, ctx.currentTime, 0.05) } catch { master.gain.value = level } }
      if (level <= 0 && rain) this.rain(false)
    },
    gain() { return level },
    hasContext() { return Boolean(ctx) },
  }
}
