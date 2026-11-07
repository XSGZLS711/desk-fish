/**
 * DSH 会话事件的替身：给 tests/bridge-live.test.mjs 用（本文件不是测试）。形状照 deepseek-ai/deepseek-harness 的
 * dsh-v0.2.1-rc.3（Windows 上跑的版本，tag 的 commit 1f81c047）：
 *
 *   packages/core/session/src/index.ts   'session/event'(session: Session, event: SessionEvent)
 *   packages/core/session/src/index.ts   class Session：get id() 返回 header.id；header 里还有 version、createdAt、cwd、isSeeded、origin?、parentSession?
 *   packages/core/session/src/types.ts   SessionEvent = { type, seq, time（毫秒）, data, ignorable? }，surface 事件还带 surfaceOp；
 *                                        'turn/start' { turn }、'step/start' { turn, step }、'step/end' { turn, step }、
 *                                        'tool/call' { turn, step, callId, name, arguments（模型给的原始 JSON 字符串，不解析） }、
 *                                        'tool/result' { turn, step, message: ToolResultMessage, error?, meta? }、
 *                                        'turn/end' { turn, reason: TurnEndReason }，reason.kind：completed / aborted / blocked / error（带 error: { message, code }）/ max-tokens / interrupted
 *   packages/llm/llm/src/message.ts      ToolResultMessage { id, role: 'tool', content, source: { kind: 'tool', callId }, toolCallId, isError? }
 *   packages/interaction/user-approval/src/types.ts  'approval/asked' { id, toolName, callId?, reason? }、'approval/decided' { id, outcome }
 *   packages/shell/tool-pwsh/src/index.ts           pwsh 的参数：{ description, command, timeoutMs?, workdir?, run_in_background? }
 *   packages/fs/tool-fs/src/{read,write,edit}.ts    read / write / edit 的参数：{ file_path, … }
 *   packages/interaction/tool-ask-user/src/index.ts ask_user_question
 *
 * 命令照 Alterssss/dsh-bili-whale v0.4.6（Windows 上装的版本）的 tools/bili.mjs 子命令表，以及本仓库 tools/draw.mjs、tools/claude-task.mjs。
 * 路径照 Windows 上的样子（C:\Users\lucian\…），BV 号、来信 id 是编的。
 */

export const FISH = 'bili-whale'
export const WIN = 'C:\\Users\\lucian'
export const BILI_MJS = `${WIN}\\.dsh\\plugins\\dsh-bili-whale\\tools\\bili.mjs`
export const BV = 'BV1o1xC6DEAa'

/** DSH 的 Session 只用到 id（getter，等于 header.id） */
export function session(id = FISH, extra = {}) {
  const header = { version: 4, id, createdAt: 1762300000000, cwd: `${WIN}\\.dsh\\whale-work`, isSeeded: false, ...extra }
  return { header, get id() { return header.id } }
}

/** 一条事件。time 默认从 T0 起每条 +1 秒，seq 自增。 */
export function events(t0 = Date.parse('2026-11-07T06:00:00.000Z')) {
  let seq = 0
  let time = t0
  const at = (ms) => { time = t0 + ms; return api }
  const ev = (type, data, extra = {}) => ({ type, seq: ++seq, time: (time += 1000), data, ...extra })
  const api = {
    at,
    now: () => time,
    turnStart: (turn = 1) => ev('turn/start', { turn }),
    stepStart: (turn = 1, step = 1) => ev('step/start', { turn, step }),
    stepEnd: (turn = 1, step = 1) => ev('step/end', { turn, step }),
    userMessage: (text = '（生物钟：醒了）', turn = 1) => ev('user/message', { id: `msg-u${seq}`, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } }, { surfaceOp: 'append' }),
    toolCall: (callId, name, args, turn = 1, step = 1) => ev('tool/call', { turn, step, callId, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) }),
    pwsh: (callId, command, description = 'Run command') => api.toolCall(callId, 'pwsh', { description, command }),
    toolResult: (callId, text = 'ok', { isError = false, turn = 1, step = 1 } = {}) => ev('tool/result', {
      turn, step,
      message: { id: `msg-t${seq}`, role: 'tool', content: [{ type: 'text', text }], source: { kind: 'tool', callId }, toolCallId: callId, ...(isError ? { isError: true } : {}) },
    }, { surfaceOp: 'append' }),
    approvalAsked: (id, toolName, callId) => ev('approval/asked', { id, toolName, ...(callId ? { callId } : {}) }),
    approvalDecided: (id, outcome = 'allowed-once') => ev('approval/decided', { id, outcome }),
    turnEnd: (reason = { kind: 'completed' }, turn = 1) => ev('turn/end', { turn, reason }),
    requestHeader: () => ev('request/header', { header: { config: { provider: 'deepseek', model: 'deepseek-chat' } }, reason: 'initial' }),
  }
  return api
}
