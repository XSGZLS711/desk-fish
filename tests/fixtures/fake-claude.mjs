#!/usr/bin/env node
/**
 * 假的 claude —— 只给 tests/ 用，不联网、不花钱。
 *
 * 行为照着 Claude Code 的 `claude -p --output-format json`：忽略命令行参数（只认 --version），
 * 把 stdin 读完当作 prompt，然后往 stdout 吐一个 result 对象：
 *   {"type":"result","is_error":false,"result":"<含方案 JSON 的文本>","total_cost_usd":0.01,"num_turns":1}
 *
 * 用环境变量控制：
 *   FAKE_CLAUDE_MODE         ok（默认）| error（is_error:true）| badjson（result 里没有 JSON）
 *                            | garbage（stdout 不是 JSON）| crash（退出码 2，stdout 为空）
 *   FAKE_CLAUDE_PLAN_FILE    用这个文件的内容当方案 JSON（默认用下面内置的）
 *   FAKE_CLAUDE_PROMPT_FILE  把收到的 prompt 原样写到这里，测试用来检查 prompt
 *   FAKE_CLAUDE_ARGS_FILE    把收到的参数（JSON 数组）写到这里
 *   FAKE_CLAUDE_CALLS_FILE   每次调用追加一行 JSON：{ stage, args, cwd, prompt, env: { scrub, token } }（一次 research 可能调两次）
 *
 * 按 prompt 认是哪一步（claude-task 的三种 prompt 输出格式不一样）：
 *   stage1  调研（默认）：吐方案 JSON
 *   deep    读仓库写部署方案（prompt 里有 "deploys"）：吐 FAKE_CLAUDE_DEEP_FILE 的内容，默认按目录名给一份能部署的方案；
 *           FAKE_CLAUDE_DEEP_MODE=badjson 时不给 JSON
 *   deploy  照方案部署（prompt 里有 "needs_from_owner"）：在 cwd 写 desk-fish-start.sh（起一个监听
 *           FAKE_CLAUDE_DEPLOY_PORT 的小 http 服务，并把自己的环境变量写到 cwd/service-env.json），吐结果 JSON；
 *           FAKE_CLAUDE_DEPLOY_MODE=fail 时 ok:false
 *   FAKE_CLAUDE_MODE=notloggedin：任何一步都回 "Not logged in"
 */
import fs from 'node:fs'

const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('fake-claude 0.0.0')
  process.exit(0)
}

const DEFAULT_PLAN = {
  projects: [
    {
      name: 'fake-skill',
      repo: 'https://github.com/fake-owner/fake-skill',
      kind: 'skill',
      summary: '一个假的 skill 仓库',
      recommend: true,
      reason: '测试用',
      install: { target: 'claude-code', steps: ['git clone --depth 1 https://github.com/fake-owner/fake-skill'] },
      risk: { last_update: '2026-11-01', stars: 1, needs_secrets: false, touches: ['~/.claude/skills/fake-skill'] },
    },
    {
      name: 'fake-mcp',
      repo: 'https://github.com/fake-owner/fake-mcp',
      kind: 'mcp',
      summary: '一个假的 MCP server',
      recommend: true,
      reason: '测试用',
      install: { target: 'claude-code', steps: ['claude mcp add fake-mcp -- npx fake-mcp'] },
      risk: { last_update: 'unknown', stars: 0, needs_secrets: true, touches: [] },
    },
    {
      name: 'fake-app',
      repo: 'https://github.com/fake-owner/fake-app',
      kind: 'app',
      summary: '一个普通应用',
      recommend: false,
      reason: '装不进 Claude Code',
      install: { target: 'claude-code', steps: [] },
      risk: {},
    },
  ],
  summary_for_owner: '三个项目里两个值得装，第三个是普通应用。',
}

let prompt = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) prompt += chunk

const stage = prompt.includes('"needs_from_owner"') ? 'deploy' : prompt.includes('"deploys"') ? 'deep' : 'stage1'
if (stage === 'stage1') {
  if (process.env.FAKE_CLAUDE_PROMPT_FILE) fs.writeFileSync(process.env.FAKE_CLAUDE_PROMPT_FILE, prompt)
  if (process.env.FAKE_CLAUDE_ARGS_FILE) fs.writeFileSync(process.env.FAKE_CLAUDE_ARGS_FILE, JSON.stringify(args))
}
if (process.env.FAKE_CLAUDE_CALLS_FILE) {
  const env = { scrub: process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB ?? null, token: process.env.CLAUDE_CODE_OAUTH_TOKEN ?? null }
  fs.appendFileSync(process.env.FAKE_CLAUDE_CALLS_FILE, JSON.stringify({ stage, args, cwd: process.cwd(), prompt, env }) + '\n')
}

const mode = process.env.FAKE_CLAUDE_MODE || 'ok'
const reply = (result, extra = {}) => {
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1234, num_turns: 3, total_cost_usd: 0.02, session_id: 'fake-session', result, ...extra }) + '\n')
  process.exit(0)
}
if (mode === 'notloggedin') reply('Not logged in · Please run /login', { is_error: true })

if (stage === 'deep') {
  if (process.env.FAKE_CLAUDE_DEEP_MODE === 'badjson') reply('代码太多，看不完。')
  const dirs = fs.readdirSync(process.cwd(), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
  const deep = process.env.FAKE_CLAUDE_DEEP_FILE
    ? JSON.parse(fs.readFileSync(process.env.FAKE_CLAUDE_DEEP_FILE, 'utf8'))
    : { deploys: dirs.map(name => ({
      name, feasible: true, kind: 'service', runtime: 'node 22', steps: ['npm install', 'npm start'], start: 'npm start',
      port: 7860, url: 'http://127.0.0.1:7860', verify: 'curl 一下首页', needs_secrets: [{ name: 'OPENAI_API_KEY', why: '调模型' }],
      disk_mb: 300, minutes: 5, risks: ['会开端口'], usage: '浏览器打开那个地址就能用', ignored: 'x',
    })) }
  reply('读完了：\n```json\n' + JSON.stringify(deep) + '\n```')
}

if (stage === 'deploy') {
  if (process.env.FAKE_CLAUDE_DEPLOY_MODE === 'fail') reply(JSON.stringify({ ok: false, error: 'pip install 报错：找不到 torch' }))
  const port = Number(process.env.FAKE_CLAUDE_DEPLOY_PORT || 0)
  const server = `const fs=require('fs');fs.writeFileSync('service-env.json',JSON.stringify(process.env));require('http').createServer((q,s)=>s.end('ok')).listen(${port},'127.0.0.1')`
  fs.writeFileSync('desk-fish-start.sh', `#!/bin/sh\nexec "${process.execPath}" -e "${server.replace(/"/g, '\\"')}"\n`)
  reply(JSON.stringify({
    ok: true, kind: 'service', start: 'sh desk-fish-start.sh', port, url: `http://127.0.0.1:${port}`,
    verified: '起来后 curl 了一下，回 ok', usage: '浏览器打开就能用', needs_from_owner: [{ name: 'OPENAI_API_KEY', why: '填进 .env' }], notes: '',
  }))
}
const plan = process.env.FAKE_CLAUDE_PLAN_FILE
  ? JSON.parse(fs.readFileSync(process.env.FAKE_CLAUDE_PLAN_FILE, 'utf8'))
  : DEFAULT_PLAN

if (mode === 'crash') {
  console.error('fake-claude: 模拟崩溃')
  process.exit(2)
}
if (mode === 'garbage') {
  process.stdout.write('这不是 JSON\n')
  process.exit(0)
}

const out = { type: 'result', subtype: 'success', is_error: false, duration_ms: 1234, num_turns: 1, total_cost_usd: 0.01, session_id: 'fake-session' }
if (mode === 'error') {
  out.is_error = true
  out.result = '模拟的失败：预算用完了'
} else if (mode === 'badjson') {
  out.result = '我想了很久，但是没有结论。'
} else {
  // 真的 Claude 常会在 JSON 前后加几句话、再用围栏包起来；这里故意照做，考验 extractJson。
  out.result = '调研完了，方案如下：\n```json\n' + JSON.stringify(plan, null, 2) + '\n```\n'
}
process.stdout.write(JSON.stringify(out) + '\n')
