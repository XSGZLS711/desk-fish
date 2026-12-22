// 公开测试的筛选：只跳过点名的，清单过期要报错。
import test from 'node:test'
import assert from 'node:assert/strict'
import { publicPlan } from '../tools/test-public.mjs'

const sources = { 'a.test.mjs': "test('甲（1/2）', f)", 'b.test.mjs': "test('宽 ' + w + ' 点选', f)", 'c.test.mjs': '' }
const all = Object.keys(sources)
const plan = (list) => publicPlan(list, all, (file) => sources[file])

test('没点名的文件都跑，点名的用例按整名匹配', () => {
  const { run, skip } = plan({ files: ['c.test.mjs'], tests: { 'a.test.mjs': ['甲（1/2）'], 'b.test.mjs': ['宽 360 点选'] } })
  assert.deepEqual(run, ['a.test.mjs', 'b.test.mjs'])
  const patterns = skip.map((s) => new RegExp(s.slice(1, -1)))
  assert.ok(patterns[0].test('甲（1/2）'))
  assert.ok(!patterns[0].test('甲（1/2）之二'))
  assert.ok(patterns[1].test('宽 360 点选'))
})

test('清单里的文件或用例已经不在了就报错', () => {
  assert.throws(() => plan({ files: ['gone.test.mjs'], tests: {} }), /没有这个测试文件：gone/)
  assert.throws(() => plan({ files: [], tests: { 'a.test.mjs': ['改名前'] } }), /没有这一条：改名前/)
})
