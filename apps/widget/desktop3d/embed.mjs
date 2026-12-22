// 原画是首屏和故障时的后备。首次加载期间可能已经换过几次活动，只画最新一次。
export function embedDesk({ canvas, api, reduced, visible, load = () => import('./stage.mjs') }) {
  let desired, stage, loading = false, failed = false, showing = false, hidden = false
  let releaseTimer
  function display(value) {
    if (showing === value && hidden === !!desired.hidden) return
    showing = value
    hidden = !!desired.hidden
    visible(value, hidden)
  }
  function release() {
    clearTimeout(releaseTimer)
    releaseTimer = null
    stage?.dispose?.()
    stage = null
    // 释放或丢失图形上下文后，下一次要在新画布上加载。
    const replacement = canvas.cloneNode(false)
    canvas.replaceWith(replacement)
    canvas = replacement
  }
  function pause() {
    display(false)
    if (!stage || releaseTimer) return
    stage.change({ paused: true })
    // 短暂藏起或切换形象可立即回来，长时间不用则把模型和图形资源归还系统。
    releaseTimer = setTimeout(release, 30_000)
    releaseTimer.unref?.()
  }
  function fallback(error) {
    failed = true
    release()
    display(false)
    console.warn('[桌边] 三维画面不可用', error?.name || '绘制中断')
    api.deskReady(false)
  }
  const enabled = () => desired.enabled && !desired.hidden && !reduced?.matches
  async function update(message) {
    desired = message
    if (!enabled()) {
      if (!desired.enabled) failed = false
      pause()
      return
    }
    clearTimeout(releaseTimer)
    releaseTimer = null
    if (hidden && !stage) display(false)
    if (loading || failed) return
    try {
      if (showing) {
        stage.change(desired.command)
        return
      }
      if (!stage) {
        loading = true
        const { createStage } = await load()
        if (!enabled()) return
        stage = await createStage(canvas, {
          initial: desired.command?.activity ?? 'idle', packaged: desired.packaged, deferred: true, onFailure: fallback,
        })
        if (!enabled() || failed) { pause(); return }
      }
      stage.reset(desired.command)
      display(true)
      api.deskReady(true)
    } catch (error) {
      fallback(error)
    } finally {
      loading = false
    }
  }
  api.onDesk(update)
  reduced?.addEventListener?.('change', () => { if (desired) update(desired) })
  return {
    get active() { return showing },
    get hidden() { return hidden },
    onHead(y) {
      if (!showing) return false
      const rect = canvas.getBoundingClientRect()
      return y >= rect.top && y < rect.top + rect.height * .56
    },
    touch() { if (showing) stage.change({ look: true }) },
  }
}
