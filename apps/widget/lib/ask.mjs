/**
 * 她有事等你时说什么、点了按钮去哪儿。纯函数：mapStatus（lib/state.mjs）算好，随状态推给两个窗口，由 lib/bubble.mjs 说出来。
 *
 * - 在 DSH 里停下来等你批准或回答（live 的 waiting）：一直挂着（stay），直到你回应。
 * - 调研好的方案等你说装不装（status 的 plans）：醒着时自己说一遍，之后你点感叹号她再说。
 *   你点过那句话就算知道了，不再亮感叹号，托盘里还数着。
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

/** 等你说装不装的方案，新的在前：[{ id, brief }]。 */
export function pendingPlans(plans) {
  return (Array.isArray(plans) ? plans : []).filter(plan => plan?.status === 'pending').map(plan => ({
    id: String(plan.id ?? ''),
    brief: String(plan.brief ?? '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim(),
  }))
}

// 网页要先登录过才打得开，Windows 上的窗口总是能用。
const find = (mark, what) => `左边标着「${mark}」的就是我，${what}。网页打不开，就去 Windows 的 DSH 窗口里点。`

/**
 * @param {object|null} live   statusLive 之后的
 * @param {object[]} [plans]   status 的 plans
 * @param {string[]} [read]    你已经知道的方案 id
 * @returns {{ id: string, text: string, go: string, how?: string, stay: boolean }|null}
 *   id 换了才是另一件事；go 按钮上的字；how 点了按钮以后告诉你怎么找
 */
export function askOf(live, plans, read = []) {
  if (live?.phase === 'waiting') {
    return live.tool === 'ask_user_question' ? {
      id: live.since, stay: true, text: '老大，有件事想问你～', go: '去 DSH 回答我', how: find('待回答', '点进去就能答'),
    } : {
      id: live.since, stay: true, text: `老大，我想${wantOf(live)}，等你点头～`,
      go: '去 DSH 点「允许一次」', how: find('待审批', '点进去有张卡片'),
    }
  }
  const news = pendingPlans(plans).filter(plan => !read.includes(plan.id))
  if (!news.length) return null
  const brief = truncateBubble(news[0].brief, 14)
  const what = (brief ? `「${brief}」` : '那个方案') + (news.length > 1 ? `等\u00a0${news.length}\u00a0个方案` : '') // 数字和两边的字不拆成两行
  return { id: news.map(plan => plan.id).join(), stay: false, text: `${what}我查好啦，装不装听你的～`, go: '回我「装」或「不装」' }
}
