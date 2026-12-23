// 镜头差不到百分之几毫米就直接到位，不再无限逼近（camera.mjs）。和一直逼近的旧机位比，差在这以内算一样。
import assert from 'node:assert/strict'
export function near(actual,expected,within=3e-5) {
  assert.equal(actual.length,expected.length)
  for(const [i,v] of actual.entries())assert.ok(Math.abs(v-expected[i])<within,`第 ${i} 项是 ${v}，旧机位是 ${expected[i]}`)
}
