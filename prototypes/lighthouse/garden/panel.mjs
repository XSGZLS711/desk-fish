// 菜箱有三维和键盘两个入口，按的是同一套动作。面板只显示主进程已经确认的收成。
import { CROPS, bedInfo } from '@desk/lib/garden.mjs'

const stageText = { seed: '刚播种', seedling: '菜苗', growing: '半大', ripe: '已成熟' }
function left(ms) {
  const total = Math.ceil(ms / 60000)
  const hours = Math.floor(total / 60), minutes = total % 60
  return [hours && hours + ' 小时', minutes && minutes + ' 分钟'].filter(Boolean).join(' ')
}
function button(cmd, label, text, active = false) {
  return `<button type="button" data-cmd="${cmd}" aria-label="${label}"${active ? ' aria-pressed="true"' : ''}>${text}</button>`
}
const choice = Object.entries(CROPS).map(([id, { name, hours }]) =>
  button('plant-' + id, '播种' + name + '，湿土 ' + hours + ' 小时成熟', name + '<small>' + hours + ' 小时</small>')).join('')

export function gardenPanel(hud, { select, act, retry }) {
  const root = document.createElement('section')
  root.id = 'garden'
  root.hidden = true
  root.className = 'glass'
  root.setAttribute('aria-label', '灯塔菜地')
  hud.appendChild(root)
  const entry = hud.querySelector('button[data-key="garden"]')
  let index = -1, confirm = null, ledger = false, note = '', html = '', active = false
  let state, status, pending, focusFirst = false

  function buttons() {
    return state.beds.map((bed, i) => {
      const info = bedInfo(bed, state.at)
      const action = !bed.crop ? '选种' : info.stage === 'ripe' ? '采收' : info.wet ? '查看' : '浇水'
      const name = info.name ?? '空箱'
      return button('bed-' + i, `第${i + 1}箱，${name}，${action}`,
        `<i>${i + 1}</i>${name}<span>${action}</span>`, i === index && !ledger)
    }).join('') + button('ledger', '查看收成总账', '收成', ledger)
  }
  function content() {
    if (ledger) return '<div class="harvest">' + Object.entries(state.harvest).map(([id, entry]) =>
      `<span>${CROPS[id].name} × ${entry.count}<small>${entry.firstDay ? '初收 ' + entry.firstDay : '尚未收过'}</small></span>`).join('') + '</div>'
    if (index < 0) return '<p>点空箱选种，土干了点一下浇水，熟了点一下就能收。</p>'
    const bed = state.beds[index]
    const info = bedInfo(bed, state.at)
    if (!bed.crop) return '<div class="seeds">' + choice + '</div>'
    // 保留放在原来的「铲掉」位置，连点两下不会误清整箱。
    if (confirm === bed.crop) return '<p>铲掉' + info.name + '？这次生长进度会清空。</p>' +
      button('confirm', '确认铲掉' + info.name, '确认铲掉') + button('cancel', '保留' + info.name, '保留')
    const ripe = info.stage === 'ripe'
    const detail = stageText[info.stage] + ' · ' + (info.wet ? '土湿润' : '土干了') +
      (ripe ? '' : ' · 湿土还需 ' + left(info.remaining))
    const primary = ripe ? '采收' : !info.wet ? '浇水' : ''
    const progress = Math.floor(info.progress * 100)
    return `<div class="growing"><p>${info.name} · ${detail}</p><progress aria-label="${info.name}生长进度" value="${progress}" max="100"></progress></div>` +
      (primary ? button('primary', primary + '，' + info.name, primary, true) : '') + button('clear', '铲掉' + info.name, '铲掉')
  }
  function paint() {
    if (!active) return
    const ready = status === 'ready' && state
    const body = ready ? `<nav aria-label="选择菜箱">${buttons()}</nav><div class="garden-detail">${content()}</div>` :
      status === 'failed' ? '<p>菜地模型没载入。</p>' + button('retry', '重新载入菜地模型', '重试') :
      `<p>${status === 'ready' ? '菜地存档暂时不可用，稍后会再试。' : '正在布置菜地…'}</p>`
    const changed = html !== body
    const focused = changed && root.contains(document.activeElement) && document.activeElement.dataset.cmd
    if (changed) root.innerHTML = html = body
    if (focused || focusFirst) {
      const fallback = confirm ? 'cancel' : 'bed-' + Math.max(index, 0)
      const target = root.querySelector('[data-cmd="' + (focused || fallback) + '"]') ??
        root.querySelector('[data-cmd="' + fallback + '"]') ?? root.querySelector('button')
      target?.focus({ preventScroll: true })
      focusFirst = !target
    }
    root.setAttribute('aria-busy', String(!!pending || status === 'loading'))
    notice.textContent = note
    notice.hidden = !note
  }
  const notice = document.createElement('aside')
  notice.id = 'garden-note'
  notice.className = 'glass'
  notice.setAttribute('role', 'status')
  notice.hidden = true
  hud.appendChild(notice)

  function choose(i) {
    index = i
    ledger = false
    confirm = null
    note = ''
    paint()
  }
  function dismiss() {
    if (confirm) { confirm = null; paint() }
    else choose(-1)
  }
  root.addEventListener('click', e => {
    const cmd = e.target.closest('button')?.dataset.cmd
    if (!active || !cmd || pending) return
    if (cmd === 'retry') return retry()
    if (cmd.startsWith('bed-')) return select(Number(cmd.slice(4)))
    if (cmd.startsWith('plant-')) return act({ type: 'plant', index, crop: cmd.slice(6) })
    if (cmd === 'primary') return select(index)
    if (cmd === 'confirm') return act({ type: 'clear', index, confirm })
    note = ''
    confirm = cmd === 'clear' ? state.beds[index].crop : null
    if (cmd === 'ledger') ledger = !ledger
    paint()
  })
  return {
    choose, dismiss,
    update(next, phase, waiting) {
      state = next
      status = phase
      pending = waiting
      if (confirm && state?.beds[index]?.crop !== confirm) confirm = null
      paint()
    },
    tell(message) { note = message; paint() },
    open(on, keyboard = false) {
      active = on
      focusFirst = keyboard
      if (!on && root.contains(document.activeElement)) entry.focus({ preventScroll: true })
      root.hidden = !on
      hud.classList.toggle('at-garden', on)
      entry.setAttribute('aria-pressed', String(on))
      if (on) paint()
      else { choose(-1); notice.hidden = true }
    },
  }
}
