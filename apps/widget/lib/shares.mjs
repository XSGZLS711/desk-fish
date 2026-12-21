// 挂件和书桌共用桥的记录格式。只认标题中的渠道和视频号，不从聊天正文或成长统计猜测。
import { CHAT_CLOCK_SLACK_MS } from './room.mjs'

export const SHARE_LIMIT = 50

export function shareVideoUrl(bv) {
  if (typeof bv !== 'string' || !/^BV[0-9A-Za-z]{10}$/.test(bv)) return null
  return 'https://www.bilibili.com/video/' + bv + '/'
}

// 桌边动作有时效，书桌回看不受一分钟的限制。时间是笔记标题时间，不能据此确认送达。
export function recordedShare(entry, clock) {
  if (!['评论分享', '私信分享'].includes(entry?.channel) || !shareVideoUrl(entry.bv)) return null
  if (typeof entry.fish !== 'string' || !entry.fish.trim()) return null
  const at = typeof entry.at === 'string' ? Date.parse(entry.at) : NaN
  if (!Number.isFinite(at)) return null
  if (clock !== undefined && !(clock >= at && clock - at < CHAT_CLOCK_SLACK_MS)) return null
  return { at, bv: entry.bv }
}

// 桥已按文件从后向前排列。同一视频只留最近一条完整记录，不把其它对话交给房间页。
export function sharedVideos(exchanges) {
  const videos = new Map()
  for (const entry of exchanges.slice(0, SHARE_LIMIT)) {
    if (!recordedShare(entry) || videos.has(entry.bv)) continue
    const { at, channel, bv, fish } = entry
    videos.set(bv, { at, channel, bv, fish })
  }
  return [...videos.values()]
}
