/**
 * lib/translator-path.mjs 的测试：给定哪些路径存在，resolveTranslatorUrl 该返回哪个 URL。纯逻辑，不需要 Electron。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { resolveTranslatorUrl, TRANSLATOR_CANDIDATES } from '../lib/translator-path.mjs'

const MAIN_URL = 'file:///Users/lucian/Applications/%E5%95%BE%E5%95%BE.app/Contents/Resources/app/main.mjs'
const VENDOR = fileURLToPath(new URL('./vendor/pdf-translate/index.mjs', MAIN_URL))
const REPO = fileURLToPath(new URL('../../packages/pdf-translate/index.mjs', MAIN_URL))

const existsAmong = (...present) => (p) => present.includes(p)

test('候选顺序：先 vendor/，再仓库里的 packages/', () => {
  assert.deepEqual(TRANSLATOR_CANDIDATES, ['./vendor/pdf-translate/index.mjs', '../../packages/pdf-translate/index.mjs'])
})

test('打包后：vendor/ 存在就用 vendor/，哪怕仓库那份也在', () => {
  assert.equal(resolveTranslatorUrl(MAIN_URL, existsAmong(VENDOR, REPO)).href, new URL('./vendor/pdf-translate/index.mjs', MAIN_URL).href)
  assert.equal(resolveTranslatorUrl(MAIN_URL, existsAmong(VENDOR)).href, new URL('./vendor/pdf-translate/index.mjs', MAIN_URL).href)
})

test('仓库里跑：没有 vendor/ 就回退到 ../../packages/pdf-translate', () => {
  assert.equal(resolveTranslatorUrl(MAIN_URL, existsAmong(REPO)).href, new URL('../../packages/pdf-translate/index.mjs', MAIN_URL).href)
})

test('两处都没有：返回仓库那条（让 import 失败、主进程改用假实现）', () => {
  assert.equal(resolveTranslatorUrl(MAIN_URL, () => false).href, new URL('../../packages/pdf-translate/index.mjs', MAIN_URL).href)
})

test('exists 收到的是绝对文件路径（不是 URL），且返回值是 URL 对象', () => {
  const seen = []
  const result = resolveTranslatorUrl(MAIN_URL, (p) => { seen.push(p); return false })
  assert.deepEqual(seen, [VENDOR, REPO])
  assert.ok(result instanceof URL)
  assert.equal(result.protocol, 'file:')
  assert.ok(VENDOR.includes('/Contents/Resources/app/vendor/pdf-translate/index.mjs'))
})

test('也接受 URL 对象作为 baseUrl', () => {
  assert.equal(resolveTranslatorUrl(new URL(MAIN_URL), existsAmong(VENDOR)).href, new URL('./vendor/pdf-translate/index.mjs', MAIN_URL).href)
})
