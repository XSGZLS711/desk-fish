/**
 * dsh-desk-fish-bridge 的「把话送到她那里」：挂件来信和 claude-task 通知怎么投进鱼的会话。
 * 测试：tests/bridge-whale.test.mjs。
 *
 * bili-whale 0.x：投进 whale-session.json 那个会话，和以前一样。
 * bili-whale 1.x：投进她和老大私信用的那个会话，这样挂件里的她和私信里的她是同一个。
 *   - 会话已经有了：直接投。**不用 bili-whale 的投递器**——它在内存里记着会话 id，我们另开一份会各换各的会话。
 *     投之前向她的长期记忆要一段和这句话有关的（bili-whale 自己投私信时也带），拿不到就不带，话照样送到。
 *   - 会话还没有（升级后她还没收过私信）：用 bili-whale 自己的投递器建，位置和人设都由它写，它之后接着用。
 *   - 送到以后，把老大的原话记进长期记忆（和私信走同一个入口，messageId 带 desk-fish: 前缀，同一封不会记两次）。
 * 用的是 bili-whale 装好的那份代码（MIT），不抄进来。它哪天改了内部文件、加载不了，就退回直接投，写一行日志。
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { readTextSafe } from './state.js'

/** 等长期记忆最多这么久；/say 一共只等 8 秒 */
export const MEMORY_WAIT_MS = 3000
const PERSONA_MAX = 20000 // bili-whale 取 persona.md 的前这么多字；算会话指纹时也用它，两边要一样

/** 1.x 里挂件来信要多说的一句：它的私信规范写着「发送走 dm」，挂件的话不走那条路 */
export const WIDGET_ROUTE_NOTE = '这一封只在挂件上回：写进 聊天原文.md 的「挂件」块就算回了，不用 dm、dm-batch，也不用准备草稿。'

/** 加载 bili-whale 1.x 自己的几个模块 */
export async function loadWhale(dir) {
  const at = (...p) => import(pathToFileURL(path.join(dir, ...p)).href)
  const [runtime, config, boundary, paths, scoped] = await Promise.all([
    at('tools', 'lib', 'life-runtime.mjs'), at('tools', 'lib', 'config.mjs'), at('tools', 'lib', 'session-boundary.mjs'),
    at('tools', 'lib', 'paths.mjs'), at('lib', 'scoped-delivery.js'),
  ])
  const mods = {
    lifeStore: runtime.lifeStore, config: config.config, configPath: config.configPath, fingerprint: boundary.sessionBoundaryFingerprint,
    personaPath: paths.personaPath, createScopedDelivery: scoped.createScopedDelivery,
  }
  for (const [k, v] of Object.entries(mods)) if (!v) throw new Error(`bili-whale 里没有 ${k}`)
  return mods
}

function within(promise, ms) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${ms / 1000} 秒没等到`)), ms) }),
  ]).finally(() => clearTimeout(timer))
}

/** 和 bili-whale 设置页的「她是谁」+ persona.md 拼出来的人设段一样（只在建新会话时用） */
export function personaBlock(cfg, personaText) {
  const p = cfg?.persona ?? {}
  const bits = []
  if (p.name) bits.push(`你是「${p.name}」`)
  if (p.ownerTitle) bits.push(`称用户「${p.ownerTitle}」`)
  if (p.selfClaim) bits.push(`自称「${p.selfClaim}」`)
  const id = bits.length ? `［身份］${bits.join('，')}。` : ''
  const extra = personaText ? `［她的人设］写日记、说话、选题都以它为准；和［身份］冲突时以这一份为准：\n${personaText}` : ''
  return [id, extra].filter(Boolean).join('\n\n')
}

/**
 * @param {object} options
 * @param {ReturnType<import('./whale.js').makeWhale>} options.whale
 * @param {string} options.dshHome
 * @param {(request: { sessionId: string, content: object[], signal: AbortSignal, requestId: string }) => Promise<unknown>} options.prompt
 *   直接投进某个会话（会话没载入就先载入），由 index.js 提供
 * @param {() => object} options.controller DSH 的 sessionController
 * @param {() => object|undefined} [options.workspaceController]
 * @param {() => string|null} options.cwd 她的工作目录
 * @param {(dir: string) => Promise<object>} [options.load]
 */
export function makeWhaleSay({
  whale, dshHome, prompt, controller, workspaceController = () => undefined, cwd, log = () => {}, load = loadWhale, memoryWaitMs = MEMORY_WAIT_MS,
}) {
  let loaded = null // { dir, promise }
  let creating = Promise.resolve() // 正在建私信会话：后一封等它建完，免得建出两个

  /** 加载不了 → null（每个目录只试一次、只写一行日志；DSH 里 bili-whale 换了版本本来就要重启） */
  function modules(info) {
    if (!info.dir) return Promise.resolve(null)
    if (loaded?.dir !== info.dir) {
      loaded = {
        dir: info.dir,
        promise: Promise.resolve().then(() => load(info.dir)).catch((e) => {
          log(`用不了 bili-whale ${info.version} 的长期记忆，挂件的话照样送：${e?.message ?? e}`)
          return null
        }),
      }
    }
    return loaded.promise
  }

  /**
   * 设置文件原样，不补默认值。bili-whale 自己投递、算会话指纹时读的就是这一份；换成 config()（补过默认值），
   * persona 里会多出老大没填的那几项，两边指纹对不上，它下一次投私信就会丢下我们建的会话、另开一个。
   */
  const rawConfig = (mods) => {
    try { return JSON.parse(readTextSafe(mods.configPath)) ?? {} } catch { return {} }
  }

  const store = (mods) => mods.lifeStore(mods.config({ fresh: true }), { dshHome })

  /** 和这句话有关的记忆、她现在的心情；拿不到 → '' */
  async function memoryFor(mods, { sessionId, requestId, query }) {
    if (!mods) return ''
    try {
      const life = store(mods)
      const got = await within(life.captureContext(requestId, query.slice(0, 2000), 'private-reply', sessionId, { sessionRole: 'private-main' }), memoryWaitMs)
      if (!got || got.blocked) return ''
      const mood = got.includesAffect ? '' : life.affectContext('private-reply', mods.config({ fresh: true })) || ''
      const text = [got.text, mood].filter(Boolean).join('\n')
      return text ? `［有界上下文］这些是你记得的事，当背景用：\n${text}\n` : ''
    } catch (e) {
      log(`这封没带上长期记忆：${e?.message ?? e}`)
      return ''
    }
  }

  async function remember(mods, info, { messageId, ownerText }) {
    if (!mods || !ownerText) return
    try {
      await store(mods).ingestOwnerMessage({ text: ownerText, actor: info.owner, messageId: `desk-fish:${messageId}`, channel: 'bili-dm' })
    } catch (e) {
      log(`挂件来信 #${messageId} 送到了，但没记进长期记忆：${e?.message ?? e}`)
    }
  }

  /** 用 bili-whale 的投递器建私信会话并投第一封。返回 { sessionId }；还没投出去就失败了 → null（可以换条路再投） */
  async function openPrivate(mods, { content, signal, requestId, query }) {
    const dir = cwd()
    const host = controller()
    if (!mods || !dir || typeof host?.create !== 'function') return null
    let sent = false
    const personaText = () => (readTextSafe(mods.personaPath) ?? '').trim().slice(0, PERSONA_MAX)
    const cfg = () => rawConfig(mods)
    try {
      const delivery = mods.createScopedDelivery({
        controller: {
          create: (request) => host.create(request),
          prompt: (request, sig) => { sent = true; return host.prompt(request, sig) },
        },
        workspaceController: workspaceController(), dshHome, cwd: dir, config: cfg, log,
        persona: () => personaBlock(cfg(), personaText()),
        contextGeneration: () => mods.fingerprint(store(mods).read(), cfg(), personaText()),
        memoryContext: (r) => store(mods).captureContext(r.requestId, String(r.memoryQuery ?? '').slice(0, 2000), r.memoryScene, r.sessionId, { sessionRole: r.sessionRole }),
      })
      await delivery.send({
        requestId, mode: 'queue', content, memoryScene: 'private-reply', sessionRole: 'private-main', taskKind: 'private-reply', memoryQuery: query,
      }, signal)
    } catch (e) {
      if (sent) throw e // 可能已经送到了，不能再投一遍
      log(`没能建好她的私信会话，先送进原来的会话：${e?.message ?? e}`)
      return null
    }
    return { sessionId: whale.privateSession() }
  }

  return {
    /** 有没有地方可送：现成的会话，或者能替她建一个 */
    ready() {
      const i = whale.info()
      return !!(whale.privateSession() || whale.legacySession() || (i.modern && i.dir && i.account && i.owner))
    },
    /**
     * 投一条。ownerText 是老大的原话（通知不传：那不是老大说的）。返回投进了哪个会话。
     * @returns {Promise<string>}
     */
    async send({ text, ownerText = null, messageId, signal, requestId }) {
      const info = whale.info()
      const content = (prefix = '', suffix = '') => [{ type: 'text', text: prefix + text + suffix }]
      const plain = async (sessionId, body = content()) => { await prompt({ sessionId, content: body, signal, requestId }); return sessionId }
      if (!info.modern) {
        const id = whale.legacySession()
        if (!id) throw new Error('鱼的会话还没建立')
        return plain(id)
      }
      const note = ownerText ? `\n${WIDGET_ROUTE_NOTE}` : ''
      const query = ownerText ?? ''
      const mods = info.account && info.owner ? await modules(info) : null

      // 找会话、没有就建，一封一封来；会话已经有了就不用等
      const turn = creating.then(async () => {
        const sessionId = whale.privateSession()
        if (sessionId) return { sessionId, sent: false }
        const opened = await openPrivate(mods, { content: content('', note), signal, requestId, query })
        return opened ? { ...opened, sent: true } : { sessionId: null, sent: false }
      })
      creating = turn.catch(() => {})
      let { sessionId: id, sent } = await turn
      if (!sent && id) {
        await plain(id, content(await memoryFor(mods, { sessionId: id, requestId, query }), note))
      } else if (!sent) {
        id = whale.legacySession()
        if (!id) throw new Error(info.account && info.owner ? '鱼的会话还没建立' : 'bili-whale 设置里没填她的账号或主人的 mid')
        await plain(id, content('', note))
      }
      await remember(mods, info, { messageId, ownerText })
      return id
    },
  }
}
