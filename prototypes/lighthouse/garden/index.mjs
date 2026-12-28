// 房间只接收快照、请求单个动作。单页用同一套规则，状态只在这次打开期间保留。
import { bedInfo, CROPS, gardenAction, HOUR, normalizeGarden, settle, WATER_MS } from '@desk/lib/garden.mjs'
import { loadGarden } from './scene.mjs'
import { gardenPanel } from './panel.mjs'

export function createGarden({ scene, hud, host, signal, assets, loader, island, now = Date.now, steady = () => performance.now() }) {
  const panel = gardenPanel(hud, { select, act, retry: load })
  const remote = host.gardenAction
  let state = remote ? null : normalizeGarden(host.keep?.garden, now())
  let view, loading, status = 'idle', inGarden = false, pending = false
  let nextUpdate = 0, noticeTime = 0, lastTick
  const refresh = () => panel.update(state, status, pending)
  function tell(text) {
    noticeTime = 3.5
    panel.tell(text)
  }
  function sync(value) {
    if (signal.aborted) return
    const stamp = now(), tick = steady()
    state = settle(value, stamp, value === state ? tick - lastTick : undefined)
    lastTick = tick
    nextUpdate = stamp + 1000
    if (!remote && host.keep) host.keep.garden = state
    if (view?.group.visible) view.show(state)
    refresh()
  }
  async function load() {
    if (view || signal.aborted) return
    if (loading) return loading
    status = 'loading'
    refresh()
    loading = loadGarden({ assets, loader, island, signal }).then(result => {
      if (signal.aborted) { result?.dispose(); return }
      view = result
      status = 'ready'
    }).catch(error => {
      status = 'failed'
      if (!signal.aborted) console.warn('[菜地]', error.message)
    }).finally(() => {
      loading = null
      if (!signal.aborted) refresh()
    })
    return loading
  }
  function open(on, keyboard) {
    if (on === inGarden) return loading
    inGarden = on
    if (on) {
      if (state) sync(state)
      if (status === 'idle') load()
    }
    panel.open(on, keyboard)
    return loading
  }
  async function act(action) {
    if (pending || !inGarden || !view || !state) return
    const bed = state.beds[action.index]
    const watering = action.type === 'water' && view.plots[action.index]
    let poured = false
    pending = true
    refresh()
    if (watering) watering.expect()
    try {
      if (remote) {
        const result = await remote(action)
        if (signal.aborted) return
        if (!result?.ok) return tell(result?.error || '操作没有保存，请再试一次。')
      } else {
        const next = gardenAction(state, action, now())
        if (!next) return tell('菜箱已变化，请再点一次。')
        sync(next)
      }
      if (watering) {
        view.pour.lift(action.index)
        poured = true
      }
      if (action.type === 'clear' || action.type === 'harvest') {
        panel.choose(-1)
        if (action.type === 'harvest') {
          const c = CROPS[bed.crop]
          tell('收到了' + c.name + (c.again ? '，再长 ' + c.again + ' 小时就能再摘。' : '。'))
        }
      }
    } catch {
      tell('菜地暂时没接上，请再试一次。')
    } finally {
      pending = false
      if (watering && !poured) watering.forget()
      if (!signal.aborted) refresh()
    }
  }
  function select(index) {
    if (pending || !state || !view || !inGarden || !state.beds[index]) return
    sync(state)
    panel.choose(index)
    const info = bedInfo(state.beds[index], state.at)
    if (info.stage === 'ripe') return act({ type: 'harvest', index })
    if (info.stage !== 'empty' && !info.wet) return act({ type: 'water', index })
  }
  function frame(dt, photo, weather) {
    open(photo.mode === 'garden')
    if (!view) return
    if (!photo.shell) {
      // 屋里连场景树遍历也不做。回来时从墙上时间结算，没看完的提壶动作接着走。
      if (view.group.visible) {
        view.group.visible = false
        view.group.removeFromParent()
      }
      return
    }
    if (!view.group.visible) {
      scene.add(view.group)
      view.group.visible = true
      if (state) sync(state)
    } else if (state) {
      const stamp = now()
      if (stamp >= nextUpdate || stamp < nextUpdate - 1000) sync(state)
    }
    if (noticeTime > 0 && (noticeTime -= dt) <= 0) panel.tell('')
    view.frame(dt, weather)
  }
  const api = {
    open, frame, select, sync, dismiss: panel.dismiss,
    pick: ray => inGarden && view?.group.visible ? view.pick(ray) : null,
    get moving() { return inGarden && !!view?.busy },
    dispose() { view?.dispose(); view = null },
  }
  // 测量区开始
  if (globalThis.__trial) {
    function setBed(index, crop, progress = 0, wet = false) {
      if (crop && typeof crop === 'object') ({ crop, progress = 0, wet = false } = crop)
      const next = settle(state, now())
      if (!Number.isInteger(index) || !next.beds[index] || (crop !== null && !Object.hasOwn(CROPS, crop))) throw Error('菜箱或品种不对')
      next.beds[index] = { crop, grown: crop ? Math.round(progress * CROPS[crop].hours * HOUR) : 0,
        wetUntil: wet ? next.at + WATER_MS : 0, announced: false }
      sync(next)
    }
    api.trial = {
      set: setBed, setBed,
      async ready() { await load(); return !!view },
      water(index) {
        if (!view?.plots[index]) throw Error('请先等菜地载入')
        view.plots[index].expect()
        sync(gardenAction(state, { type: 'water', index }, now()) ?? state)
        view.pour.lift(index)
      },
      state: () => structuredClone(state),
      positions: () => view?.plots.map(p => p.center.toArray()) ?? [],
    }
  }
  // 测量区结束
  return api
}
