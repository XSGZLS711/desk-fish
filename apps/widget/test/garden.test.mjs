// 菜地的纯规则。用固定的本机日期和显式毫秒，不用定时器、天气服务或真实存档。
import test from 'node:test'
import assert from 'node:assert/strict'
import { CROPS, HOUR, WATER_MS, normalizeGarden, settle, gardenAction, rainOnGarden, bedInfo, gardenNews } from '../lib/garden.mjs'

const start = new Date(2026, 11, 28, 9).getTime()
const at = h => start + h * HOUR
const blank = () => normalizeGarden(null, start)
const act = (s, type, h, index = 0, extra) => {
  const next = gardenAction(s, { type, index, ...extra }, at(h))
  assert.ok(next, type + ' 应当成功')
  return next
}
const plant = (crop, index = 0, s = blank()) => act(s, 'plant', 0, index, { crop })

test('三个菜箱、七种时长、初种干土，种子、菜苗、半大、成熟在同一把钟上', () => {
  assert.equal(blank().beds.length, 3)
  assert.deepEqual(Object.values(CROPS).map(c => [c.name, c.hours]), [
    ['白萝卜', 4], ['卷心菜', 8], ['胡萝卜', 8], ['草莓', 16], ['番茄', 24], ['玉米', 36], ['南瓜', 48],
  ])
  assert.equal(WATER_MS, 43_200_000)
  for (const [id, { hours }] of Object.entries(CROPS)) {
    let state = settle(plant(id), at(72))
    assert.equal(state.beds[0].grown, 0)
    assert.equal(bedInfo(state.beds[0], state.at).wet, false)
    for (let i = 0; i < hours; i += 12) state = act(state, 'water', 72 + i)
    assert.equal(gardenAction(state, { type: 'harvest', index: 0 }, at(72 + hours) - 1), null)
    assert.equal(act(state, 'harvest', 72 + hours).harvest[id].count, 1)
  }
  const seed = act(plant('daikon'), 'water', 0)
  assert.deepEqual([0, 1, 2, 4].map(h => bedInfo(settle(seed, at(h)).beds[0], at(h)).stage),
    ['seed', 'seedling', 'growing', 'ripe'])
})

test('三天一次跳与逐分钟跳完全相同，干了停长，隔一年再浇也从原处继续', () => {
  const dry = plant('tomato', 2, plant('pumpkin', 1, plant('carrot')))
  const wet = act(act(dry, 'water', 0), 'water', 3, 1)
  const copy = structuredClone(wet)
  let stepped = wet
  for (let i = 1; i <= 3 * 24 * 60; i++) stepped = settle(stepped, start + i * 60_000)
  assert.deepEqual(settle(wet, at(72)), stepped)
  assert.deepEqual(wet, copy, '不改输入')
  assert.deepEqual(stepped.beds.map(b => [b.crop, b.grown / HOUR, b.wetUntil]),
    [['carrot', 8, 0], ['pumpkin', 12, 0], ['tomato', 0, 0]])
  const later = act(stepped, 'water', 8760, 1)
  assert.equal(bedInfo(later.beds[1], later.at).wet, true)
  assert.equal(settle(later, at(8762)).beds[1].grown, 14 * HOUR)
  assert.deepEqual(later.harvest, blank().harvest)
})

test('电脑回拨再追上不损失也不重复计时，重开及干掉以后也不复活旧水', () => {
  const wet = act(plant('corn'), 'water', 0)
  const before = settle(wet, at(7))
  const back = settle(JSON.parse(JSON.stringify(before)), at(-48))
  assert.deepEqual(back, before)
  assert.deepEqual(settle(back, at(7)), before)
  assert.deepEqual(settle(back, at(8)), settle(wet, at(8)))
  const dry = settle(back, at(36))
  assert.deepEqual(settle(dry, at(1)), dry)
  const again = act(dry, 'water', 1)
  assert.equal(settle(again, at(36)).beds[0].grown, 12 * HOUR)
  assert.equal(settle(again, at(37)).beds[0].grown, 13 * HOUR)
})

test('只在观测到雨以后湿三箱，续雨延长不叠加，不追补停机期间未知天气', () => {
  const s = plant('pumpkin', 1, plant('tomato'))
  const first = rainOnGarden(s, at(72))
  assert.deepEqual(first.beds.map(b => [b.grown, b.wetUntil]), Array(3).fill([0, at(84)]))
  const last = rainOnGarden(first, at(78))
  assert.deepEqual(last.beds.map(b => b.wetUntil), Array(3).fill(at(90)))
  assert.equal(settle(last, at(104)).beds[1].grown, 18 * HOUR)
  assert.equal(act(last, 'plant', 80, 2, { crop: 'daikon' }).beds[2].wetUntil, 0)
})

test('草莓和番茄每次再等八小时，留下余水和首次收成日，其余收空', () => {
  for (const [crop, hours] of [['strawberry', 16], ['tomato', 24]]) {
    const ready = rainOnGarden(rainOnGarden(plant(crop), at(0)), at(12))
    const told = gardenNews(settle(ready, at(hours)))
    const next = act(told.state, 'harvest', hours)
    assert.equal(next.beds[0].crop, crop)
    assert.equal(next.beds[0].announced, false)
    assert.equal(next.beds[0].grown, (hours - 8) * HOUR)
    assert.equal(bedInfo(next.beds[0], next.at).wet, crop === 'strawberry')
    const again = crop === 'tomato' ? act(next, 'water', hours) : next
    assert.equal(gardenAction(again, { type: 'harvest', index: 0 }, at(hours + 8) - 1), null)
    assert.ok(gardenNews(settle(again, at(hours + 8)))?.text.includes(CROPS[crop].name))
    assert.deepEqual(act(again, 'harvest', 60).harvest[crop], { count: 2, firstDay: '2026-12-29' })
  }
  const picked = act(act(plant('daikon'), 'water', 0), 'harvest', 4)
  assert.deepEqual(picked.beds[0], blank().beds[0])
  assert.deepEqual(picked.harvest.daikon, { count: 1, firstDay: '2026-12-28' })
  assert.equal(gardenAction(picked, { type: 'harvest', index: 0 }, at(4)), null)
})

test('拒绝非法箱号、未知品种、附带状态、重复点击、未熟采收及没有确认的铲除', () => {
  const seed = plant('carrot')
  for (const a of [null, false, [], {}, 'plant', blank(), { type: 'rain', index: 0 },
    ...['__proto__', 'constructor', 'onion', ['tomato'], 1, null].map(crop => ({ type: 'plant', index: 1, crop })),
    ...[-1, .5, 3, '1', NaN, null].map(index => ({ type: 'plant', index, crop: 'tomato' })),
    { type: 'plant', index: 0, crop: 'tomato' }, { type: 'harvest', index: 0 },
    { type: 'water', index: 1 }, { type: 'water', index: 0, state: seed }, { type: 'clear', index: 0 },
    { type: 'clear', index: 0, confirm: 'tomato' }, { type: 'clear', index: 1, confirm: null },
  ]) assert.equal(gardenAction(seed, a, start), null)
  const wet = act(seed, 'water', 0)
  for (const h of [0, 1, 8, 12]) assert.equal(gardenAction(wet, { type: 'water', index: 0 }, at(h)), null)
  assert.deepEqual(act(wet, 'clear', 1, 0, { confirm: 'carrot' }).beds[0], blank().beds[0])
})

test('坏数据、老版本、半份总账只保留合法内容，不能靠过长的湿润期多长', () => {
  for (const raw of [undefined, false, 1, '菜地', [], { at: -1, harvest: null, beds: [null, {}, 1, 4] }])
    assert.deepEqual(normalizeGarden(raw, start), blank())
  const s = normalizeGarden({
    version: 0, at: start, beds: [{ crop: 'corn', grown: -1, wetUntil: at(2000), announced: true },
      { crop: 'carrot', grown: 99 * HOUR }, { crop: 'toString', grown: 8 }, {}],
    harvest: { corn: { count: -3 }, daikon: { count: 2, firstDay: '2026-02-30' }, melon: { count: 5 } },
  })
  assert.equal(s.version, 1)
  assert.deepEqual(s.beds[0], { crop: 'corn', grown: 0, wetUntil: at(12), announced: false })
  assert.equal(s.beds[1].grown, 8 * HOUR)
  assert.deepEqual(s.beds[2], blank().beds[2])
  assert.equal(Object.keys(s.harvest).length, 7)
  assert.deepEqual(s.harvest.daikon, { count: 2, firstDay: null })
  assert.deepEqual(normalizeGarden(s), s)
})
