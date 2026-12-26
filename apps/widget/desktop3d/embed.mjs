// 桌面上只有三维这一种画面。载入和出错重来的空当里留着她上一帧，头一次载入还没有上一帧，就先空着。
const RETRY = [1000, 5000, 15_000, 60_000]
const KEEP_EVERY = 10_000
// 她有多大只看画布多宽，脚总是踩着画布底边。画布 250 宽时，两眼正中离左边、离底边各多少像素。
const WIDTH = 250, EYES = { x: 107, y: 165 }
/** 页面上的一点在两眼正中的右边、下边多远，都折算成画布 250 宽时的像素。rect 是画布此刻在页面上的位置。 */
export function fromEyes({ left, top, width, height }, { x, y }) {
  const scale = width / WIDTH
  return { x: (x - left) / scale - EYES.x, y: (y - top - height) / scale + EYES.y }
}

export function embedDesk({ canvas, still, api, reduced, visible, load = () => import('./stage.mjs') }) {
  let desired, stage, loading = false, showing = false, hidden = false
  let drawn = false, kept = 0, misses = 0
  let releaseTimer, retryTimer, steadyTimer, held = false
  // stuck：打不开，手上又没有上一帧可留，桌上是空的，得用文字说一声。
  function display(value, stuck = false) {
    showing = value
    hidden = !!desired.hidden
    visible({ showing, hidden, stuck })
  }
  // 绘图缓冲在这一次任务结束后就清空，所以只能在刚画完时抄下来。
  function keep() {
    const now = Date.now()
    if (drawn && now - kept < KEEP_EVERY) return
    still.width = canvas.width
    still.height = canvas.height
    still.getContext('2d').drawImage(canvas, 0, 0)
    drawn = true
    kept = now
  }
  function release() {
    clearTimeout(releaseTimer)
    clearTimeout(steadyTimer)
    releaseTimer = null
    stage?.dispose?.()
    stage = null
    // 释放或丢失图形上下文后，下一次要在新画布上加载。
    const replacement = canvas.cloneNode(false)
    canvas.replaceWith(replacement)
    canvas = replacement
  }
  function pause() {
    clearTimeout(retryTimer)
    retryTimer = null
    display(false)
    if (!stage || releaseTimer) return
    stage.change({ paused: true })
    // 短暂藏起可立即回来，长时间不用则把模型和图形资源归还系统。
    releaseTimer = setTimeout(release, 30_000)
    releaseTimer.unref?.()
  }
  // 显卡重置、开盖唤醒都可能让画面中断一次，隔一会儿自己重来。接连失败就越等越久，不空耗电。
  function broken(error) {
    release()
    display(false, !drawn)
    const wait = RETRY[Math.min(misses++, RETRY.length - 1)]
    console.warn('[桌边] 三维画面中断', error?.name || '绘制中断', `${wait / 1000} 秒后重试`)
    api.deskReady(false)
    if (hidden) return
    retryTimer = setTimeout(() => { retryTimer = null; show() }, wait)
  }
  async function show() {
    if (loading || retryTimer) return
    try {
      if (showing) {
        stage.change(desired.command)
        return
      }
      if (!stage) {
        loading = true
        const { createStage } = await load()
        if (desired.hidden) return
        stage = await createStage(canvas, {
          initial: desired.command?.activity ?? 'idle', packaged: desired.packaged, deferred: true, calm: reduced,
          onPaint: keep, onFailure: broken,
        })
        if (desired.hidden) { pause(); return }
      }
      stage.reset(desired.command)
      display(true)
      // 撑过一分钟才算稳住。刚画出来又断的，下次仍然多等一会儿。
      clearTimeout(steadyTimer)
      steadyTimer = setTimeout(() => { misses = 0 }, 60_000)
      steadyTimer.unref?.()
      api.deskReady(true)
    } catch (error) {
      broken(error)
    } finally {
      loading = false
    }
  }
  function update(message) {
    desired = message
    if (desired.hidden) { pause(); return }
    clearTimeout(releaseTimer)
    releaseTimer = null
    if (hidden) display(false)
    return show()
  }
  api.onDesk(update)
  return {
    get hidden() { return hidden },
    onHead(y) {
      if (!showing) return false
      const rect = canvas.getBoundingClientRect()
      return y >= rect.top && y < rect.top + rect.height * .605
    },
    touch() { if (showing) stage.change({ look: true }) },
    // 鼠标在页面上的位置，在窗口外面也算。看不到鼠标时不给。
    point(at) {
      if (!showing) return
      const rect = canvas.getBoundingClientRect()
      stage.point(at && rect.width ? fromEyes(rect, at) : null)
    },
    // 拖起来、正以每秒多少像素移动、放下。
    grab() { if (showing) { held = true; stage.change({ grab: true }) } },
    carry(x, y) { if (showing) stage.carry(x, y) },
    drop() { if (held && showing) stage.change({ drop: true }); held = false },
  }
}
