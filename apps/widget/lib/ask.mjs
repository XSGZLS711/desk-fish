/**
 * 她有事等你时说什么、点了按钮去哪儿。纯函数：mapStatus（lib/state.mjs）算好，随状态推给两个窗口，由 lib/bubble.mjs 说出来。
 *
 * - 在 DSH 里停下来等你批准或回答（live 的 waiting）：一直挂着（stay），直到你回应。
 * - 调研好的方案等你说装不装（status 的 plans）：一份一份地问，醒着时自己说一遍，你点感叹号她再说。
 *   点了按钮，她收到的话里带着方案号，不会装错。答过的、先放着的不再亮感叹号，菜单里还能改主意。
 *
 * 桥给的 detail 是一行记录（「在等你批准（edit）」），看不出她想做什么，也没说去哪儿点，所以不直接拿来说。
 */
import { truncateBubble } from './room.mjs'

// 桥没给 want 时照工具名说，取第一个对得上的。
const WANTS = [
  [/^bili\.mjs dm/, '给你发私信'],
  [/^bili\.mjs (comment|reply-draft)$/, '写一条评论'],
  [/^bili\.mjs dynamic/, '发一条动态'],
  [/^bili\.mjs/, '上 B 站看看'],
  [/^draw\.mjs/, '画一张画'],
  [/^claude-task\.mjs apply/, '按方案装东西'],
  [/^claude-task\.mjs/, '找 Claude 帮忙'],
  [/^(edit|str_replace_editor)$/, '改一个文件'],
  [/^write$/, '写一个文件'],
  [/^(read|read_image|glob|grep)$/, '看一个文件'],
  [/^(pwsh|powershell|bash|shell|cmd)$/, '跑一条命令'],
  [/^web_/, '上网查点东西'],
]

/** 等你批准时她想做的事：「给你回话」「改 日记.md」「跑一条命令」。 */
export function wantOf({ tool, want }) {
  if (want) return truncateBubble(want.replace(/老大(?!\.)/g, '你'), 16) // 「老大.md」是她的笔记，名字不改
  return WANTS.find(([name]) => name.test(tool ?? ''))?.[1] ?? '做一件事'
}

const AUTO = ['skill', 'app'] // claude-task 会动手装的。别的它只写步骤，要你自己装

/** 一小段话说它是什么：「Claude Code 的持久记忆插件：用 hooks 自动……」取冒号前面。说明是英文的就不说。 */
function gist({ name, summary }) {
  const all = String(summary ?? ''), text = all.startsWith(name) ? all.slice(name.length) : all
  const [first] = text.replace(/^[\s：，]*(是|一个|一款|一套)*/, '').split(/[，。；：（(]/)
  return /\p{Script=Han}/u.test(first) ? truncateBubble(first, 20) : ''
}

/** 要你自己装的，把步骤复制给你。让她发不行：挂件来的信她只在挂件上回，那儿放不下。步骤里命令和说明混着写，所以整段给。 */
function howTo(projects) {
  const list = projects.filter(({ install }) => install?.steps?.length).map(({ name, repo, install }) =>
    [[name, repo].filter(Boolean).join(' '), ...install.steps.map((step, i) => `${i + 1}. ${step}`)].join('\n'))
  return list.length && ['照下面的步骤装。步骤是从网上查来的，先对照仓库看一遍。', ...list].join('\n\n')
}

/** 一份方案怎么问你。是什么、多大、怎么装只有 /desk-fish/plans 里有，没读到就只说名字。 */
function planAsk({ id, brief, projects = [], summary_for_owner: more }) {
  const good = projects.filter(project => project.recommend), many = good.length > 1
  const names = truncateBubble((good.length ? good : projects).map(project => project.name).join('、') || brief, 20)
  const plan = `方案 ${id}` // 只带方案号。名字是从网上查来的，混进你的话里，她会当成你说的
  const it = many ? '我' : `「${names.replaceAll('-', '-\u2060')}」` // 名字不在连字符那里折行
  const ask = (text, ...buttons) => ({ id, text, more, stay: false, buttons })
  const no = { label: '不装', say: `不装，${plan}` }
  if (!good.length) return ask(`${it}查过啦，没有值得装的～`, { ...no, label: '知道了' })

  const yours = good.filter(({ kind }) => !AUTO.includes(kind)), hers = yours.length < good.length // 要你自己装的；有没有她能装的
  const gb = good.reduce((sum, project) => sum + (project.deploy?.disk_mb || 0), 0) / 1024
  const about = [
    many ? good.map(project => (gist(project) || project.name) + (hers && yours.includes(project) ? '（要你自己装）' : '')).join('、') : gist(good[0]),
    gb >= 1 && `占\u00a0Windows\u00a0${gb.toFixed(1)}\u00a0GB`,
  ].filter(Boolean).join('，')
  const question = `${it}查好啦，${many ? `有\u00a0${good.length}\u00a0样值得装，` : ''}${hers ? '要装吗？' : '要你自己装～'}`
  const copy = howTo(yours) // 两种都有时跟着「都装」一起给：她装完，这份就从菜单里没了
  const yes = hers ? [{ label: many ? '都装' : '装', say: `装，${plan}`, ...(copy && { copy, then: '收到～要你自己装的，步骤也复制好啦' }) }]
    : copy ? [{ label: '复制步骤', copy, then: '步骤复制好啦，贴给 Claude Code 照着装～' }] : []
  return ask(about ? `${question}\n${about}` : question, ...yes, no, { label: '先放着', then: '好，先放着～想装了右键点我' })
}

const PLAN_ID = /^[\w-]{1,64}$/ // 和 claude-task 认的一样。别的样子它找不到，也不该放进你的话里

/** 等你说装不装的方案，新的在前，每份是一句问你的话。 */
export function planAsks(plans) {
  return (Array.isArray(plans) ? plans : []).filter(plan => plan?.status === 'pending' && PLAN_ID.test(plan.id)).map(planAsk)
}

// 网页要先登录过才打得开，Windows 上的窗口总是能用。
const find = (mark, what) => `左边标着「${mark}」的就是我，${what}。网页打不开，就去 Windows 的 DSH 窗口里点。`

/**
 * @param {object|null} live   statusLive 之后的
 * @param {object[]} [plans]   status 的 plans
 * @param {string[]} [read]    你答过、先放着的方案 id
 * @returns {{ id: string, text: string, more?: string, stay: boolean, how?: string,
 *   buttons: { label: string, say?: string, copy?: string, then?: string }[] }|null}
 *   id 换了才是另一件事；more 鼠标停在上面时看的全文；how 点了按钮以后告诉你怎么找；
 *   按钮的 say 是要带给她的话，copy 是要放进剪贴板的步骤，then 是她接着说的（没写就是「收到～」）
 */
export function askOf(live, plans, read = []) {
  if (live?.phase === 'waiting') {
    return live.tool === 'ask_user_question' ? {
      id: live.since, stay: true, text: '老大，有件事想问你～', buttons: [{ label: '去 DSH 回答我' }], how: find('待回答', '点进去就能答'),
    } : {
      id: live.since, stay: true, text: `老大，我想${wantOf(live)}，等你点头～`,
      buttons: [{ label: '去 DSH 点「允许一次」' }], how: find('待审批', '点进去有张卡片'),
    }
  }
  return planAsks(plans).find(plan => !read.includes(plan.id)) ?? null
}
