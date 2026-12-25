/**
 * windows/install.mjs 的测试。不依赖 Windows：
 * - 每个用例一个临时目录当 --home，跑完就删，不碰真家目录。
 * - DSH_BIN 指向 tests/fixtures/fake-dsh.mjs（假 dsh：记录参数，list 输出 FAKE_DSH_LIST）。
 * - CLAUDE_BIN 指向假 claude，让 doctor 不去找真的 claude。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(HERE, '..')
const INSTALL = path.join(REPO, 'windows', 'install.mjs')
const FAKE_DSH = path.join(HERE, 'fixtures', 'fake-dsh.mjs')
const FAKE_CLAUDE = path.join(HERE, 'fixtures', 'fake-claude.mjs')
const PLUGIN = 'dsh-desk-fish-bridge'
const SNIPPETS = ['persona-claude-task', 'persona-chat-widget', 'persona-dm', 'persona-draw', 'persona-taste', 'persona-recall']
const ORIG_PERSONA = '# 啾啾\n\n原来的 persona。\n'

function sandbox(t, { persona = ORIG_PERSONA, extraEnv = {} } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-install-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const argsFile = path.join(os.tmpdir(), `desk-fish-dsh-args-${process.pid}-${Math.random().toString(16).slice(2)}.log`)
  t.after(() => fs.rmSync(argsFile, { force: true }))
  if (persona !== null) {
    fs.mkdirSync(path.join(home, '.bili-ai'), { recursive: true })
    fs.writeFileSync(path.join(home, '.bili-ai', 'persona.md'), persona)
  }
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (k.startsWith('FAKE_DSH_') || k.startsWith('FAKE_CLAUDE_')) delete env[k]
  delete env.DESK_FISH_HOME; delete env.USERPROFILE
  Object.assign(env, { DSH_BIN: FAKE_DSH, FAKE_DSH_ARGS_FILE: argsFile, CLAUDE_BIN: FAKE_CLAUDE }, extraEnv)
  return {
    home, env,
    bridge: path.join(home, '.dsh', 'plugins', PLUGIN),
    task: path.join(home, '.desk-fish', 'tools', 'claude-task.mjs'),
    persona: path.join(home, '.bili-ai', 'persona.md'),
    dshCalls: () => fs.existsSync(argsFile) ? fs.readFileSync(argsFile, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [],
    backups: () => {
      const dir = path.join(home, '.bili-ai')
      return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^persona\.md\.bak-\d{8}-\d{6}$/.test(f)) : []
    },
    allFiles: () => walk(home),
  }
}
function walk(dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p)); else out.push(path.relative(dir, p))
  }
  return out
}
function run(sb, args = []) {
  const r = spawnSync(process.execPath, [INSTALL, '--home', sb.home, ...args], { encoding: 'utf8', env: sb.env })
  if (r.error) throw r.error
  return { ...r, all: r.stdout + r.stderr }
}
function count(text, needle) { return text.split(needle).length - 1 }
function section(text, name) {
  const m = text.match(new RegExp(`<!-- desk-fish:${name} start -->\\n([\\s\\S]*?)\\n<!-- desk-fish:${name} end -->`))
  return m ? m[1] : null
}
const snippet = (name) => fs.readFileSync(path.join(REPO, 'docs', name + '.md'), 'utf8').replace(/\s+$/, '')

test('完整跑一遍：插件复制 + dsh add、claude-task 复制 + doctor、persona 追加 + 备份、下一步提示', t => {
  const sb = sandbox(t)
  // 目标目录里原有的文件要保留
  fs.mkdirSync(sb.bridge, { recursive: true })
  fs.writeFileSync(path.join(sb.bridge, 'keep-me.txt'), 'x')
  const r = run(sb)
  assert.equal(r.status, 0, r.all)

  // bridge
  for (const f of ['package.json', 'cordis.patch.yml', 'lib/index.js', 'lib/state.js']) {
    assert.equal(fs.readFileSync(path.join(sb.bridge, f), 'utf8'), fs.readFileSync(path.join(REPO, 'windows', PLUGIN, f), 'utf8'), f)
  }
  assert.ok(fs.existsSync(path.join(sb.bridge, 'keep-me.txt')), '目标里原有的文件不该被删')
  assert.deepEqual(sb.dshCalls(), [
    ['plugin', '--profile', 'desktop', 'list'],
    ['plugin', '--profile', 'desktop', 'add', 'link:' + sb.bridge],
  ])
  assert.match(r.stdout, /已加进 desktop profile/)

  // task
  assert.equal(fs.readFileSync(sb.task, 'utf8'), fs.readFileSync(path.join(REPO, 'tools', 'claude-task.mjs'), 'utf8'))
  assert.equal(fs.readFileSync(path.join(sb.home, '.desk-fish', 'tools', 'draw.mjs'), 'utf8'), fs.readFileSync(path.join(REPO, 'tools', 'draw.mjs'), 'utf8'), 'draw.mjs 也要复制过去')
  assert.deepEqual(fs.readFileSync(path.join(sb.home, '.desk-fish', 'tools', 'draw-ref.png')), fs.readFileSync(path.join(REPO, 'docs', 'img', 'classic', 'sprites-v2', 'idle.png')), '形象参考图也要复制过去')
  for (const f of ['taste.mjs', 'recall.mjs', 'backup.mjs']) {
    assert.equal(fs.readFileSync(path.join(sb.home, '.desk-fish', 'tools', f), 'utf8'), fs.readFileSync(path.join(REPO, 'tools', f), 'utf8'), f + ' 也要复制过去')
  }
  assert.match(r.stdout, /\[2\/3\] 鱼的手：claude-task \+ draw \+ taste \+ recall \+ backup/)
  assert.match(r.stdout, /备份她的记忆：node .*backup\.mjs.* pack/)
  assert.match(r.stdout, /doctor：/)
  assert.match(r.stdout, /claude：fake-claude 0\.0\.0/, 'doctor 的输出要原样打印')
  assert.ok(r.stdout.includes(`方案目录：${path.join(sb.home, '.desk-fish', 'plans')}`), 'doctor 应指向 --home 下的 .desk-fish')

  // persona
  const text = fs.readFileSync(sb.persona, 'utf8')
  assert.ok(text.startsWith(ORIG_PERSONA), '原内容要原样保留在前面')
  for (const name of SNIPPETS) {
    assert.equal(count(text, `<!-- desk-fish:${name} start -->`), 1)
    assert.equal(count(text, `<!-- desk-fish:${name} end -->`), 1)
    assert.equal(section(text, name), snippet(name), name + ' 片段内容要和 docs 里一致')
  }
  for (let i = 1; i < SNIPPETS.length; i++) {
    assert.ok(text.indexOf(`desk-fish:${SNIPPETS[i - 1]} start`) < text.indexOf(`desk-fish:${SNIPPETS[i]} start`), '片段按顺序追加')
  }
  const baks = sb.backups()
  assert.equal(baks.length, 1, '应有一份备份')
  assert.equal(fs.readFileSync(path.join(path.dirname(sb.persona), baks[0]), 'utf8'), ORIG_PERSONA, '备份是改之前的内容')

  // 下一步
  assert.match(r.stdout, /下一步：/)
  assert.match(r.stdout, /完全退出 DeepSeek Harness/)
  assert.ok(r.stdout.includes(path.join(sb.home, '.desk-fish', 'bridge.key')))
  assert.match(r.stdout, /X-Desk-Fish-Key/)
  assert.match(r.stdout, /不要经聊天软件/)
})

test('persona 幂等：第二次跑不重复追加、不再备份；改了片段能原地替换并有新备份', t => {
  const sb = sandbox(t)
  assert.equal(run(sb, ['--only', 'persona']).status, 0)
  const first = fs.readFileSync(sb.persona, 'utf8')
  assert.equal(sb.backups().length, 1)

  const again = run(sb, ['--only', 'persona'])
  assert.equal(again.status, 0, again.all)
  assert.equal(fs.readFileSync(sb.persona, 'utf8'), first, '第二次跑内容不变')
  assert.equal(sb.backups().length, 1, '没变就不再备份')
  assert.match(again.stdout, /已是最新/)
  assert.match(again.stdout, /persona\.md 没变/)

  // 手改片段里的内容 + 在片段后面再加一段自己的话，重跑：片段恢复、自己的话保留、多一份备份
  const tampered = first.replace(snippet('persona-chat-widget'), '# 被改过的片段\n乱七八糟') + '\n# 主人自己加的\n别动我\n'
  fs.writeFileSync(sb.persona, tampered)
  // 备份文件名精确到秒，等一秒免得和上一份重名
  const t0 = Date.now(); while (Date.now() - t0 < 1100) { /* 等 */ }
  const third = run(sb, ['--only', 'persona'])
  assert.equal(third.status, 0, third.all)
  assert.match(third.stdout, /persona-chat-widget：原地替换/)
  const text = fs.readFileSync(sb.persona, 'utf8')
  assert.equal(section(text, 'persona-chat-widget'), snippet('persona-chat-widget'))
  assert.equal(count(text, 'desk-fish:persona-chat-widget start'), 1)
  assert.equal(count(text, 'desk-fish:persona-claude-task start'), 1)
  assert.ok(text.endsWith('\n# 主人自己加的\n别动我\n'), '片段之后主人自己写的内容要保留')
  assert.ok(!text.includes('乱七八糟'))
  const baks = sb.backups()
  assert.equal(baks.length, 2, '改动前又备份一份')
  assert.ok(baks.some(b => fs.readFileSync(path.join(path.dirname(sb.persona), b), 'utf8') === tampered), '新备份是改动前的内容')
})

test('旧版装过三段的 persona.md：再跑只追加 dm、taste、recall 三段，旧的三段不重复', t => {
  const old = ['persona-claude-task', 'persona-chat-widget', 'persona-draw']
  const persona = ORIG_PERSONA + '\n' + old.map(n => `<!-- desk-fish:${n} start -->\n${snippet(n)}\n<!-- desk-fish:${n} end -->\n`).join('\n')
  const sb = sandbox(t, { persona })
  const r = run(sb, ['--only', 'persona'])
  assert.equal(r.status, 0, r.all)
  for (const n of old) assert.match(r.stdout, new RegExp(`${n}：已是最新`))
  assert.match(r.stdout, /persona-dm：追加到末尾/)
  assert.match(r.stdout, /persona-taste：追加到末尾/)
  assert.match(r.stdout, /persona-recall：追加到末尾/)
  const text = fs.readFileSync(sb.persona, 'utf8')
  assert.ok(text.startsWith(persona), '原来的内容（含旧的三段）原样在前面')
  for (const n of SNIPPETS) assert.equal(count(text, `<!-- desk-fish:${n} start -->`), 1, n)
  assert.equal(section(text, 'persona-taste'), snippet('persona-taste'))
  assert.equal(section(text, 'persona-recall'), snippet('persona-recall'))
  assert.equal(run(sb, ['--only', 'persona']).stdout.includes('persona.md 没变'), true, '再跑一次就不动了')
})

test('persona.md 用 CRLF 时片段也用 CRLF', t => {
  const sb = sandbox(t, { persona: '# 啾啾\r\n\r\n旧的。\r\n' })
  assert.equal(run(sb, ['--only', 'persona']).status, 0)
  const text = fs.readFileSync(sb.persona, 'utf8')
  assert.ok(!/[^\r]\n/.test(text), '不该混进裸的 \\n')
  assert.ok(text.includes('<!-- desk-fish:persona-claude-task start -->\r\n# 老大让我研究、装、部署项目时\r\n'))
})

test('persona.md 不存在：非零退出，不新建文件', t => {
  const sb = sandbox(t, { persona: null })
  const r = run(sb, ['--only', 'persona'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /找不到 .*persona\.md/)
  assert.ok(!fs.existsSync(sb.persona))
  assert.ok(!fs.existsSync(path.join(sb.home, '.bili-ai')), '连 .bili-ai 目录都不该建')
})

test('--dry-run：只打印，不写任何文件、不跑 dsh', t => {
  const sb = sandbox(t)
  const before = sb.allFiles()
  const r = run(sb, ['--dry-run'])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(sb.allFiles(), before, '目录里的文件不该有变化')
  assert.equal(fs.readFileSync(sb.persona, 'utf8'), ORIG_PERSONA)
  assert.deepEqual(sb.dshCalls(), [], '演练不该调用 dsh')
  assert.match(r.stdout, /演练/)
  assert.match(r.stdout, /\[演练\] 复制 .*dsh-desk-fish-bridge/)
  assert.match(r.stdout, /\[演练\] persona-claude-task：追加到末尾/)
  assert.match(r.stdout, /\[演练\] persona-recall：追加到末尾/)
  assert.match(r.stdout, /\[演练\] 复制 .*taste\.mjs → /)
  assert.match(r.stdout, /\[演练\] 备份 → /)
  assert.match(r.stdout, /下一步：/)
})

test('--only task：只装 claude-task', t => {
  const sb = sandbox(t)
  const r = run(sb, ['--only', 'task'])
  assert.equal(r.status, 0, r.all)
  assert.ok(fs.existsSync(sb.task))
  assert.ok(!fs.existsSync(sb.bridge))
  assert.equal(fs.readFileSync(sb.persona, 'utf8'), ORIG_PERSONA)
  assert.deepEqual(sb.dshCalls(), [])
  assert.match(r.stdout, /步骤：task\n/)
})

test('--skip persona：装桥和 claude-task，persona 不动', t => {
  const sb = sandbox(t)
  const r = run(sb, ['--skip', 'persona'])
  assert.equal(r.status, 0, r.all)
  assert.ok(fs.existsSync(path.join(sb.bridge, 'package.json')))
  assert.ok(fs.existsSync(sb.task))
  assert.equal(fs.readFileSync(sb.persona, 'utf8'), ORIG_PERSONA)
  assert.equal(sb.backups().length, 0)
  assert.match(r.stdout, /步骤：bridge → task\n/)
})

test('--only 写错名字、或三步都被排除：报错退出', t => {
  const sb = sandbox(t)
  const bad = run(sb, ['--only', 'widget'])
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /不认识「widget」/)
  const none = run(sb, ['--only', 'task', '--skip', 'task'])
  assert.equal(none.status, 1)
  assert.match(none.stderr, /没有要做的步骤/)
  assert.ok(!fs.existsSync(sb.task))
})

test('desktop profile 已有插件时跳过 add', t => {
  const sb = sandbox(t, { extraEnv: { FAKE_DSH_LIST: `dsh-remote-url\n${PLUGIN}\n` } })
  const r = run(sb, ['--only', 'bridge'])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(sb.dshCalls(), [['plugin', '--profile', 'desktop', 'list']])
  assert.match(r.stdout, /已有 dsh-desk-fish-bridge，不用再 add/)
  assert.ok(fs.existsSync(path.join(sb.bridge, 'lib', 'index.js')), '已装过也要覆盖拷贝')
})

test('找不到 dsh：插件照样复制，打印手动命令并非零退出', t => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-empty-path-'))
  t.after(() => fs.rmSync(emptyDir, { recursive: true, force: true }))
  const sb = sandbox(t, { extraEnv: { DSH_BIN: '', PATH: emptyDir, LOCALAPPDATA: emptyDir } })
  const r = run(sb, ['--only', 'bridge'])
  assert.equal(r.status, 1)
  assert.ok(fs.existsSync(path.join(sb.bridge, 'package.json')))
  assert.match(r.stdout, /找不到 dsh CLI/)
  assert.ok(r.stdout.includes(`dsh plugin --profile desktop add "link:${sb.bridge}"`) || r.stdout.includes(`dsh plugin --profile desktop add link:${sb.bridge}`))
  assert.match(r.stdout, /下一步：/, '就算失败也要打印下一步')
})

test('dsh add 失败：打印手动命令并非零退出', t => {
  const sb = sandbox(t, { extraEnv: { FAKE_DSH_FAIL: '1' } })
  const r = run(sb, ['--only', 'bridge'])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /dsh add 失败/)
  assert.match(r.stdout, /请手动跑：dsh plugin --profile desktop add/)
})

test('bridge.key 已存在：提示路径但不打印内容', t => {
  const sb = sandbox(t)
  fs.mkdirSync(path.join(sb.home, '.desk-fish'), { recursive: true })
  fs.writeFileSync(path.join(sb.home, '.desk-fish', 'bridge.key'), 'SECRET-KEY-VALUE-9f8e7d\n')
  const r = run(sb, ['--only', 'task'])
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /现在已经存在，内容不在这里显示/)
  assert.ok(!r.all.includes('SECRET-KEY-VALUE-9f8e7d'), 'key 的内容不能出现在终端')
})

test('没有 --home 时用 USERPROFILE', t => {
  const sb = sandbox(t)
  const env = { ...sb.env, USERPROFILE: sb.home }
  const r = spawnSync(process.execPath, [INSTALL, '--only', 'task', '--dry-run'], { encoding: 'utf8', env })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.ok(r.stdout.includes(`用户目录：${sb.home}`))
})

test('quoteForShell：.cmd 路径里有空格时加引号（DSH 装在 "DeepSeek Harness" 目录）', async () => {
  const { quoteForShell } = await import('../windows/install.mjs')
  assert.equal(quoteForShell('C:\\Users\\x\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\runtime\\cli\\bin\\dsh.cmd'), '"C:\\Users\\x\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\runtime\\cli\\bin\\dsh.cmd"')
  assert.equal(quoteForShell('plugin'), 'plugin')
  assert.equal(quoteForShell('link:C:\\Users\\x\\.dsh\\plugins\\dsh-desk-fish-bridge'), 'link:C:\\Users\\x\\.dsh\\plugins\\dsh-desk-fish-bridge')
  assert.equal(quoteForShell('"already quoted path"'), '"already quoted path"')
})

test('不认识的参数：报错退出、什么都不做（--dry 不会被当成真装）', t => {
  const sb = sandbox(t)
  const r = run(sb, ['--dry'])
  assert.equal(r.status, 2)
  assert.match(r.stderr, /不认识的参数「--dry」（演练是 --dry-run）/)
  assert.equal(sb.dshCalls().length, 0)
  assert.ok(!fs.existsSync(sb.task))
  assert.ok(!fs.existsSync(sb.bridge))
  assert.equal(sb.backups().length, 0)
  assert.equal(fs.readFileSync(sb.persona, 'utf8'), ORIG_PERSONA)
  const typo = run(sb, ['--only', 'task', '--force'])
  assert.equal(typo.status, 2)
  assert.match(typo.stderr, /不认识的参数「--force」/)
  assert.ok(!fs.existsSync(sb.task))
})

test('要跟值的参数没给值：报错退出', t => {
  const sb = sandbox(t)
  const r = run(sb, ['--only'])
  assert.equal(r.status, 2)
  assert.match(r.stderr, /--only 后面要跟一个值/)
  const r2 = run(sb, ['--skip', '--dry-run'])
  assert.equal(r2.status, 2)
  assert.match(r2.stderr, /--skip 后面要跟一个值/)
  assert.equal(sb.backups().length, 0)
})
