// 调手势的页面。人物、动作和上色都用桌面版的代码，这里只加取景和滑块。
import {
  Mesh, MeshBasicMaterial, OrthographicCamera, Quaternion, Scene, SphereGeometry, Vector3, WebGLRenderer,
} from '../../../../../apps/widget/spike3d/vendor/three.module.js'
import { GLTFLoader } from '../../../../../apps/widget/spike3d/vendor/GLTFLoader.js'
import { seconds } from '../../../../../apps/widget/desktop3d/idle.mjs'
import { lightDesk } from '../../../../../apps/widget/desktop3d/lighting.mjs'
import { player } from '../../../../../apps/widget/desktop3d/player.mjs'
import { paintPortrait } from '../../../../../apps/widget/desktop3d/portrait.mjs'
import { seated } from '../../../../../apps/widget/desktop3d/pose.mjs'
import { isDemo, isSmall, previews } from '../../../../../apps/widget/desktop3d/routine.mjs'
import { Hand, rigHands, shape, tune } from '../../../../../apps/widget/hands/rig.mjs'
import { shapes } from '../../../../../apps/widget/hands/shapes.mjs'

// 手势的中文名。表里新加的手势没写名字时直接显示英文名。
const groups = {
  空着手: {
    relaxed: '放松垂着', rest: '站着垂在身侧', clasp: '站着低低叠在身前', flat: '伸平', fist: '握拳', spread: '张开', foldOver: '叠手，上面那只', foldUnder: '叠手，下面那只',
    pinch: '捏裙边', cover: '掩嘴', rub: '揉眼', visor: '手搭在额前', cheek: '托腮', offer: '摊开手掌', wave: '挥手', comb: '梳头发',
    lap: '搭在膝上', press: '指尖点着桌面',
  },
  拿着东西: {
    tablet: '握平板', swipe: '划屏幕', phone: '握手机', phoneType: '握着手机打字', phoneTap: '拇指点手机', keys: '搭在键盘上',
    keyTap: '按键', trackpad: '摸触控板', hug: '抱鲸鱼', pen: '握笔', letGo: '松开笔', paper: '夹着纸读', paperShow: '举起画给人看',
    paperTurn: '翻过纸面',
  },
  灯塔画室: {
    handset: '握手机', handsetType: '握着手机打字', handsetTap: '拇指点手机', letter: '举起稿纸给人看', pet: '摸鲸鱼', quilt: '捏被边',
    drape: '搭在被子上', scoop: '托起绘本', cradle: '绘本放在膝上', page: '搭在书页上', leaf: '翻书页',
  },
}
const names = Object.assign({}, ...Object.values(groups))
const fingers = { Index: '食指', Middle: '中指', Ring: '无名指', Little: '小指', Thumb: '拇指' }
const four = ['Index', 'Middle', 'Ring', 'Little']
// 表里每根手指的五个数，依次是这些。末节可以不写，自动跟着中节。
const angles = [
  { label: '根节弯', joint: 1, range: [-28, 92] },
  { label: '中节弯', joint: 2, range: [-6, 108] },
  { label: '侧着张开', joint: 1, range: [-24, 24] },
  { label: '末节弯', joint: 3, range: [-22, 82] },
  { label: '绕手指转', joint: 1, range: [-40, 40] },
]
const order = [0, 1, 3, 2, 4]

const $ = id => document.getElementById(id)
const say = text => { $('said').textContent = text }
const saved = structuredClone(shapes), draft = structuredClone(shapes)
const changed = name => JSON.stringify(saved[name]) !== JSON.stringify(draft[name])
// 末节没写时，滑块停在它自动跟到的角度上。
const angle = (finger, k) => draft[gesture][finger][k] ?? (k === 3 ? shape(draft[gesture])[Object.keys(fingers).indexOf(finger) * 5 + 2] : 0)

let gesture = 'rest', finger = 'four', touching = 0
let action = 'idle', time = 0, playing = false, show
const look = { on: 'L', yaw: 0, pitch: 0, half: .62 }

// 记下这一帧两只手各用了哪些手势、各占多少。只在这个页面里记，正式版没有这段。
let newcomers = []
for (const method of ['set', 'toward']) {
  const plain = Hand.prototype[method]
  Hand.prototype[method] = function (to, weight = 1, options) {
    newcomers?.includes(this) === false && newcomers.push(this)
    const source = typeof to === 'string' ? [[to, 1]] : to.used ?? []
    if (weight > 0) {
      const rest = method === 'set' ? 0 : options?.only ? 1 : 1 - weight
      this.used = [...(this.used ?? []).map(([name, w]) => [name, w * rest]), ...source.map(([name, w]) => [name, w * weight])]
        .filter(([, w]) => w > .02)
    }
    return plain.call(this, to, weight, options)
  }
}

const canvas = document.querySelector('canvas')
const three = new WebGLRenderer({ canvas, alpha: true, antialias: true })
three.localClippingEnabled = true
three.setClearColor(0, 0)
const scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, .1, 50)
const models = new URL('../../', import.meta.url), loader = new GLTFLoader()
const load = path => loader.loadAsync(new URL(path, models).href)
say('正在打开模型…')
const [model, phone, laptop] = await Promise.all(['standing/jiujiu-h35.glb', 'props/phone.glb', 'props/laptop.glb'].map(load))
  .catch(error => { say('模型打不开。先按 docs/ASSETS.md 还原私有素材，再刷新。'); throw error })
scene.add(model.scene)
const bones = {}
let skeleton
model.scene.traverse(o => { if (o.isBone) bones[o.name] = o; skeleton ??= o.skeleton })
const plain = rigHands(bones)
newcomers = []
const pose = seated(model, { phone: phone.scene, laptop: laptop.scene })
const [left, right] = newcomers
newcomers = null
const tint = paintPortrait(model.scene), light = lightDesk(three, scene, model.scene)
// 只看手形时把别的都藏起来。描边和原来的网格共用同一份几何，一起留下。
const arms = new Set(['30__右臂和手', '31__左臂和手'].map(name => model.scene.getObjectByName(name).geometry))
const others = []
model.scene.traverse(o => { if (o.isMesh && !arms.has(o.geometry)) others.push(o) })
let hidden
function alone(yes) {
  if (!yes === !hidden) return
  if (yes) hidden = others.map(o => o.visible)
  others.forEach((o, i) => { o.visible = !yes && hidden[i] })
  if (!yes) hidden = null
}
// 正在改哪个关节，就在那里亮一个小点。
const dots = Array.from({ length: 4 }, () => new Mesh(new SphereGeometry(.013, 12, 8), new MeshBasicMaterial({ color: 0xff7a59, depthTest: false })))
for (const dot of dots) { dot.renderOrder = 999; scene.add(dot) }

const partial = name => Object.keys(shapes[name]).length < 5
const world = bone => bone.getWorldPosition(new Vector3())
function paint() {
  alone(false)
  if (action === 'hand') {
    // 只看手形：身体回到两臂平伸的样子，两只手都摆成选中的手势。
    pose(0, player('idle').frame())
    skeleton.pose()
    for (const hand of [plain.L, plain.R]) {
      if (partial(gesture)) hand.set('relaxed').toward(gesture, 1, { only: Object.keys(shapes[gesture]) })
      else hand.set(gesture)
    }
    plain.apply()
    alone(true)
  } else {
    const state = show.frame()
    tint(state)
    pose(show.clock, state)
  }
  model.scene.updateMatrixWorld(true)
  const side = look.on === 'R' ? 'R' : 'L'
  const at = look.on === 'all' ? new Vector3(0, -.014, 0) : world(bones['Hand' + side]).lerp(world(bones['Middle01' + side]), .85)
  const { clientWidth: width, clientHeight: height } = canvas
  three.setPixelRatio(Math.min(devicePixelRatio, 2))
  three.setSize(width, height, false)
  camera.position.setFromSphericalCoords(20, Math.PI / 2 - look.pitch, look.yaw).add(at)
  camera.lookAt(at)
  camera.top = look.half
  camera.right = look.half * width / height
  camera.bottom = -camera.top
  camera.left = -camera.right
  camera.updateProjectionMatrix()
  const chosen = finger === 'four' ? four : [finger]
  dots.forEach((dot, i) => {
    dot.visible = look.on !== 'all' && i < chosen.length && !!draft[gesture][chosen[i]]
    if (dot.visible) dot.position.copy(world(bones[`${chosen[i]}0${angles[touching].joint}${side}`]))
  })
  light(camera)
  three.render(scene, camera)
  report()
}
let waiting = 0
const redraw = () => { waiting ||= requestAnimationFrame(ms => { waiting = 0; step(ms) }) }
let last = 0
function step(ms) {
  if (playing) {
    time += Math.min(.1, (ms - last) / 1000)
    if (time > length()) seek(0)
    else show.advance(Math.min(.1, (ms - last) / 1000))
    last = ms
    redraw()
  }
  paint()
}

// 从某一边看：手心、手背这些方向跟着手转，正面是她的正面。
function face(direction) {
  if (direction) {
    const side = look.on === 'R' ? 'R' : 'L', palm = side === 'L' ? 1 : -1
    const [x, y, z] = direction, d = new Vector3(x * palm, y, z).applyQuaternion(bones['Hand' + side].getWorldQuaternion(new Quaternion()))
    look.yaw = Math.atan2(d.x, d.z)
    look.pitch = Math.asin(Math.max(-.99, Math.min(.99, d.y)))
  } else { look.yaw = look.on === 'L' ? .35 : look.on === 'R' ? -.35 : .35; look.pitch = .14 }
  redraw()
}

const length = () => isSmall(action) ? seconds(action) + 1.5 : 16
function seek(to) {
  if (action === 'hand') return
  if (to < time || !show) { show = player(action, { random: () => .5 }); time = 0 }
  for (; to - time > 1e-6; time += Math.min(.05, to - time)) show.advance(Math.min(.05, to - time))
}

function button(parent, text, pressed, click) {
  const item = document.createElement('button')
  item.type = 'button'
  item.textContent = text
  if (pressed !== undefined) item.setAttribute('aria-pressed', pressed)
  item.addEventListener('click', click)
  parent.append(item)
}
function options(select, entries, chosen) {
  select.replaceChildren(...Object.entries(entries).map(([group, list]) => {
    const box = document.createElement('optgroup')
    box.label = group
    box.append(...Object.entries(list).map(([value, text]) => new Option(text, value, false, value === chosen)))
    return box
  }))
}

let shown = ''
/** 这一刻两只手用到的手势，点一下就能改它。 */
function report() {
  $('time').value = time
  $('second').textContent = action === 'hand' ? '' : time.toFixed(1) + ' 秒'
  const lists = action === 'hand' ? [] : [['左手', left.used], ['右手', right.used]]
  const key = JSON.stringify([gesture, lists.map(([, used]) => used.map(([name, w]) => [name, Math.round(w * 20)]))])
  if (key === shown) return
  shown = key
  $('used').replaceChildren()
  for (const [side, used] of lists) for (const [name, w] of [...used].sort((a, b) => b[1] - a[1])) {
    button($('used'), `${side} ${names[name] ?? name}${w < .97 ? ` ${Math.round(w * 100)}%` : ''}`, name === gesture, () => pick(name))
  }
  const here = lists.some(([, used]) => used.some(([name]) => name === gesture))
  $('where').textContent = action === 'hand' ? '两只手都摆成这个手势，手臂平伸着，方便转着看。'
    : here ? '上面是这一刻两只手用到的手势，点一下换着改。' : '这一刻没用到它，改了看不出变化。换一个时间，或者选「只看手形」。'
}

/** 换成只看手形，从手心这一侧看。先摆好再取方向。 */
function bare() {
  action = 'hand'
  playing = false
  if (look.on === 'all') look.on = 'L'
  look.half = .62
  paint()
  face([1, .25, .3])
}

/** 正看着的那只手没用到选中的手势时，换成它用得最多的那个。 */
function follow() {
  const used = action === 'hand' || look.on === 'all' ? [] : [...(look.on === 'R' ? right : left).used]
  if (used.length && !used.some(([name]) => name === gesture)) gesture = used.sort((a, b) => b[1] - a[1])[0][0]
}

function pick(name) {
  gesture = name
  if (!draft[name][finger] && !(finger === 'four' && draft[name].Index)) finger = Object.keys(draft[name])[0]
  // 灯塔画室里的手势，桌面版的动作用不到，直接换成只看手形。
  if (groups.灯塔画室[name] && action !== 'hand') bare()
  controls()
}

function change(k, value) {
  const targets = finger === 'four' ? four : [finger], by = value - angle(targets.length > 1 ? 'Middle' : finger, k)
  for (const target of targets) {
    const row = draft[gesture][target], next = +Math.max(angles[k].range[0], Math.min(angles[k].range[1], angle(target, k) + by)).toFixed(1)
    // 写到绕指转时前面不能空着，先把末节定在现在的角度。
    if (k === 4 && row[3] === undefined) row[3] = +angle(target, 3).toFixed(1)
    row[k] = next
  }
  tune(gesture, draft[gesture])
  touching = k
  state()
  redraw()
}

function state() {
  const lead = finger === 'four' ? 'Middle' : finger
  for (const box of $('angles').querySelectorAll('[data-k]')) box.value = +angle(lead, +box.dataset.k).toFixed(1)
  const auto = $('auto')
  if (auto) {
    const rows = (finger === 'four' ? four : [finger]).map(f => draft[gesture][f])
    auto.checked = rows.every(row => row[3] === undefined)
    auto.disabled = rows.some(row => row[4])
  }
  $('undo').disabled = $('save').disabled = !changed(gesture)
  for (const item of $('gesture').querySelectorAll('option')) {
    item.textContent = (names[item.value] ?? item.value) + (changed(item.value) ? '（没保存）' : '')
  }
}

function controls() {
  const rest = Object.keys(shapes).filter(name => !names[name])
  options($('action'), {
    手: { hand: '只看手形' },
    平时: Object.fromEntries(Object.entries(previews).filter(([name]) => name === 'idle' || isSmall(name))),
    做事: Object.fromEntries(Object.entries(previews).filter(([name]) => name !== 'auto' && name !== 'showcase' && name !== 'idle' && !isDemo(name) && !isSmall(name))),
  }, action)
  options($('gesture'), { ...groups, ...rest.length && { 新加的: Object.fromEntries(rest.map(name => [name, name])) } }, gesture)
  $('clock').hidden = action === 'hand'
  $('clock').style.display = action === 'hand' ? 'none' : ''
  $('time').max = length()
  $('play').textContent = playing ? '停住' : '播放'
  $('focus').replaceChildren()
  for (const [on, text, half] of [['L', '左手', .62], ['R', '右手', .62], ['all', '全身', 3.6]]) {
    button($('focus'), text, look.on === on, () => { look.on = on; look.half = half; follow(); face(); controls() })
  }
  $('side').replaceChildren()
  const sides = { 正面: null, 手心: [1, .1, .1], 手背: [-1, .1, .1], 拇指侧: [.15, .1, 1], 小指侧: [.15, .1, -1], 指尖: [.2, 1, 0] }
  if (look.on !== 'all') for (const [text, direction] of Object.entries(sides)) button($('side'), text, undefined, () => face(direction))
  $('finger').replaceChildren()
  const have = Object.keys(draft[gesture])
  if (have.length > 1) button($('finger'), '四指一起', finger === 'four', () => { finger = 'four'; controls() })
  for (const name of have) button($('finger'), fingers[name], finger === name, () => { finger = name; controls() })
  $('angles').replaceChildren(...order.flatMap(k => {
    const { label, range } = angles[k], line = document.createElement('div')
    line.className = 'angle'
    const title = document.createElement('span')
    title.textContent = label
    const boxes = ['range', 'number'].map(type => {
      const box = Object.assign(document.createElement('input'), { type, min: range[0], max: range[1], step: type === 'range' ? .5 : .1 })
      box.dataset.k = k
      box.setAttribute('aria-label', label)
      box.addEventListener(type === 'range' ? 'input' : 'change', () => Number.isFinite(box.valueAsNumber) && change(k, box.valueAsNumber))
      box.addEventListener('focus', () => { touching = k; redraw() })
      return box
    })
    line.append(title, ...boxes)
    if (k !== 3) return [line]
    const auto = document.createElement('label')
    auto.className = 'auto'
    const tick = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'auto' })
    tick.addEventListener('change', () => {
      for (const name of finger === 'four' ? four : [finger]) {
        const row = draft[gesture][name]
        if (tick.checked) row.length = 3
        else row[3] = +angle(name, 3).toFixed(1)
      }
      tune(gesture, draft[gesture])
      state()
      redraw()
    })
    auto.append(tick, '末节跟着中节自动弯')
    return [line, auto]
  }))
  state()
  redraw()
}

$('action').addEventListener('change', event => {
  action = event.target.value
  playing = false
  time = 0
  show = null
  seek(0)
  if (action === 'hand') bare()
  else { paint(); follow(); face() }
  controls()
})
$('gesture').addEventListener('change', event => pick(event.target.value))
$('time').addEventListener('input', event => { playing = false; seek(+event.target.value); $('play').textContent = '播放'; redraw() })
$('play').addEventListener('click', () => { playing = !playing; last = performance.now(); $('play').textContent = playing ? '停住' : '播放'; redraw() })
$('undo').addEventListener('click', () => {
  draft[gesture] = structuredClone(saved[gesture])
  tune(gesture, draft[gesture])
  say('')
  controls()
})
$('save').addEventListener('click', async () => {
  const name = gesture, row = structuredClone(draft[name])
  $('save').disabled = true
  try {
    const answer = await fetch('/shapes/' + name, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(row) })
    if (!answer.ok) throw new Error(await answer.text())
    saved[name] = row
    say(`「${names[name] ?? name}」存好了。${groups.空着手[name] ? '' : '这个手势挨着东西，发布前请跑一遍接触测试。'}`)
  } catch (error) { say('没存上：' + error.message) }
  state()
})
addEventListener('beforeunload', event => { if (Object.keys(draft).some(changed)) event.preventDefault() })
addEventListener('resize', redraw)

let drag
canvas.addEventListener('pointerdown', event => { drag = [event.clientX, event.clientY]; canvas.setPointerCapture(event.pointerId) })
canvas.addEventListener('pointerup', () => { drag = null })
canvas.addEventListener('pointermove', event => {
  if (!drag) return
  look.yaw -= (event.clientX - drag[0]) * .008
  look.pitch = Math.max(-1.5, Math.min(1.5, look.pitch + (event.clientY - drag[1]) * .008))
  drag = [event.clientX, event.clientY]
  redraw()
})
canvas.addEventListener('wheel', event => {
  event.preventDefault()
  look.half = Math.max(.25, Math.min(4.2, look.half * Math.exp(event.deltaY * .0015)))
  redraw()
}, { passive: false })

seek(0)
paint()
face()
controls()
say('')
