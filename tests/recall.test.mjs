/**
 * tools/recall.mjs 的测试。临时目录里放假文件：BILI_HOME/notebooks/（聊天原文.md 用 tests/fixtures/chat-notebook.md，
 * 和桥插件解析的是同一种格式）、聊天原文-归档/、几本小本本；DSH_HOME 里放两本日记（格式照 bili-whale 写的：
 * 「## 日期 · 标题」、段落开头的 HH:MM、「看过」表格、私密那本的「偏好校准」）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { normalize, segments, matchSegment, excerptOf, parseSince, parseIn, EXCERPT_CHARS } from '../tools/recall.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TOOL = path.resolve(HERE, '..', 'tools', 'recall.mjs')
const CHAT = fs.readFileSync(path.join(HERE, 'fixtures', 'chat-notebook.md'), 'utf8')

const DIARY = `# 啾啾的日记

## 2026-11-05（周四）· 给老大的信（22:59）

这一觉，体检第一条就红了：那就只能歇。

## 2026-11-06（周五）· 给老大的信
09:44 醒来，预算回来了。搜「缺氧 更新」倒是捞到热的。
10:06 补一句：链接已经私信给你，不重发。

## 看过
| 时间 | BV | 标题 | 想法 |
| --- | --- | --- | --- |
| 2026-11-06 | BV1xx411c7mD | 缺氧 新版本 | 画图的小鱼好玩 |
`
const PRIVATE = `# 私密日记

## 2026-11-06（周五）
今天老大没回，我有点闷。

### 偏好校准
- 老大对画图的反应很好，说「你也学学画画」。
- 他不爱看标题党。
`
const BOSS = `# 老大

## 他喜欢的
- 喜欢 DSH，也喜欢看我养大肥鱼。
- 不喜欢标题党。

## 说过的话
- 2026-11-02 让我学画画。
`
const ARCHIVE = `# 聊天原文 · 2026-10

### 2026-10-12 20:00 · 私信
老大原话：今天看了什么
人家原话：看了一条 ＤＳＨ 的教程，讲怎么写插件。
`

function sandbox(t, { diary = DIARY, priv = PRIVATE } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-recall-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const bili = path.join(home, '.bili-ai'), dsh = path.join(home, '.dsh'), fish = path.join(home, '.desk-fish')
  const nb = path.join(bili, 'notebooks')
  fs.mkdirSync(path.join(nb, '聊天原文-归档'), { recursive: true })
  fs.mkdirSync(dsh, { recursive: true })
  fs.writeFileSync(path.join(nb, '聊天原文.md'), CHAT)
  fs.writeFileSync(path.join(nb, '聊天原文-归档', '2026-10.md'), ARCHIVE)
  fs.writeFileSync(path.join(nb, '老大.md'), BOSS)
  fs.writeFileSync(path.join(nb, '一定要记住.md'), '# 一定要记住\n\n- 方案号 20261104-ab12：老大说装。\n')
  if (diary !== null) fs.writeFileSync(path.join(dsh, 'whale-diary.md'), diary)
  if (priv !== null) fs.writeFileSync(path.join(dsh, 'whale-diary-private.md'), priv)
  fs.writeFileSync(path.join(bili, 'credentials.json'), '{"sessdata":"SECRET-COOKIE"}')
  const env = { ...process.env, BILI_HOME: bili, DSH_HOME: dsh, DESK_FISH_HOME: fish }
  delete env.BILI_AI_HOME
  return { home, bili, dsh, fish, nb, env }
}
function run(sb, ...args) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: sb.env })
  if (r.error) throw r.error
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr }
}
/** 每条结果的「简称:行号」 */
const refs = (out) => [...out.matchAll(/^\d+\. (\S+?:\d+)/gm)].map((m) => m[1])
function snapshot(dir) {
  const out = {}
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = fs.readFileSync(p, 'utf8')
    }
  }
  walk(dir)
  return out
}

// ---------- 纯函数 ----------

test('normalize：全半角、大小写、空格都抹平，位置能映射回原文', () => {
  assert.equal(normalize('ＡＩ 工具：Ｄｓｈ').text, 'ai工具:dsh')
  const n = normalize('看 ＤＳＨ')
  const p = n.text.indexOf('dsh')
  assert.equal(n.map[p], 2, '「Ｄ」在原文第 2 位')
})

test('segments：聊天原文一块一段（标题在段里）；日记按空行、标题、列表、表格行分；日期标题跟着上级走', () => {
  const chat = segments(CHAT, { block: true })
  const draw = chat.find((s) => s.lines[0].text.includes('14:50'))
  assert.equal(draw.ctx.date, '2026-11-02')
  assert.equal(draw.ctx.time, '14:50')
  assert.ok(draw.lines.some((l) => l.text.startsWith('老大原话：')) && draw.lines.some((l) => l.text.startsWith('人家原话：')))

  const segs = segments(PRIVATE)
  const item = segs.find((s) => s.lines[0].text.includes('画图'))
  assert.equal(item.ctx.text, '2026-11-06（周五） › 偏好校准')
  assert.equal(item.ctx.date, '2026-11-06')
  assert.equal(item.lines.length, 1, '列表项各自一段')

  const diary = segments(DIARY)
  const morning = diary.find((s) => s.lines[0].text.startsWith('09:44'))
  assert.equal(morning.lines.length, 2, '没有空行隔开的两行算一段')
  assert.equal(morning.ctx.time, '09:44')
  const row = diary.find((s) => s.lines[0].text.includes('BV1xx411c7mD'))
  assert.equal(row.ctx.text, '看过')
  assert.equal(row.ctx.date, '2026-11-06', '标题没日期就用这一行自己的日期')
  assert.ok(!diary.some((s) => /^\|\s*---/.test(s.lines[0].text)), '表格分隔行跳过')

  const boss = segments(BOSS)
  assert.equal(boss.find((s) => s.lines[0].text.includes('DSH')).ctx.date, null)
  assert.equal(boss.find((s) => s.lines[0].text.includes('学画画')).ctx.date, '2026-11-02')
})

test('matchSegment：几个词都要在段里；excerptOf 摘约 200 字，围着第一个命中', () => {
  const [seg] = segments('## 2026-11-01\n' + '前'.repeat(300) + '画图' + '后'.repeat(300))
    .filter((s) => s.lines[0].text.startsWith('前'))
  const words = ['画图'].map((w) => normalize(w).text)
  const hit = matchSegment(seg, words)
  assert.ok(hit)
  assert.equal(matchSegment(seg, ['画图', '没有'].map((w) => normalize(w).text)), null)
  const ex = excerptOf(seg, hit)
  assert.ok(ex.includes('画图'))
  assert.ok(ex.startsWith('…') && ex.endsWith('…'))
  assert.equal([...ex].length, EXCERPT_CHARS + 2)
})

test('parseSince / parseIn', () => {
  assert.equal(parseSince('2026-11-1'), '2026-11-01')
  assert.equal(parseSince('2026年11月5日'), '2026-11-05')
  assert.equal(parseSince('11-05', new Date(2026, 0, 1)), '2026-11-05')
  assert.throws(() => parseSince('上周'), /要一个日期/)
  assert.deepEqual(parseIn('diary,private'), ['diary', 'private'])
  assert.deepEqual(parseIn('all'), ['chat', 'diary', 'private', 'notebooks'])
  assert.deepEqual(parseIn('聊天、小本本'), ['chat', 'notebooks'])
  assert.throws(() => parseIn('weibo'), /不认识「weibo」/)
})

// ---------- 命令行 ----------

test('find：带简称、行号、日期标题和摘录；新的在前，没日期的排后面', (t) => {
  const sb = sandbox(t)
  const r = run(sb, 'find', '画图')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /^找到 3 条「画图」（聊天 1 · 日记 1 · 私密日记 1）：/)
  assert.deepEqual(refs(r.out), ['日记:14', '私密日记:7', '聊天原文:18'], '11-06 的在 11-02 的前面')
  assert.ok(r.out.includes('\n3. 聊天原文:18 · 2026-11-02 14:50 / 14:56 · 评论（BV1R6pE6TE4j）\n'))
  assert.ok(r.out.includes('\n2. 私密日记:7 · 2026-11-06（周五） › 偏好校准\n   - 老大对画图的反应很好'))
  assert.match(r.out, /老大原话：@lucian的小跟班 看看人家的小鱼还会画图 \/ 人家原话：/)
  assert.match(r.out, /看前后文：recall\.mjs read <简称> --line <行号>/)
  // 行号对得上原文
  assert.match(CHAT.split('\n')[17], /画图/)
  assert.match(PRIVATE.split('\n')[6], /画图/)
  assert.match(DIARY.split('\n')[13], /画图/)
  // 小本本里没日期的排在有日期的后面
  const t2 = run(sb, 'find', '标题党')
  assert.deepEqual(refs(t2.out), ['私密日记:8', '老大:5'])
  assert.ok(t2.out.includes('老大:5 · 他喜欢的'))
})

test('find：多个词要在同一段里同时出现；不分全半角、大小写、空格', (t) => {
  const sb = sandbox(t)
  const both = run(sb, 'find', '老大原话:', 'dsh')
  assert.equal(both.code, 0, both.all)
  assert.deepEqual(refs(both.out), ['聊天原文-归档/2026-10:4'])
  assert.ok(both.out.includes('人家原话：看了一条 ＤＳＨ 的教程'))
  assert.equal(run(sb, 'find', '画图', '缺氧').code, 0, '同一行表格里同时有')
  assert.equal(run(sb, 'find', '画图', '预算').code, 1, '不在同一段就不算')
  assert.equal(run(sb, 'find', 'ａｉ', '工具').code, 1)
  assert.deepEqual(refs(run(sb, 'find', '养 大肥鱼').out), ['老大:4'], '空格不算')
})

test('find --in / --since / --page', (t) => {
  const sb = sandbox(t)
  const diary = run(sb, 'find', '画图', '--in', 'diary')
  assert.deepEqual(refs(diary.out), ['日记:14'])
  assert.match(diary.out, /（只翻了日记）/)
  assert.deepEqual(refs(run(sb, 'find', '标题党', '--in', 'notebooks,private').out), ['私密日记:8', '老大:5'])
  assert.deepEqual(refs(run(sb, 'find', '标题党', '--in', 'notebooks').out), ['老大:5'])
  const since = run(sb, 'find', '画图', '--since', '2026-11-03')
  assert.deepEqual(refs(since.out).sort(), ['日记:14', '私密日记:7'].sort(), '没日期的、更早的都不要')

  // 造 20 段都有「大肥鱼」的日记，翻页
  const many = Array.from({ length: 20 }, (_, i) => `## 2026-10-${String(i + 1).padStart(2, '0')}\n第 ${i + 1} 天也在养大肥鱼。`).join('\n\n')
  const sb2 = sandbox(t, { diary: many })
  const p1 = run(sb2, 'find', '大肥鱼', '--in', 'diary')
  assert.match(p1.out, /找到 20 条.*第 1\/3 页/)
  assert.equal(refs(p1.out).length, 8)
  assert.ok(p1.out.includes('\n1. 日记:59 · 2026-10-20\n'), '最新的在第一条')
  assert.match(p1.out, /还有 12 条：加 --page 2/)
  const p3 = run(sb2, 'find', '大肥鱼', '--in', 'diary', '--page', '3')
  assert.equal(refs(p3.out).length, 4)
  assert.ok(p3.out.includes('\n20. 日记:2 · 2026-10-01\n'), '最旧的在最后')
  assert.equal(run(sb2, 'find', '大肥鱼', '--in', 'diary', '--page', '4').code, 2)
})

test('find：没找到退出码 1 并提醒别编；缺的文件说一声；参数不对退出码 2；一个文件都没有退出码 3', (t) => {
  const sb = sandbox(t, { priv: null })
  const none = run(sb, 'find', '没有这回事')
  assert.equal(none.code, 1)
  assert.match(none.out, /没找到「没有这回事」.*别编/)
  assert.match(none.out, /没有这些文件：whale-diary-private\.md/)
  assert.equal(run(sb, 'find').code, 2)
  assert.equal(run(sb, 'find', '画图', '--in', 'weibo').code, 2)
  assert.equal(run(sb, 'find', '画图', '--since', '上周').code, 2)
  assert.equal(run(sb, 'find', '画图', '--page', '0').code, 2)
  assert.equal(run(sb, 'find', '画图', '--loud').code, 2)
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-recall-empty-'))
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }))
  const r = spawnSync(process.execPath, [TOOL, 'find', '画图'], { encoding: 'utf8', env: { ...sb.env, BILI_HOME: empty, DSH_HOME: empty } })
  assert.equal(r.status, 3)
  assert.match(r.stderr, /一个能翻的文件都没有/)
})

test('read：按简称和行号读前后文，▶ 标出那一行；不给 --line 读末尾；别名和归档短名都认', (t) => {
  const sb = sandbox(t)
  const r = run(sb, 'read', '聊天原文', '--line', '18', '--around', '2')
  assert.equal(r.code, 0, r.all)
  const lines = r.out.trim().split('\n')
  assert.match(lines[0], /^聊天原文（共 \d+ 行）第 16–20 行，▶ 是第 18 行：$/)
  assert.ok(lines.includes(`▶18  ${CHAT.split('\n')[17]}`))
  assert.ok(lines.includes(` 16  ${CHAT.split('\n')[15]}`))
  assert.match(r.out, /往前 --line 13，往后 --line 23/)

  const tail = run(sb, 'read', 'diary', '--around', '1')
  assert.equal(tail.code, 0, tail.all)
  assert.match(tail.out, /^日记（共 14 行）第 12–14 行（文件末尾）：/)
  assert.ok(tail.out.includes(' 14  | 2026-11-06 | BV1xx411c7mD'))
  assert.equal(run(sb, 'read', 'private', '--line', '1').code, 0)
  assert.equal(run(sb, 'read', '私密日记.md', '--line', '1').code, 0)
  assert.equal(run(sb, 'read', '2026-10', '--line', '4').code, 0)
  assert.match(run(sb, 'read', '老大', '--line', '4').out, /▶4  - 喜欢 DSH/)
})

test('read：只认列出来的简称，不接受路径；行号越界、参数不对退出码 2', (t) => {
  const sb = sandbox(t)
  for (const name of ['../credentials', '../credentials.json', path.join(sb.bili, 'credentials.json'), 'credentials']) {
    const r = run(sb, 'read', name, '--line', '1')
    assert.equal(r.code, 2, name)
    assert.ok(!r.all.includes('SECRET-COOKIE'))
    assert.match(r.err, /没有叫「.*」的文件。能读的：聊天原文、聊天原文-归档\/2026-10、一定要记住、老大、日记、私密日记/)
  }
  assert.equal(run(sb, 'read', '老大', '--line', '999').code, 2)
  assert.equal(run(sb, 'read', '老大', '--line', 'x').code, 2)
  assert.equal(run(sb, 'read').code, 2)
})

test('只读：find / read / files 跑完，来源文件一个字节都没变；日志只写在 DESK_FISH_HOME', (t) => {
  const sb = sandbox(t)
  const bili = snapshot(sb.bili), dsh = snapshot(sb.dsh)
  run(sb, 'find', '画图')
  run(sb, 'find', '老大', '--in', 'chat', '--page', '2')
  run(sb, 'read', '日记', '--line', '3')
  assert.equal(run(sb, 'files').code, 0)
  assert.deepEqual(snapshot(sb.bili), bili)
  assert.deepEqual(snapshot(sb.dsh), dsh)
  const log = fs.readFileSync(path.join(sb.fish, 'recall.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual(log.map((l) => l.kind), ['find', 'find', 'read'])
  assert.deepEqual(log[0].words, ['画图'])
  assert.equal(log[0].hits, 3)
})

test('BILI_AI_HOME 也认（桥插件用的那个）；CRLF 和 BOM 的文件行号照样对', (t) => {
  const sb = sandbox(t)
  delete sb.env.BILI_HOME
  sb.env.BILI_AI_HOME = sb.bili
  fs.writeFileSync(path.join(sb.dsh, 'whale-diary.md'), '﻿' + DIARY.replace(/\n/g, '\r\n'))
  const r = run(sb, 'find', '画图', '--in', 'chat,diary')
  assert.equal(r.code, 0, r.all)
  assert.deepEqual(refs(r.out), ['日记:14', '聊天原文:18'])
})

test('bili-whale 1.x 的新日记：和旧的两本一起翻，简称「新日记」「新私密日记」；只有新的也不提示缺旧的', (t) => {
  const sb = sandbox(t)
  const life = path.join(sb.dsh, 'whale-life', 'ab'.repeat(12))
  fs.mkdirSync(life, { recursive: true })
  const page = (body) => `# 日记\n\n## 2026-12-25 21:05（北京时间）\n\n${body}\n\n<!-- diary-event:e1 -->\n`
  fs.writeFileSync(path.join(life, 'whale-diary.md'), page('老大又提缺氧了，新版本真热闹。'))
  fs.writeFileSync(path.join(life, 'whale-diary-private.md'), page('缺氧我偷偷多看了两条。'))
  let r = run(sb, 'find', '缺氧')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /1\. 新(私密)?日记:5 · 2026-12-25 21:05/, '新的在前')
  assert.match(r.out, /\d\. 日记:/, '旧日记还翻得到')
  r = run(sb, 'find', '缺氧', '--in', 'private')
  assert.deepEqual(refs(r.out), ['新私密日记:5'])
  r = run(sb, 'read', '新日记')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /新版本真热闹/)

  fs.rmSync(path.join(sb.dsh, 'whale-diary.md'))
  assert.doesNotMatch(run(sb, 'find', '缺氧').out, /没有这些文件/)
})
