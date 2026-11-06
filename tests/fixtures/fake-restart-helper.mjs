#!/usr/bin/env node
// 假的 restart-dsh.ps1：桥插件在测试里（DESK_FISH_RESTART_HELPER 指向本文件）起的就是它。
// 把收到的参数和几项环境变量写进 DESK_FISH_RESTART_RECORD 指向的文件，测试读它断言。
import fs from 'node:fs'

const file = process.env.DESK_FISH_RESTART_RECORD
if (file) {
  fs.writeFileSync(file, JSON.stringify({
    argv: process.argv.slice(2),
    electronRunAsNode: process.env.ELECTRON_RUN_AS_NODE ?? null,
    nodeOptions: process.env.NODE_OPTIONS ?? null,
    keep: process.env.DESK_FISH_RESTART_KEEP ?? null,
  }))
}
if (process.env.DESK_FISH_RESTART_EXIT) process.exitCode = Number(process.env.DESK_FISH_RESTART_EXIT)
