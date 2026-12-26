// 待机小动作：计划里的五个，看向你再回头，抬起一侧鳍耳，加上照真人学来的活动脚、叉腰和理头发。
// 01–18 那些大动作表示她正在做的事，闲着时不播。见 docs/DECISIONS.md。
export const smallActions = Object.freeze(['glance', 'ear', 'stretch', 'yawn', 'curtsy', 'bubbles', 'look', 'foot', 'akimbo', 'tidy'])
export const isSmall = activity => smallActions.includes(activity)

// 手动预览只换动作。恢复跟随后立即使用最近一次读取的状态。
export const previews = {
  auto: '跟随啾啾',
  activities: '试播 · 从评论区到书桌',
  sharing: '试播 · 想给你看个视频',
  conversation: '试播 · 刷视频时收到留言',
  idling: '试播 · 待机小动作',
  showcase: '连看 01–18',
  idle: '01　日常发呆',
  drowse: '02　犯困入睡',
  sleep: '03　抱鲸鱼睡觉',
  wake: '04　睡醒伸懒腰',
  receive: '05　接过文件',
  translate: '06　认真翻译',
  deliver: '07　递回译稿',
  browse: '08　翘腿刷 B 站',
  subtitles: '09　捧近读字幕',
  share: '10　分享视频',
  respond: '11　回应触碰',
  message: '12　收到消息',
  reply: '13　回复消息',
  research: '14　查资料',
  diary: '15　写日记',
  draw: '16　画画',
  confirm: '17　等你确认',
  celebrate: '18　开心庆祝',
  // 待机小动作平时自己随机来。菜单里可以点名单看一个，做完接着发呆。
  glance: '看向你再回头',
  ear: '抬起一侧鳍耳',
  stretch: '伸懒腰',
  yawn: '打哈欠',
  curtsy: '屈膝礼',
  bubbles: '吐泡泡',
  look: '东张西望',
  foot: '活动活动脚',
  akimbo: '叉腰等一等',
  tidy: '理理头发',
}
const labels = {
  browse: '挑视频', view: '看视频', subtitles: '读字幕',
  comments: '翻评论', comment: '写评论', draft: '写回复草稿',
}
const tasks = {
  research: '查资料', diary: '写日记', sketch: '画画', confirm: '等你回应',
}

export const isDemo = mode => ['activities', 'conversation', 'sharing', 'idling'].includes(mode)

// 只认桥明确标出的当前动作。查工具、读旧日记、部署和查看过往方案都不代表正在创作。
export function deskActivity(live) {
  if (!live) return null
  const { phase, tool, detail } = live
  if (phase === 'waiting') return 'confirm'
  if (phase === 'researching' && tool === 'claude-task.mjs research') return 'research'
  if (phase === 'drawing' && tool === 'draw.mjs') return 'sketch'
  if (phase === 'working') {
    if (tool === 'web_search' || tool === 'web_fetch') return 'research'
    if (tool === 'bili.mjs diary' || (detail === '在写日记' &&
      ['write', 'edit', 'str_replace_editor'].includes(tool))) return 'diary'
  }
  return null
}

export function previewArg(argv) {
  const flag = '--preview='
  const value = argv.find(arg => arg.startsWith(flag))?.slice(flag.length)
  return Object.hasOwn(previews, value) ? value : null
}

export function routine(mode, { state, tablet, task, error }, translating) {
  if (mode !== 'auto' && Object.hasOwn(previews, mode)) {
    return { activity: mode, status: '手动预览 · ' + previews[mode] }
  }
  if (translating) return { activity: 'translate', status: '本机同步 · 正在翻译 PDF' }
  if (error) return { activity: null, status: '活动同步 · 上一轮出错了' }
  if (task && Object.hasOwn(tasks, task)) return { activity: task, status: '活动同步 · ' + tasks[task] }
  if (tablet && Object.hasOwn(labels, tablet)) return { activity: tablet, status: 'B 站同步 · ' + labels[tablet] }
  if (state === 'sleep') return { activity: 'sleep', status: '作息同步 · 正在睡觉' }
  return { activity: null, status: state === 'offline' ? '动作预览 · 暂未连接' : '动作预览 · 暂无可同步的动作' }
}

export function sceneOf(activity) {
  if (['drowse', 'sleep', 'wake'].includes(activity)) return 'sleep'
  if (['receive', 'translate', 'deliver', 'diary', 'draw', 'sketch'].includes(activity)) return 'translate'
  if (['idle', 'confirm', 'celebrate'].includes(activity) || isSmall(activity)) return 'quiet'
  if (['message', 'reply'].includes(activity)) return 'phone'
  return activity === 'research' ? 'laptop' : 'tablet'
}

// 只有连续两次有效的作息报告才能触发过渡。首次连接、重连、退出试播都直接显示当前状态。
export function schedule(mode, report, translating, previous) {
  const result = routine(mode, report, translating)
  const linked = mode === 'auto' && !translating && ['idle', 'watch', 'sleep'].includes(report.state)
  const asleep = linked ? result.activity === 'sleep' : null
  let cue = null
  if (previous?.asleep === false && asleep === true) cue = 'drowse'
  if (previous?.asleep === true && asleep === false) cue = 'wake'
  return { ...result, asleep, cue }
}

// 睡醒时可能已经从挑视频切到看字幕。记下最新动作，等伸完懒腰再接上。
// 手动选段、开始翻译、断线和重新入睡都立即生效。其余活动只更新醒来后的目标。
export function playback(afterWake, { activity, cue, manual, interrupt }) {
  if (cue === 'wake') return { play: 'wake', afterWake: activity }
  if (!manual && !interrupt && afterWake !== undefined && activity !== 'translate' && sceneOf(activity) !== 'sleep') {
    return { play: undefined, afterWake: activity }
  }
  return { play: cue ?? activity, afterWake: undefined }
}
