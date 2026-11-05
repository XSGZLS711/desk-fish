/**
 * 找翻译模块（packages/pdf-translate）的 index.mjs 在哪。
 *
 * - 打包成 .app 后，`scripts/dist.mjs` 已把它复制进 `vendor/pdf-translate/`，优先用这份；
 * - 在仓库里直接 `npm start` 时 vendor/ 不存在，回退到 `../../packages/pdf-translate/`。
 * 两处都没有就返回仓库那条（import 会失败，main.mjs 改用假实现并提示）。
 * 纯函数：存在性判断通过参数注入，方便测试。
 */
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

/** 按优先级排列的候选路径，相对 main.mjs */
export const TRANSLATOR_CANDIDATES = ['./vendor/pdf-translate/index.mjs', '../../packages/pdf-translate/index.mjs']

/**
 * @param {string|URL} baseUrl 通常传 main.mjs 的 `import.meta.url`
 * @param {(absPath: string) => boolean} [exists] 判断文件是否存在，默认 fs.existsSync
 * @returns {URL} 应该 import 的 file: URL
 */
export function resolveTranslatorUrl(baseUrl, exists = fs.existsSync) {
  const candidates = TRANSLATOR_CANDIDATES.map((rel) => new URL(rel, baseUrl))
  return candidates.find((url) => exists(fileURLToPath(url))) ?? candidates[candidates.length - 1]
}
