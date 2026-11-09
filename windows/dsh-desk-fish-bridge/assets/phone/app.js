/**
 * 手机页的脚本（/desk-fish/phone/app.js）。零依赖、不打包、不引外部资源、不用 eval。
 *
 * - key：打开时读 location.hash 的 #k=… → 存 localStorage['desk-fish-key'] → history.replaceState 去掉 hash；
 *        没存过 → 弹小表单贴 key，用 /desk-fish/status 试一次，401 显示「key 不对」。右上角齿轮能换 key。
 * - 轮询：status 每 15 秒，chat 每 30 秒，life / growth 每 60 秒；document.hidden 时停，回来立刻拉一次；
 *        请求失败 → offline 样式（图灰掉、红点、「连不上她的电脑」），不弹窗。
 * - 发话：POST /desk-fish/say；发出后输入框清空、显示「送到了，等她回」，这句先挂在聊天流底下（半透明）；
 *        之后每 5 秒看 status.inbox.pending，回到 0 且 chat 出现新块就刷新，显示「她回了」、她开心一下。
 *        400 / 429 / 500 把服务端的中文原样显示。
 * - 所有 fetch 都带 X-Desk-Fish-Key。图、一句话、作息、养成、聊天流的算法都在 view.js（lib/phone-view.js，有单元测试）。
 */
import { pickPicture, headline, lifeLine, growthLine, formatExchanges, exchangeKey, OFFLINE_TEXT } from './view.js'

const KEY_STORE = 'desk-fish-key'
const BASE = '/desk-fish'
const CHAT_LIMIT = 8
const POLL = { status: 15_000, chat: 30_000, life: 60_000, growth: 60_000 }
const WAIT_POLL_MS = 5_000
const WAIT_MAX_MS = 10 * 60_000
const HAPPY_MS = 8_000
const TIMEOUT_MS = 10_000

const $ = (id) => document.getElementById(id)
const el = {
  pic: $('pic'), headline: $('headline'), life: $('life'),
  growth: $('growth'), lv: $('lv'), title: $('title'), bar: $('bar'), counts: $('counts'),
  chat: $('chat'), form: $('form'), text: $('text'), send: $('send'), hint: $('hint'), gear: $('gear'),
  sheet: $('sheet'), keyInput: $('key-input'), keyErr: $('key-err'), keySave: $('key-save'), keyCancel: $('key-cancel'),
}

const S = {
  key: null,
  status: null, life: null, growth: null, chat: null,
  offline: false,
  waiting: null,     // { since, key }：发出话以后等她回
  echo: null,        // 刚发出去、还没出现在聊天原文里的那句
  happyUntil: 0,
  sending: false,
  timers: {},
  picture: null,
  chatRendered: false,
}

// ───────────────────────── key ─────────────────────────

function loadKey() { try { return localStorage.getItem(KEY_STORE) } catch { return null } }
function saveKey(k) { try { localStorage.setItem(KEY_STORE, k) } catch {} }

/** 链接里的 #k=…：取出来就从地址栏抹掉（别留在历史记录里） */
function keyFromHash() {
  const m = /(?:^#|[#&])k=([^&]*)/.exec(location.hash || '')
  if (!m) return null
  let k = m[1]
  try { k = decodeURIComponent(k) } catch {}
  k = k.trim()
  try { history.replaceState(null, '', location.pathname + location.search) } catch {}
  return k || null
}

function openKeySheet(err = '') {
  el.keyErr.textContent = err
  el.keyInput.value = ''
  el.keyCancel.hidden = !S.key
  el.sheet.hidden = false
  setTimeout(() => el.keyInput.focus(), 50)
}
function closeKeySheet() { el.sheet.hidden = true }

el.gear.addEventListener('click', () => openKeySheet())
el.keyCancel.addEventListener('click', closeKeySheet)
el.keySave.addEventListener('click', async () => {
  const k = el.keyInput.value.trim()
  if (!k) { el.keyErr.textContent = '先把 key 贴上来'; return }
  el.keySave.disabled = true
  el.keyErr.textContent = '试一下…'
  try {
    const r = await api('/status', { key: k })
    if (r.status === 401) { el.keyErr.textContent = 'key 不对'; return }
    S.key = k
    saveKey(k)
    closeKeySheet()
    if (r.status === 200 && r.body?.ok) { S.status = r.body; S.offline = false } else { S.offline = true }
    render()
    start()
  } catch {
    // 连不上：先存下，回头轮询再试
    S.key = k
    saveKey(k)
    closeKeySheet()
    S.offline = true
    render()
    start()
  } finally {
    el.keySave.disabled = false
  }
})

// ───────────────────────── 请求 ─────────────────────────

async function api(path, { method = 'GET', body, key = S.key } = {}) {
  const headers = { 'X-Desk-Fish-Key': key ?? '' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', signal })
  let json = null
  try { json = await res.json() } catch {}
  return { status: res.status, body: json }
}

function schedule(name, ms, fn) {
  clearTimeout(S.timers[name])
  S.timers[name] = setTimeout(fn, ms)
}
function stop() {
  for (const k of Object.keys(S.timers)) clearTimeout(S.timers[k])
  S.timers = {}
}
function start() {
  if (!S.key || document.hidden) return
  stop()
  pullStatus()
  pullChat()
  pullLife()
  pullGrowth()
}

async function pullStatus() {
  try {
    const r = await api('/status')
    if (r.status === 401) {
      S.status = null
      S.offline = false
      openKeySheet('key 不对')
    } else if (r.status === 200 && r.body?.ok) {
      S.status = r.body
      S.offline = false
    } else {
      S.status = null
      S.offline = true
    }
  } catch {
    S.status = null
    S.offline = true
  }
  render()
  if (S.waiting) {
    if (Date.now() - S.waiting.since > WAIT_MAX_MS) { S.waiting = null; S.echo = null; renderChat() }
    else if (S.status?.inbox?.pending === 0) await pullChat()
  }
  schedule('status', S.waiting ? WAIT_POLL_MS : POLL.status, pullStatus)
}

async function pullChat() {
  try {
    const r = await api(`/chat?limit=${CHAT_LIMIT}`)
    if (r.status === 200 && r.body?.ok) {
      S.chat = r.body
      const newest = exchangeKey(S.chat.exchanges?.[0])
      if (S.waiting && newest && newest !== S.waiting.key) {
        S.waiting = null
        S.echo = null
        S.happyUntil = Date.now() + HAPPY_MS
        hint('她回了')
        setTimeout(() => { render(); if (el.hint.textContent === '她回了') hint('') }, HAPPY_MS + 50)
      }
      if (S.echo && (S.chat.exchanges ?? []).some((x) => (x?.owner ?? '').trim() === S.echo.text)) S.echo = null
      renderChat()
      render()
    }
  } catch {}
  schedule('chat', POLL.chat, pullChat)
}

async function pullLife() {
  try {
    const r = await api('/life')
    if (r.status === 200 && r.body?.ok) { S.life = r.body; render() }
  } catch {}
  schedule('life', POLL.life, pullLife)
}

async function pullGrowth() {
  try {
    const r = await api('/growth')
    if (r.status === 200 && r.body?.ok) { S.growth = r.body; render() }
  } catch {}
  schedule('growth', POLL.growth, pullGrowth)
}

document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start() })
window.addEventListener('pageshow', () => { if (!document.hidden) start() })

// ───────────────────────── 渲染 ─────────────────────────

function hint(text, bad = false) {
  el.hint.textContent = text
  el.hint.classList.toggle('bad', bad)
}

function render() {
  const now = Date.now()
  let { picture, offline } = pickPicture({ status: S.status, life: S.life, now })
  if (!offline && now < S.happyUntil) picture = 'happy'
  if (picture !== S.picture) {
    S.picture = picture
    el.pic.src = `${BASE}/phone/img/${picture}.png`
  }
  document.body.classList.toggle('offline', offline)
  el.headline.textContent = S.status === null && !S.key ? '先贴 key' : headline({ status: S.status, life: S.life, now })
  el.life.textContent = lifeLine(S.life)
  const g = growthLine(S.growth)
  if (g) {
    el.growth.hidden = false
    el.lv.textContent = `Lv.${g.level}`
    el.title.textContent = g.title ? ` · ${g.title}` : ''
    el.bar.style.width = `${Math.round(g.progress * 100)}%`
    el.counts.textContent = g.countsText
  } else {
    el.growth.hidden = true
  }
  if (offline && !S.waiting) hint(S.key ? OFFLINE_TEXT : '', !!S.key)
  else if (el.hint.textContent === OFFLINE_TEXT) hint('')
}

function bubble({ who, text, timeText, channel, pending }) {
  const wrap = document.createElement('div')
  wrap.className = `msg ${who}${pending ? ' pending' : ''}`
  const b = document.createElement('div')
  b.className = 'bubble'
  b.textContent = text
  const meta = document.createElement('div')
  meta.className = 'meta'
  meta.textContent = [timeText, channel].filter(Boolean).join(' · ')
  wrap.append(b, meta)
  return wrap
}

function renderChat() {
  const now = Date.now()
  const items = formatExchanges(S.chat, now)
  if (S.echo) items.push({ who: 'owner', text: S.echo.text, timeText: '刚刚', channel: '手机', pending: true })
  // 第一次画出真有内容的聊天流不滚动（先让人看见她）；之后本来就在底部、或刚发了话，才跟着滚到底
  const first = !S.chatRendered
  if (items.length) S.chatRendered = true
  const atBottom = !first && window.innerHeight + window.scrollY >= document.body.scrollHeight - 80
  el.chat.replaceChildren()
  if (!items.length) {
    const e = document.createElement('p')
    e.className = 'empty'
    e.textContent = S.chat ? '还没聊过' : ''
    el.chat.append(e)
    return
  }
  for (const it of items) el.chat.append(bubble(it))
  if (atBottom) requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight }))
}

// ───────────────────────── 发话 ─────────────────────────

el.form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const text = el.text.value.trim()
  if (!text || S.sending) return
  if (!S.key) { openKeySheet(); return }
  S.sending = true
  el.send.disabled = true
  hint('发送中…')
  try {
    const r = await api('/say', { method: 'POST', body: { text } })
    if (r.status === 200 && r.body?.ok) {
      el.text.value = ''
      hint('送到了，等她回')
      S.waiting = { since: Date.now(), key: exchangeKey(S.chat?.exchanges?.[0]) }
      S.echo = { text }
      renderChat()
      window.scrollTo({ top: document.body.scrollHeight })
      schedule('status', WAIT_POLL_MS, pullStatus)
    } else if (r.status === 401) {
      openKeySheet('key 不对')
      hint('')
    } else {
      hint(r.body?.error ? String(r.body.error) : `发不出去（HTTP ${r.status}）`, true)
    }
  } catch {
    S.offline = true
    render()
    hint(OFFLINE_TEXT, true)
  } finally {
    S.sending = false
    el.send.disabled = false
  }
})

// ───────────────────────── 启动 ─────────────────────────

const fromHash = keyFromHash()
if (fromHash) saveKey(fromHash)
S.key = fromHash ?? loadKey()
renderChat()
render()
if (S.key) start()
else openKeySheet()
