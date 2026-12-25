#!/usr/bin/env node
/**
 * 假的 tailscale —— 只给 tests/ 用，不联网。
 * 把收到的参数一行 JSON 追加到 $FAKE_TAILSCALE_LOG，`file cp` 时打印一句，退出码取 $FAKE_TAILSCALE_EXIT（默认 0）。
 * backup.mjs 看到 TAILSCALE_BIN 以 .mjs 结尾会用当前 node 跑它。
 */
import fs from 'node:fs'

const args = process.argv.slice(2)
if (process.env.FAKE_TAILSCALE_LOG) fs.appendFileSync(process.env.FAKE_TAILSCALE_LOG, JSON.stringify(args) + '\n')
if (args[0] === 'file' && args[1] === 'cp') console.log(`fake tailscale: ${args[2]} → ${args[3]}`)
else if (args[0] === 'version') console.log('1.0.0-fake')
process.exit(Number(process.env.FAKE_TAILSCALE_EXIT || 0))
