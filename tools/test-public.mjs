/**
 * 跑不需要私有素材的测试（CI 和公开检出用）：npm run test:public。
 * 默认全跑，只跳过 tests/private-assets.json 点名的文件和用例；新测试要用私有模型，就得在那里登记，否则这里会失败。
 * 清单里写错或过期的名字直接报错。完整验收仍是还原素材以后的 npm test，见 docs/ASSETS.md。
 */
import { spawnSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PATTERNS = ['tests/**/*.test.mjs', 'apps/widget/test/*.test.mjs',
  'prototypes/lighthouse/*.test.mjs', 'prototypes/lighthouse/activity/*.test.mjs', 'prototypes/lighthouse/motion/**/*.test.mjs']

/** 参数循环生成的用例名里数字是拼上去的，按数字断开后逐段在源码里找。 */
function declared(source, name) {
  return name.split(/\d+/).every((part) => source.includes(part))
}

export function publicPlan({ files, tests }, all, read) {
  const problems = []
  for (const file of [...files, ...Object.keys(tests)]) if (!all.includes(file)) problems.push(`没有这个测试文件：${file}`)
  if (!problems.length) {
    for (const [file, names] of Object.entries(tests)) {
      for (const name of names) if (!declared(read(file), name)) problems.push(`${file} 里没有这一条：${name}`)
    }
  }
  if (problems.length) throw new Error(`tests/private-assets.json 要更新：\n${problems.join('\n')}`)
  const names = Object.values(tests).flat()
  return {
    run: all.filter((file) => !files.includes(file)),
    skip: names.map((name) => `/^${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$/`),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.chdir(fileURLToPath(new URL('..', import.meta.url)))
  const listed = JSON.parse(readFileSync('tests/private-assets.json', 'utf8'))
  const all = [...new Set(PATTERNS.flatMap((pattern) => globSync(pattern)))].map((file) => file.replaceAll('\\', '/')).sort()
  let plan
  try { plan = publicPlan(listed, all, (file) => readFileSync(file, 'utf8')) } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
  console.log(`公开测试：跑 ${plan.run.length} 个文件；需要私有素材而跳过 ${listed.files.length} 个文件和另外 ${plan.skip.length} 条用例`)
  const { status } = spawnSync(process.execPath, ['--test', ...plan.skip.map((p) => `--test-skip-pattern=${p}`), ...plan.run], { stdio: 'inherit' })
  process.exit(status ?? 1)
}
