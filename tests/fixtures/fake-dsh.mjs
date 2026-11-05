#!/usr/bin/env node
/**
 * 假的 dsh CLI —— 只给 tests/windows-install.test.mjs 用。
 * 把收到的参数（JSON 数组）追加一行到 FAKE_DSH_ARGS_FILE；
 * `plugin ... list` 时输出 FAKE_DSH_LIST（默认空）；FAKE_DSH_FAIL=1 时所有命令退出码 1。
 */
import fs from 'node:fs'
const args = process.argv.slice(2)
if (process.env.FAKE_DSH_ARGS_FILE) fs.appendFileSync(process.env.FAKE_DSH_ARGS_FILE, JSON.stringify(args) + '\n')
if (process.env.FAKE_DSH_FAIL === '1') { console.error('fake dsh: 故意失败'); process.exit(1) }
if (args.includes('list')) process.stdout.write((process.env.FAKE_DSH_LIST || '') + '\n')
else if (args.includes('add')) console.log('added ' + args[args.length - 1])
