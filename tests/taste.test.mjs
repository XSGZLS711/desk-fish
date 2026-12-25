/**
 * tools/taste.mjs 的测试。不碰真家目录：每个用例一个临时目录，DSH_HOME 放假的 bili-whale.config.json，
 * DESK_FISH_HOME 放日志和备份。配置照 Alterssss/dsh-bili-whale v0.4.6 tools/templates/config.example.json 的结构，
 * 另外塞了大整数和 \u 转义，确认"只换 preferences.like 那一段，别的字节原样不动"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { searchKeywordOf, searchPlan, applyOps, rewriteLike, findLikeSpan, keyOf, usage24h, effective } from '../tools/taste.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TOOL = path.resolve(HERE, '..', 'tools', 'taste.mjs')

const LIKE = ['AI 工具与插件', '猫咪', '鬼畜与怀旧剪辑', '动画/模型', '养大肥鱼', '科技', 'DSH', '机械键盘']
// 2 空格缩进、和 bili-whale 设置页写出来的一样；bigNumber 过一遍 JSON.parse/stringify 会变，\u8bc4 会被展开
const CONFIG = `{
  "_readme": "\\u8bc4\\u8bba 复制成 ~/.dsh/bili-whale.config.json 再改",
  "persona": {
    "name": "啾啾",
    "ownerTitle": "老大"
  },
  "preferences": {
    "like": [
${LIKE.map((x) => `      ${JSON.stringify(x)}`).join(',\n')}
    ],
    "dislike": [
      "带货",
      "擦边"
    ]
  },
  "owner": {
    "mid": "12345",
    "bigNumber": 12345678901234567890
  },
  "night": {
    "windows": [
      { "start": "08:00", "end": "12:00", "wakes": 1 }
    ],
    "skipChance": 0.30
  }
}
`

function sandbox(t, { config = CONFIG } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-taste-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dsh = path.join(home, '.dsh'), fish = path.join(home, '.desk-fish')
  fs.mkdirSync(dsh, { recursive: true })
  const cfg = path.join(dsh, 'bili-whale.config.json')
  if (config !== null) fs.writeFileSync(cfg, config)
  const env = { ...process.env, DSH_HOME: dsh, DESK_FISH_HOME: fish }
  delete env.BILI_WHALE_CONFIG
  return {
    home, dsh, fish, cfg, env,
    raw: () => fs.readFileSync(cfg, 'utf8'),
    like: () => JSON.parse(fs.readFileSync(cfg, 'utf8').replace(/^\ufeff/, '')).preferences.like,
    log: () => fs.existsSync(path.join(fish, 'taste-log.jsonl'))
      ? fs.readFileSync(path.join(fish, 'taste-log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [],
    writeLog: (rows) => { fs.mkdirSync(fish, { recursive: true }); fs.writeFileSync(path.join(fish, 'taste-log.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n') },
    backups: () => fs.existsSync(path.join(fish, 'taste-backups')) ? fs.readdirSync(path.join(fish, 'taste-backups')).sort() : [],
  }
}
function run(sb, ...args) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: sb.env })
  if (r.error) throw r.error
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr }
}
/** 去掉 like 数组那一段之后的原文，用来比"别的字节没动" */
function outsideLike(text) {
  const span = findLikeSpan(text)
  return text.slice(0, span.start) + '<LIKE>' + text.slice(span.end)
}
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString()

// ---------- 纯函数 ----------

test('searchKeywordOf 和 bili-whale 0.4.6 feed 一样：按分隔符和连接词切、取第一段；切不开的长词取最后一个中文双字', () => {
  assert.equal(searchKeywordOf('AI 工具与插件'), 'AI')
  assert.equal(searchKeywordOf('鬼畜与怀旧向剪辑'), '鬼畜')
  assert.equal(searchKeywordOf('动画/模型'), '动画')
  assert.equal(searchKeywordOf('AI圈·大模型'), 'AI圈')
  assert.equal(searchKeywordOf('猫咪'), '猫咪')
  assert.equal(searchKeywordOf('B站生态八卦'), '八卦')
  assert.equal(searchKeywordOf('养大肥鱼'), '肥鱼')
})

test('searchPlan：只有前 6 个当搜索词，去重后热度 / 最新交替；重了的不单独搜；第 7 个起只打分', () => {
  const plan = searchPlan(['AI 工具与插件', 'AI 圈八卦', '猫咪', '科技', '动画/模型', '大肥鱼', 'DSH', '键盘'])
  assert.deepEqual(plan.slice(0, 6).map((p) => [p.keyword, p.order ?? `同${p.sameAs}`]), [
    ['AI', 'click'], ['AI', '同1'], ['猫咪', 'pubdate'], ['科技', 'click'], ['动画', 'pubdate'], ['大肥鱼', 'click'],
  ])
  assert.ok(plan.slice(6).every((p) => p.scoreOnly))
})

test('applyOps：加（可带位置）、删、已有的词带 --at 就是挪；去重不分全半角大小写空格', () => {
  const r = applyOps(['A 工具', '猫咪', '科技'], [{ op: 'add', item: '大肥鱼', at: 2 }, { op: 'drop', item: '猫咪' }, { op: 'add', item: 'ａ工具', at: 3 }])
  assert.deepEqual(r.after, ['大肥鱼', '科技', 'A 工具'])
  assert.deepEqual(r.changes, [
    { op: 'add', item: '大肥鱼', to: 2 },
    { op: 'drop', item: '猫咪', from: 3 },
    { op: 'move', item: 'A 工具', from: 1, to: 3 },
  ])
  assert.equal(keyOf('ＡＩ 工具'), keyOf('ai工具'))
  assert.throws(() => applyOps(['猫咪'], [{ op: 'add', item: ' 猫咪 ' }]), /已经有了/)
  assert.throws(() => applyOps(['猫咪'], [{ op: 'drop', item: '狗' }]), /没有「狗」/)
  assert.throws(() => applyOps(['猫咪', '狗'], [{ op: 'add', item: '狗', at: 2 }]), /本来就在第 2 位/)
  assert.throws(() => applyOps(['猫咪'], [{ op: 'drop', item: '猫咪' }]), /不能删空/)
  assert.throws(() => applyOps(['猫咪'], [{ op: 'add', item: '狗' }, { op: 'drop', item: '狗' }]), /一次只能动一下/)
  assert.throws(() => applyOps(['猫咪'], [{ op: 'add', item: '一二三四五六七八九十一二三四五六七八九十一' }]), /太长了/)
  assert.throws(() => applyOps(['猫咪'], [{ op: 'add', item: '换\n行' }]), /换行/)
  assert.throws(() => applyOps(['猫咪'], [{ op: 'add', item: '……' }]), /没有字/)
  assert.throws(() => applyOps(Array.from({ length: 30 }, (_, i) => `词${i}`), [{ op: 'add', item: '再来' }]), /最多 30 个/)
  // 老大写的超长条目照样能删、能挪
  const long = '一二三四五六七八九十一二三四五六七八九十一二'
  assert.deepEqual(applyOps([long, '猫咪'], [{ op: 'drop', item: long }]).after, ['猫咪'])
})

test('rewriteLike：只换 like 那一段；单行配置、空数组、没有 like 栏也能写；自检通过', () => {
  const out = rewriteLike(CONFIG, ['科技', 'AI 工具与插件'])
  assert.equal(outsideLike(out), outsideLike(CONFIG))
  assert.ok(out.includes('"like": [\n      "科技",\n      "AI 工具与插件"\n    ],'))
  assert.equal(rewriteLike('{"preferences":{"like":["a","b"],"x":1}}', ['c']), '{"preferences":{"like":["c"],"x":1}}')
  assert.equal(rewriteLike('{\n  "preferences": {\n    "like": []\n  }\n}\n', ['c']), '{\n  "preferences": {\n    "like": [\n      "c"\n    ]\n  }\n}\n')
  assert.equal(rewriteLike('{\n  "persona": {}\n}\n', ['c']), '{\n  "persona": {},\n  "preferences": {\n    "like": [\n      "c"\n    ]\n  }\n}\n')
  // 重复的键取最后一个，和 JSON.parse 一样
  assert.equal(rewriteLike('{"preferences":{"like":["a"]},"preferences":{"like":["b"]}}', ['c']), '{"preferences":{"like":["a"]},"preferences":{"like":["c"]}}')
})

test('usage24h / effective：滚动 24 小时只算 change，被撤回的照算；被撤回的不再生效', () => {
  const rows = [
    { kind: 'change', id: 'a', at: hoursAgo(25), changes: [{}, {}] },
    { kind: 'change', id: 'b', at: hoursAgo(5), changes: [{}] },
    { kind: 'change', id: 'c', at: hoursAgo(1), changes: [{}] },
    { kind: 'revert', id: 'd', at: hoursAgo(0.5), reverts: ['c'] },
  ]
  assert.equal(usage24h(rows).used, 2)
  assert.deepEqual(effective(rows).map((r) => r.id), ['a', 'b'])
})

// ---------- 命令行 ----------

test('show：列出口味，标出哪 6 个当搜索词、搜什么、热度还是最新，后面的只打分；dislike 注明不过滤', (t) => {
  const sb = sandbox(t)
  const r = run(sb, 'show')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /8 个；前 6 个当搜索词/)
  assert.match(r.out, /1\. AI 工具与插件 → 搜「AI」，按热度/)
  assert.match(r.out, /2\. 猫咪 → 搜「猫咪」，按最新/)
  assert.match(r.out, /5\. 养大肥鱼 → 搜「肥鱼」，按热度/)
  assert.match(r.out, /7\. DSH（只给标题打分）/)
  assert.match(r.out, /不爱看：带货、擦边（bili-whale 0\.4\.6 不按它过滤/)
  assert.match(r.out, /24 小时内改了 0 处，还能改 3 处/)
  assert.equal(sb.raw(), CONFIG, 'show 不该写文件')
  assert.deepEqual(sb.backups(), [])
})

test('change：加、删、挪一次做完；只换 like 那一段，大整数和 \\u 转义原样；有备份、有日志', (t) => {
  const sb = sandbox(t)
  const r = run(sb, 'change', '--add', 'AI 圈八卦', '--at', '2', '--drop', '猫咪', '--add', '科技', '--at', '1', '--why', '连着三轮都跳过猫，科技区看得最多')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /✓ 口味改好了（#[0-9a-f]{6}）：加「AI 圈八卦」（第 2 位）；删「猫咪」；把「科技」从第 6 位挪到第 1 位/)
  assert.match(r.out, /24 小时内还能改 0 处/)
  const after = ['科技', 'AI 工具与插件', 'AI 圈八卦', '鬼畜与怀旧剪辑', '动画/模型', '养大肥鱼', 'DSH', '机械键盘']
  assert.deepEqual(sb.like(), after)
  const raw = sb.raw()
  assert.equal(outsideLike(raw), outsideLike(CONFIG), 'like 以外的字节一个都不能变')
  assert.ok(raw.includes('12345678901234567890') && raw.includes('\\u8bc4\\u8bba') && raw.includes('"skipChance": 0.30'))
  // 备份是改之前的原文
  const baks = sb.backups()
  assert.equal(baks.length, 1)
  assert.match(baks[0], /^bili-whale\.config-\d{8}-\d{6}-\d{3}\.json$/)
  assert.equal(fs.readFileSync(path.join(sb.fish, 'taste-backups', baks[0]), 'utf8'), CONFIG)
  // 日志：at、改了什么、理由、改前、改后
  const [row] = sb.log()
  assert.equal(row.kind, 'change')
  assert.ok(Date.parse(row.at) > Date.now() - 60_000)
  assert.equal(row.why, '连着三轮都跳过猫，科技区看得最多')
  assert.deepEqual(row.before, LIKE)
  assert.deepEqual(row.after, after)
  assert.equal(row.changes.length, 3)
  assert.equal(row.backup, baks[0])
  // 没留下临时文件
  assert.deepEqual(fs.readdirSync(sb.dsh), ['bili-whale.config.json'])
})

test('change：没理由、理由太短、参数不对都拒绝，文件和日志都不动', (t) => {
  const sb = sandbox(t)
  for (const args of [
    ['--add', '大肥鱼'],
    ['--add', '大肥鱼', '--why', '好'],
    ['--why', '没说要改什么'],
    ['--at', '2', '--add', '大肥鱼', '--why', '位置写在前面了'],
    ['--add', '大肥鱼', '--at', '0', '--why', '位置不对的情况'],
    ['--add', '大肥鱼', '--mood', 'x', '--why', '不认识的参数'],
    ['--drop', '狗', '--why', '口味里没有狗'],
    ['--add', 'ＡＩ工具与插件', '--why', '全角的也算重复'],
  ]) {
    const r = run(sb, 'change', ...args)
    assert.equal(r.code, 2, args.join(' ') + '\n' + r.all)
    assert.match(r.err, /^✗ /)
  }
  assert.equal(sb.raw(), CONFIG)
  assert.deepEqual(sb.log(), [])
  assert.deepEqual(sb.backups(), [])
})

test('change --dry：只打印会怎么改，不写、不记、不占额度', (t) => {
  const sb = sandbox(t)
  const r = run(sb, 'change', '--add', '大肥鱼', '--at', '1', '--why', '先看看会怎样', '--dry')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /\[演练\] 会加「大肥鱼」（第 1 位）（没写文件）/)
  assert.match(r.out, /搜索词：大肥鱼（热度）/)
  assert.equal(sb.raw(), CONFIG)
  assert.deepEqual(sb.log(), [])
})

test('滚动 24 小时最多改 3 处：超了退出码 4；25 小时前的不算', (t) => {
  const sb = sandbox(t)
  sb.writeLog([
    { kind: 'change', id: 'old111', at: hoursAgo(25), changes: [{}, {}, {}], why: '昨天的', before: [], after: [] },
    { kind: 'change', id: 'new222', at: hoursAgo(2), changes: [{}, {}], why: '今天的', before: [], after: [] },
  ])
  const over = run(sb, 'change', '--add', '大肥鱼', '--drop', '猫咪', '--why', '想一次改两处')
  assert.equal(over.code, 4, over.all)
  assert.match(over.err, /24 小时内最多改 3 处：已经改了 2 处，这次要改 2 处。\d\d-\d\d \d\d:\d\d 之后再来/)
  assert.equal(sb.raw(), CONFIG)
  const ok = run(sb, 'change', '--add', '大肥鱼', '--why', '只改一处就够')
  assert.equal(ok.code, 0, ok.all)
  assert.equal(run(sb, 'change', '--drop', '猫咪', '--why', '再改就超了').code, 4)
  assert.match(run(sb, 'show').out, /24 小时内改了 3 处，还能改 0 处/)
  assert.equal(run(sb, 'change', '--add', 'a', '--add', 'b', '--add', 'c', '--add', 'd', '--why', '一次给四处').code, 2)
})

test('revert：撤回最近一步、再撤一步；撤回不占额度，被撤回的照算；log 标出已撤回', (t) => {
  const sb = sandbox(t)
  assert.equal(run(sb, 'change', '--add', '大肥鱼', '--why', '第一次改口味').code, 0)
  const afterFirst = sb.like()
  assert.equal(run(sb, 'change', '--drop', '猫咪', '--why', '第二次改口味').code, 0)
  const r1 = run(sb, 'revert')
  assert.equal(r1.code, 0, r1.all)
  assert.match(r1.out, /✓ 撤回了 1 步/)
  assert.deepEqual(sb.like(), afterFirst)
  const r2 = run(sb, 'revert', '--why', '想想还是算了')
  assert.equal(r2.code, 0, r2.all)
  assert.deepEqual(sb.like(), LIKE)
  assert.equal(outsideLike(sb.raw()), outsideLike(CONFIG))
  const rows = sb.log()
  assert.deepEqual(rows.map((r) => r.kind), ['change', 'change', 'revert', 'revert'])
  assert.equal(rows[3].why, '想想还是算了')
  assert.equal(sb.backups().length, 4, '撤回前也备份')
  assert.equal(run(sb, 'revert').code, 2, '没有能撤的了')
  const log = run(sb, 'log')
  assert.equal(log.code, 0)
  assert.match(log.out, /撤回 #[0-9a-f]{6}/)
  assert.equal((log.out.match(/（已撤回）/g) || []).length, 2)
  assert.match(log.out, /24 小时内改了 2 处/)
  // 一次撤两步
  assert.equal(run(sb, 'change', '--add', 'x1', '--why', '再来一次试试').code, 0)
  assert.equal(run(sb, 'revert', '2').code, 2, '只有 1 步能撤')
})

test('revert：上次改完之后被别处改过（设置页整份保存）→ 退出码 5，不动文件；show 会提醒', (t) => {
  const sb = sandbox(t)
  assert.equal(run(sb, 'change', '--add', '大肥鱼', '--why', '先改一次口味').code, 0)
  // 模拟设置页：整份重写、like 回到老大页面上的旧值
  const page = JSON.parse(CONFIG.replace('12345678901234567890', '1'))
  fs.writeFileSync(sb.cfg, JSON.stringify(page, null, 2) + '\n')
  const before = sb.raw()
  const r = run(sb, 'revert')
  assert.equal(r.code, 5, r.all)
  assert.match(r.err, /又被别处改过/)
  assert.equal(sb.raw(), before)
  assert.match(run(sb, 'show').out, /口味又被别处改过（多半是设置页保存）/)
  // 中间被改过，撤多步也拒绝
  sb.writeLog([
    { kind: 'change', id: 'aaa111', at: hoursAgo(30), changes: [{}], why: 'x', before: ['甲'], after: ['乙'] },
    { kind: 'change', id: 'bbb222', at: hoursAgo(29), changes: [{}], why: 'y', before: LIKE.slice(0, 1), after: page.preferences.like },
  ])
  const two = run(sb, 'revert', '2')
  assert.equal(two.code, 5, two.all)
  assert.match(two.err, /最多只能撤 1 步/)
})

test('备份只留最近 10 份', (t) => {
  const sb = sandbox(t)
  const dir = path.join(sb.fish, 'taste-backups')
  fs.mkdirSync(dir, { recursive: true })
  for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(dir, `bili-whale.config-2026010${Math.floor(i / 10)}-0000${String(i % 10).padStart(2, '0')}-000.json`), 'old')
  fs.writeFileSync(path.join(dir, 'keep-me.txt'), '别的文件不动')
  assert.equal(run(sb, 'change', '--add', '大肥鱼', '--why', '看备份留几份').code, 0)
  const baks = sb.backups().filter((f) => f.endsWith('.json'))
  assert.equal(baks.length, 10)
  assert.ok(!baks.includes('bili-whale.config-20260100-000000-000.json'), '最旧的删掉')
  assert.equal(fs.readFileSync(path.join(dir, baks[9]), 'utf8'), CONFIG, '最新那份是这次改之前的')
  assert.ok(fs.existsSync(path.join(dir, 'keep-me.txt')))
})

test('CRLF + BOM 的配置：照样 CRLF、照样带 BOM', (t) => {
  const crlf = '\ufeff' + CONFIG.replace(/\n/g, '\r\n')
  const sb = sandbox(t, { config: crlf })
  assert.match(run(sb, 'show').out, /开头有 BOM/)
  assert.equal(run(sb, 'change', '--drop', '猫咪', '--why', 'CRLF 的配置也能改').code, 0)
  const raw = sb.raw()
  assert.ok(raw.startsWith('\ufeff'))
  assert.ok(!/[^\r]\n/.test(raw), '不该混进裸的 \\n')
  assert.deepEqual(sb.like(), LIKE.filter((x) => x !== '猫咪'))
})

test('配置里没写 like：show 用 bili-whale 默认值；change 从默认值改起，只加这一栏', (t) => {
  const sb = sandbox(t, { config: '{\n  "persona": {\n    "name": "啾啾"\n  }\n}\n' })
  const show = run(sb, 'show')
  assert.equal(show.code, 0, show.all)
  assert.match(show.out, /在用它自带的默认值/)
  assert.match(show.out, /1\. AI 工具与插件/)
  assert.equal(run(sb, 'change', '--add', '大肥鱼', '--why', '默认值上加一条').code, 0)
  assert.deepEqual(JSON.parse(sb.raw()), { persona: { name: '啾啾' }, preferences: { like: ['AI 工具与插件', '鬼畜与怀旧向剪辑', '猫咪', 'Live2D/模型', '大肥鱼'] } })
})

test('配置找不到、坏了、like 不是字符串数组：退出码 3，什么都不写', (t) => {
  const missing = sandbox(t, { config: null })
  assert.equal(run(missing, 'show').code, 3)
  const r = run(missing, 'change', '--add', '大肥鱼', '--why', '没有配置文件')
  assert.equal(r.code, 3)
  assert.match(r.err, /找不到 bili-whale 的配置/)
  assert.ok(!fs.existsSync(missing.cfg))
  const bad = sandbox(t, { config: '{ 坏的' })
  assert.equal(run(bad, 'show').code, 3)
  const notList = sandbox(t, { config: '{"preferences":{"like":"猫咪,狗"}}' })
  assert.equal(run(notList, 'change', '--add', '大肥鱼', '--why', 'like 不是数组').code, 3)
  assert.equal(notList.raw(), '{"preferences":{"like":"猫咪,狗"}}')
})

test('BILI_WHALE_CONFIG 指定配置位置（和 bili-whale 一样）', (t) => {
  const sb = sandbox(t)
  const other = path.join(sb.home, 'other.json')
  fs.writeFileSync(other, '{"preferences":{"like":["猫咪"]}}')
  sb.env.BILI_WHALE_CONFIG = other
  assert.equal(run(sb, 'change', '--add', '大肥鱼', '--why', '换个配置位置').code, 0)
  assert.deepEqual(JSON.parse(fs.readFileSync(other, 'utf8')).preferences.like, ['猫咪', '大肥鱼'])
  assert.equal(sb.raw(), CONFIG)
})

test('没有命令打印用法、不认识的命令退出码 2', (t) => {
  const sb = sandbox(t)
  const none = run(sb)
  assert.equal(none.code, 2)
  assert.match(none.out, /用法：node taste\.mjs/)
  assert.equal(run(sb, 'eat').code, 2)
  assert.equal(run(sb, '--help').code, 0)
  assert.match(run(sb, 'log').out, /还没改过口味/)
})

test('bili-whale 1.x：整条拿去搜，去重后数前 6 个，都按最新；show 看装着的版本换说法', (t) => {
  const plan = searchPlan(['养大肥鱼', '养大肥鱼 ', '猫咪', '科技', '动画/模型', 'DSH', '键盘', '红石'], { modern: true })
  assert.deepEqual(plan[0], { pos: 1, item: '养大肥鱼', keyword: '养大肥鱼', order: 'pubdate' })
  assert.equal(plan[1].sameAs, 1)
  assert.equal(plan[6].keyword, '键盘', '重了的不占名额')
  assert.equal(plan[7].scoreOnly, true)
  assert.ok(plan.every((p) => p.order !== 'click'))

  const sb = sandbox(t)
  const dir = path.join(sb.env.DSH_HOME, 'profiles', 'desktop', 'node_modules', 'dsh-bili-whale')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"dsh-bili-whale","version":"1.1.0"}')
  const r = run(sb, 'show')
  assert.match(r.out, /5\. 养大肥鱼 → 搜「养大肥鱼」，按最新/)
  assert.match(r.out, /不爱看：带货、擦边（feed 会按它筛掉标题/)
})
