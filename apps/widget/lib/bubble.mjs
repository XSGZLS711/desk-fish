/**
 * 她头顶的气泡，挂件和房间共用。平常一句话说几秒就收。
 *
 * 她有事等你时（lib/ask.mjs）多一个按钮。等你批准、回答的那句一直挂着，中间插进来的话说完了再换回来；
 * 方案那句醒着时自己说一遍就收。点按钮去办，点字是「知道了」，收起来，点感叹号再说。
 */
const ASK_MS = 12_000
const HOW_MS = 30_000 // 点了按钮以后，留着这么久告诉你怎么找

/**
 * @param {HTMLElement} el  里面要有 .text 和按钮 .go
 * @param {{ answer?: (go: boolean) => void, asking?: (on: boolean) => void, place?: () => void }} [hooks]
 *   answer 你点了她等你的那句；asking 那句话是不是正说着（插进来别的话也算）；place 换了字，位置要重算
 */
export function createBubble(el, { answer, asking, place } = {}) {
  const words = el.querySelector('.text'), button = el.querySelector('.go')
  let ask = null, awake = true
  let heard = null // 说完了或你已经知道的那件事
  let saying = null // 正在说的：'words' 平常的话，'ask' 她等你的事
  let timer = null

  /** 有事等你，还没说完。 */
  const due = () => Boolean(ask && ask.id !== heard && (ask.stay || awake))
  function show(kind, text, go = '') {
    clearTimeout(timer)
    saying = kind
    words.textContent = text
    el.title = text
    button.textContent = go
    button.hidden = !go
    asking?.(kind === 'ask' || due())
    place?.()
    el.classList.add('show')
  }
  function speak() {
    show('ask', ask.text, ask.go)
    if (!ask.stay) timer = setTimeout(hush, ASK_MS)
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
    if (saying !== 'ask') return rest()
    const go = event.target === button
    answer?.(go)
    if (!go || !ask?.how) return hush()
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
      const same = saying === 'ask' && next?.id === ask?.id && next?.text === ask?.text
      ask = next ?? null
      awake = up
      if (!same && saying !== 'words') rest()
    },
    /** 点了感叹号：再说一遍。没有话要说时返回 false。 */
    repeat() {
      if (!ask) return false
      heard = null
      speak()
      return true
    },
  }
}
