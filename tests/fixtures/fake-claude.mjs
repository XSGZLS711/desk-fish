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

if (process.env.FAKE_CLAUDE_PROMPT_FILE) fs.writeFileSync(process.env.FAKE_CLAUDE_PROMPT_FILE, prompt)
if (process.env.FAKE_CLAUDE_ARGS_FILE) fs.writeFileSync(process.env.FAKE_CLAUDE_ARGS_FILE, JSON.stringify(args))

const mode = process.env.FAKE_CLAUDE_MODE || 'ok'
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
