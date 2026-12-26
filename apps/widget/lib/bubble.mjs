/**
 * 她头顶的气泡，挂件和房间共用。平常一句话说几秒就收。
 *
 * 她有事等你时（lib/ask.mjs）下面多一排按钮。等你批准、回答的那句一直挂着，中间插进来的话说完了再换回来；
 * 方案那句醒着时自己说一遍就收，鼠标停在上面先不收。点按钮去办，点字先收起来，点感叹号再说。
 */
const ASK_MS = 12_000
const AGAIN_MS = 60_000 // 你点感叹号要她再说一遍，留久一点，看完再选
const HOW_MS = 30_000 // 点了按钮以后，留着这么久告诉你怎么找
const SETTLE_MS = 500 // 刚换上的话先不认点击：连点两下，第二下会替下一件事作答

/**
 * @param {HTMLElement} el  里面要有 .text 和几个按钮 .go
 * @param {{ answer?: (id: string, button: number) => void, asking?: (on: boolean) => void, place?: (kind: string) => void }} [hooks]
 *   answer 你点了哪件事的第几个按钮；asking 那句话是不是正说着（插进来别的话也算）；place 换了字，位置要重算
 */
export function createBubble(el, { answer, asking, place } = {}) {
  const words = el.querySelector('.text'), buttons = [...el.querySelectorAll('.go')]
  let ask = null, awake = true
  let heard = null // 说完了或你收起来的那件事
  let saying = null // 正在说的：'words' 平常的话，'ask' 她等你的事
  let timer = null, shownAt = 0

  /** 有事等你，还没说完。 */
  const due = () => Boolean(ask && ask.id !== heard && (ask.stay || awake))
  function show(kind, text, { buttons: replies = [], more = text } = {}) {
    clearTimeout(timer)
    saying = kind
    shownAt = performance.now()
    words.textContent = text
    el.title = more
    buttons.forEach((button, i) => {
      button.textContent = replies[i]?.label ?? ''
      button.hidden = !replies[i]
    })
    asking?.(kind === 'ask' || due())
    place?.(kind)
    el.classList.add('show')
  }
  function speak(ms = ASK_MS) {
    show('ask', ask.text, ask)
    if (!ask.stay) timer = setTimeout(leave, ms)
  }
  function leave() {
    if (el.matches(':hover')) timer = setTimeout(leave, 1000)
    else hush()
  }
  function hush() {
    heard = ask?.id
    rest()
  }
  /** 这句说完了。还有事等你就说那件事，没有就收起来。 */
  function rest() {
    if (due()) return speak()
    clearTimeout(timer)
    saying = null
    asking?.(false)
    el.classList.remove('show')
  }
  el.addEventListener('click', event => {
    if (event.timeStamp - shownAt < SETTLE_MS) return
    if (saying !== 'ask') return rest()
    const button = buttons.indexOf(event.target)
    if (ask && button >= 0) answer?.(ask.id, button)
    if (button < 0 || !ask?.how) return hush()
    show('ask', ask.how)
    timer = setTimeout(rest, HOW_MS)
  })

  return {
    say(text, ms = 4000) {
      const str = String(text ?? '').trim()
      if (!str) return
      show('words', str)
      timer = setTimeout(rest, Math.max(800, Number(ms) || 4000))
    },
    rest,
    /** 随状态推来的那件事（没有是 null）和她醒没醒。 */
    wait(next, up) {
      const same = saying === 'ask' && JSON.stringify(next) === JSON.stringify(ask) // 按钮多一个少一个也要换，点的是第几个
      ask = next ?? null
      awake = up
      if (!same && saying !== 'words') rest()
    },
    /** 点了感叹号：再说一遍。没有话要说时返回 false。 */
    repeat() {
      if (!ask) return false
      heard = null
      speak(AGAIN_MS)
      return true
    },
  }
}
