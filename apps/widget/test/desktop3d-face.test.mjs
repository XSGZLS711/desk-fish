/**
 * 桌面上的脸：接在 portrait.mjs 后面画的眉毛、嘴、眼珠和左右分开的眼皮，脸上的明暗，以及把模型上原来凸起的眉毛抹平。
 * 着色程序只核对文字接得上、用到的量都给了，真正编译要开窗口。前几条用几个三角代替整套模型，后三条用本地站姿模型。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Bone, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, MathUtils, Mesh, MeshBasicMaterial, Raycaster, ShaderLib, Skeleton, SkinnedMesh,
  Uint16BufferAttribute, Vector3,
} from '../spike3d/vendor/three.module.js'
import { faceOf, recipes } from '../desktop3d/express.mjs'
import { liven } from '../desktop3d/face.mjs'
import { fringeMap, fringeOver } from '../desktop3d/facelight.mjs'
import { plain } from '../desktop3d/features.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { motion } from '../desktop3d/motion.mjs'
import { fromSkin, toSkin } from '../desktop3d/paint.mjs'
import { paintPortrait } from '../desktop3d/portrait.mjs'
import { previews, smallActions } from '../desktop3d/routine.mjs'
import { smoothBrows } from '../desktop3d/unbrow.mjs'
import { open, seated } from './models.mjs'

const { abs, max, min } = Math

// 一张只有脸皮、两只眼睛、睫毛和左右眼皮的脸。
function head() {
  const root = new Group(), bone = new Bone(), skeleton = new Skeleton([bone])
  bone.name = 'Head'
  root.add(bone)
  const add = (name, lid) => {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(12).fill(0), 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    if (lid) g.morphAttributes.position = [new Float32BufferAttribute(new Array(9).fill(0), 3)]
    const mesh = new SkinnedMesh(g, new MeshBasicMaterial())
    mesh.name = name
    mesh.bind(skeleton)
    if (lid) mesh.morphTargetDictionary = { 闭眼: 0 }
    root.add(mesh)
    return mesh
  }
  const skin = add('09__脸'), iris = add('36__左眼')
  add('37__右眼')
  add('睫毛根部_·_右', true)
  return { root, skin, iris, lash: add('睫毛根部_·_左', true), left: add('上眼睑_左', true), right: add('上眼睑_右', true) }
}
const compile = mesh => {
  const { uniforms, vertexShader, fragmentShader } = ShaderLib.basic, shader = { uniforms: { ...uniforms }, vertexShader, fragmentShader }
  mesh.material.onBeforeCompile(shader)
  return shader
}

// GLSL 留着不让用的字里，起名时容易碰上的。
const reserved = /^(active|asm|cast|class|common|double|enum|extern|external|filter|fixed|flat|goto|half|inline|input|interface|long|namespace|output|packed|partition|patch|public|resource|sample|shared|short|sizeof|static|template|this|typedef|union|unsigned|using|volatile)$/

test('眉眼和嘴接在原来那张脸的着色程序后面：用到的量都给了，每个只声明一次，括号配得上。原来那份改了就报错提醒', () => {
  // 桌面上不给灯，照桌面自己的灯，脸的颜色和明暗都在这里上好。画室给了灯，颜色由那边照屋里的光来定。两边都要刘海的影子。
  for (const lamp of [undefined, new Vector3(0, 1, 1)]) {
    const { root, skin, iris, lash } = head()
    paintPortrait(root)
    const parts = [skin, iris, lash], keys = parts.map(({ material }) => material.customProgramCacheKey())
    liven(root, { lamp })
    const extra = parts.map(compile).map(({ uniforms, vertexShader, fragmentShader }, i) => {
      const declared = [vertexShader, fragmentShader].flatMap(text => {
        const names = [...text.matchAll(/^\s*uniform (?:float|vec[234]|sampler2D) (\w+);/gm)].map(([, name]) => name).filter(name => !(name in ShaderLib.basic.uniforms))
        assert.equal(new Set(names).size, names.length)
        for (const pair of ['()', '{}']) assert.equal(text.split(pair[0]).length, text.split(pair[1]).length, pair)
        for (const [, name] of text.matchAll(/\b(?:float|int|bool|vec[234]|mat[34]) (\w+)/g)) assert.ok(!reserved.test(name), `${name} 不能拿来起名`)
        return names
      })
      for (const name of declared) assert.ok(uniforms[name]?.value !== undefined, name)
      // 程序是按这个名字缓存的，和原来那份重名就会用错。
      assert.ok(!keys.includes(parts[i].material.customProgramCacheKey()))
      return declared
    })
    assert.ok(extra[0].includes('lipSize') && extra[1].includes('look'))
    for (const name of ['fringe', 'drift', 'lamp']) assert.ok(extra[0].includes(name), name)
    assert.equal(compile(skin).fragmentShader.includes('* roundly(portrait, '), !lamp, '脸上的明暗只该在桌面上由这里来上，画室里等屋里的灯算完再上')
  }
  const other = head()
  liven(other.root)
  for (const mesh of [other.skin, other.iris, other.lash]) assert.throws(() => compile(mesh), /接不上/)
})

test('左右眼皮分开合：眨眼时一起闭，眨一只时另一只不动，瞪大只比平时开一点', () => {
  const { root, left, right } = head()
  paintPortrait(root)
  const face = liven(root), base = motion(0, -Infinity, 'idle')
  const lids = more => { face({ ...base, ...more }); return [left, right].map(mesh => mesh.morphTargetInfluences[0]) }
  const [open] = lids({})
  assert.deepEqual(lids({}), [open, open])
  assert.deepEqual(lids({ close: 1 }), [1, 1])
  assert.deepEqual(lids({ face: { lidL: 1 } }), [1, open])
  assert.deepEqual(lids({ face: { lidL: .4, lidR: 3 } }).map((v, i) => i ? v === 1 : v > open && v < 1), [true, true])
  const [wide] = lids({ face: { lidL: -.2 } })
  assert.ok(wide < open && wide > open - .3)
  assert.deepEqual(lids({ close: 1, face: { lidL: -.2, lidR: -.2 } }), [1, 1], '瞪着眼也要能闭上')
})

test('每段活动、每个小动作里，嘴和眉毛都画得下，瞳仁大小合适', () => {
  const { root, skin, iris } = head()
  paintPortrait(root)
  const face = liven(root), { lipSize, lipShape } = compile(skin).uniforms, { pupil } = compile(iris).uniforms
  const brows = root.getObjectByName('眉毛').material.uniforms.brows
  const check = (p, label) => {
    face(p)
    const [half, lift, open] = lipSize.value.toArray(), [, , skew, side] = lipShape.value.toArray()
    // 嘴只画在正中往外 64 个单位的方格里。
    assert.ok(half >= 6 && half + abs(side) < 60, `${label} 嘴宽 ${half}`)
    assert.ok(abs(lift) + abs(skew) + open < 60, `${label} 嘴张 ${lift} ${open}`)
    const [left, right, knitL, knitR] = brows.value.toArray()
    for (const raise of [left, right]) assert.ok(raise > -25 && raise < 45, `${label} 眉毛抬了 ${raise}`)
    for (const knit of [knitL, knitR]) assert.ok(abs(knit) < 1.6, `${label} 眉头 ${knit}`)
    assert.ok(pupil.value > .7 && pupil.value < 1.3, `${label} 瞳仁 ${pupil.value}`)
  }
  for (const activity in previews) if (/^\d/.test(previews[activity])) {
    for (let t = 0; t < 16; t += .2) for (const tap of [-Infinity, t - .3, t - 1.4]) check(motion(t, tap, activity), `${activity} ${t.toFixed(1)}`)
  }
  for (const name of smallActions) for (let t = 0; t < seconds(name); t += .1) check(idleMotion(30 + t, -Infinity, { act: { name, t }, since: t }), `${name} ${t.toFixed(1)}`)
  for (let t = 0; t < 150; t += .2) check(idleMotion(t, -Infinity, { seed: 7 }), `站着 ${t.toFixed(1)}`)
  // 别处忘了给的量都当没有。
  const bare = idleMotion(0)
  delete bare.face
  check(bare, '没有表情')
  assert.ok(Object.values(plain).every(v => v === 0))
})

test('笑着张开嘴像一只小碗：上沿平平的，底下兜得圆，碰不到下巴；抿着嘴笑、委屈时不张开，吓一跳是圆的', () => {
  const { root, skin } = head()
  paintPortrait(root)
  const face = liven(root), { fragmentShader, uniforms } = compile(skin), still = idleMotion(3)
  // 着色程序里画上唇、下唇的那几条式子，直接拿来算。
  const lines = [...fragmentShader.matchAll(/float (lip\w+)\((?:float (\w+))?\) \{([^}]*)\}/g)]
    .map(([, name, x = '', body]) => `const ${name} = (${x}) => {${body.replaceAll('float ', 'let ')}}`).join('\n')
  const lips = new Function('lipSize', 'lipShape', 'lipMore', 'abs', 'max', 'pow', 'sin', 'sqrt', lines + '\nreturn [lipTop, lipLow]')
  const drawn = p => {
    face(p)
    const [size, shape, more] = ['lipSize', 'lipShape', 'lipMore'].map(name => uniforms[name].value.clone())
    const [top, low] = lips(size, shape, more, abs, max, Math.pow, Math.sin, Math.sqrt)
    const edge = Array.from({ length: 37 }, (_, i) => top((i - 18) / 20))
    return { wide: 2 * size.x, high: size.z, round: size.w, sag: (max(...edge) - min(...edge)) / max(1, size.z), foot: 625 + more.x + low(0) }
  }
  const made = name => drawn({ ...still, face: faceOf(recipes[name].shapes) })
  for (const [name, one] of [...['laugh', 'bright', 'grin'].map(name => [name, made(name)]), ['笑出声', drawn({ ...still, smile: 1, laugh: 1, parted: 1 })]]) {
    assert.ok(one.wide > 1.2 * one.high && one.wide < 1.8 * one.high, `${name} 宽 ${one.wide}、高 ${one.high}，不像小碗`)
    assert.ok(one.sag < .15, `${name} 上沿高低差到 ${one.sag}，像一弯月牙`)
    // 下巴在正中 660 上下，底下要留出一截。
    assert.ok(one.foot < 642, `${name} 的下唇到了 ${one.foot}`)
  }
  for (const name of ['smile', 'sweet', 'think', 'plead', 'cross']) assert.ok(made(name).high < 1, `${name} 张开了 ${made(name).high}`)
  const gasp = made('scream')
  assert.ok(gasp.round > .5 && gasp.high > 30, `吓一跳时 ${gasp.round} 圆、高 ${gasp.high}`)
})

// 模型里的一片三角，位置照脸上的单位写：x 往她的左手边，y 从头顶往下，z 往前。
function flat(...corners) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap(([x, y, z]) => [x / 200, (701 - y) / 200, z / 200]), 3))
  geometry.setIndex([0, 1, 2])
  return { geometry }
}
// 小图上 (x, y) 那一格。图的左上角在 (-190, 360)，一格 2 个单位，一行 190 格。
const cell = (values, x, y) => values[Math.floor((y - 360) / 2) * 190 + Math.floor((x + 190) / 2)]

test('刘海盖住额头的地方才有影子，脑后的头发不算；影子的边是慢慢淡下去的', () => {
  // 尖朝下的一片刘海，两个角在额头上沿，尖在两眼之间。
  const shape = z => flat([-80, 400, z], [80, 400, z], [0, 520, z]), over = fringeOver([shape(290)])
  for (const [x, y] of [[0, 410], [-60, 410], [60, 410], [0, 500]]) assert.equal(cell(over, x, y), 1, `${x}, ${y}`)
  for (const [x, y] of [[0, 530], [-60, 500], [60, 500], [120, 410], [0, 390]]) assert.equal(cell(over, x, y), 0, `${x}, ${y}`)
  assert.ok(fringeOver([shape(120)]).every(v => v === 0), '脑后的头发也算进去了')
  assert.ok(fringeOver([flat([0, 400, 290], [0, 450, 290], [0, 500, 290])]).every(v => v === 0), '侧着的一片看不见')

  const { image: { data, width, height } } = fringeMap([shape(290)])
  assert.deepEqual([width, height, data.length], [190, 150, 190 * 150])
  assert.ok(cell(data, 0, 420) > 200 && cell(data, 0, 600) === 0 && cell(data, 170, 420) === 0)
  // 一格两个单位，一格最多差多少。边清楚了会在眼皮上落成一道一道的。
  let steepest = 0
  for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) for (const next of [1, width]) steepest = max(steepest, abs(data[y * width + x + next] - data[y * width + x]))
  assert.ok(steepest < 22, `一格差了 ${steepest}`)
})

test('颜色照着肤色换算：暗下去再乘回来还是原来的亮', () => {
  const read = text => text.match(/[\d.]+(?=[,)])/g).map(Number)
  for (const tone of [[196, 114, 102], [241, 188, 171]]) {
    const down = read(fromSkin(...tone)), back = read(toSkin(...tone))
    down.forEach((v, i) => assert.ok(v < 1 && abs(v * back[i] - 1) < .01, `${tone} ${v}`))
  }
})

const part = ({ scene }, key) => {
  let found
  scene.traverse(o => { if (o.isSkinnedMesh && o.name.startsWith(key)) found = o })
  return found
}
// 从正前方看，(x, y) 处最靠前的那一层有多靠前。单位和 face.mjs 一样，只认得额头到下眼皮这一段。
function relief(mesh) {
  const { position } = mesh.geometry.attributes, index = mesh.geometry.index.array
  const at = Array.from({ length: position.count }, (_, i) => [position.getX(i) * 200, 701 - position.getY(i) * 200, position.getZ(i) * 200])
  const faces = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => at[index[i + k]]), area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if (area && max(a[1], b[1], c[1]) > 380 && min(a[1], b[1], c[1]) < 590) faces.push([a, b, c, area])
  }
  return (x, y) => {
    let front = -Infinity
    for (const [a, b, c, area] of faces) {
      const u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area, v = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area
      if (u >= 0 && v >= 0 && u + v <= 1) front = max(front, u * a[2] + v * b[2] + (1 - u - v) * c[2])
    }
    return front
  }
}

test('模型上原来凸起的眉毛抹平了，不留洞，眉毛以外的头发和脸一点没动', async () => {
  const [before, after] = await Promise.all([open(), open()])
  const pairs = ['03__', '07__', '09__', '27__'].map(key => [part(before, key), part(after, key)])
  for (const [old, now] of pairs) {
    smoothBrows(now)
    const was = old.geometry.attributes.position, is = now.geometry.attributes.position
    for (let i = 0; i < was.count; i++) {
      const y = 701 - was.getY(i) * 200, far = Math.hypot(...['getX', 'getY', 'getZ'].map(get => (is[get](i) - was[get](i)) * 200))
      // 架在两绺刘海中间的那一截，离下面的头发有 30 远。再远就是压到脑后去了。
      assert.ok(far === 0 || y > 415 && y < 525 && far < 35, `${now.name} 第 ${i} 点挪了 ${far}，在 ${y}`)
      // 挪过的都记着是照哪几个顶点补的，灯塔画室给头发另算明暗时要用。
      const from = now.geometry.userData.filled.get(i)
      assert.ok(from ? abs(from.reduce((sum, [, w]) => sum + w, 0) - 1) < 1e-9 : far === 0, `${now.name} 第 ${i} 点`)
    }
  }
  // 额头上从上往下划一道，最鼓的那一处比它上下两边高出多少。
  const bump = (surface, x) => {
    let most = 0
    for (let y = 420; y < 445; y++) most = max(most, surface(x, y) - (surface(x, y - 11) + surface(x, y + 11)) / 2)
    return most
  }
  const views = pairs.map(pair => pair.map(relief))
  for (const x of [-100, -90, -80, -70, -60, 60, 70, 80, 90, 100]) {
    const [was, is] = views[2].map(surface => bump(surface, x))
    assert.ok(was > 1.5 && is < .8, `${x} 原来高出 ${was}，现在高出 ${is}`)
  }
  // 原来看得见表面的地方，现在也看得见。
  views.forEach(([was, is], i) => {
    let seen = 0, lost = 0
    for (let x = -190; x <= 190; x += 5) for (let y = 415; y <= 525; y += 5) if (was(x, y) > -Infinity) { seen++; lost += +(is(x, y) === -Infinity) }
    assert.ok(seen > 50 && lost < .03 * seen, `${pairs[i][1].name} 漏了 ${lost} / ${seen}`)
  })
})

test('画上去的眉毛贴着额头，不陷进去，也不飘在前面。眼珠偏到头，瞳仁也没钻到眼皮底下', async () => {
  const model = await open()
  const skin = part(model, '09__'), iris = part(model, '36__')
  smoothBrows(skin)
  paintPortrait(model.scene)
  const face = liven(model.scene), front = relief(skin), { position } = model.scene.getObjectByName('眉毛').geometry.attributes
  let met = 0
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * 200, y = 701 - position.getY(i) * 200
    // 眉毛平时就在这一带，抬高压低也差不多。
    if (abs(x) < 40 || abs(x) > 125 || y < 425 || y > 485) continue
    const gap = position.getZ(i) * 200 - front(x, y)
    // 右边额头有一块盖在头发底下，网格上没有。
    if (gap === Infinity) continue
    met++
    assert.ok(gap > -2 && gap < 6, `${x.toFixed(0)}, ${y.toFixed(0)} 离额头 ${gap}`)
  }
  assert.ok(met > 60)
  const { look } = compile(iris).uniforms, eye = relief(iris), base = motion(0, -Infinity, 'idle')
  for (const gaze of [0, 9, -9]) for (const [x, y] of [[90, 0], [-90, 0], [0, 90], [0, -90], [90, 50], [-90, 50], [90, -50], [-90, -50]]) {
    face({ ...base, gaze, face: { lookX: x, lookY: y } })
    // 瞳仁的中心和大小照 portrait.mjs 里画的算，边上允许眼皮压住一点。
    const cx = 85.8 + gaze + look.value.x, cy = 543.6 + look.value.y
    for (let a = 0; a < 12; a++) {
      const u = cx + 12 * Math.cos(a * Math.PI / 6), v = cy + 12.5 * Math.sin(a * Math.PI / 6)
      assert.ok(eye(u, v) > front(u, v), `往 ${x}, ${y} 看，瞳仁上 ${u.toFixed(0)}, ${v.toFixed(0)} 这一点让眼皮挡住了`)
    }
    assert.ok(Math.hypot(gaze + look.value.x, look.value.y) > 12, '还得看得出在往那边看')
  }
})

test('眉毛画两遍：露着额头的地方看得见贴着皮肤的那一遍，刘海挡着的地方只看得见往前挪的那一遍；两遍一起抬、一起隐去', async () => {
  const model = await open()
  seated(model)
  paintPortrait(model.scene)
  liven(model.scene)
  const [over, under] = ['眉毛', '眉毛贴着额头'].map(name => model.scene.getObjectByName(name)), [a, b] = [over, under].map(({ material }) => material.uniforms)
  assert.ok(a.brows === b.brows && a.shown === b.shown, '两遍各抬各的，头发边上就会错开')
  assert.ok(under.renderOrder > over.renderOrder, '贴着皮肤的要后画，才盖得住前一遍')
  // 往前挪多少，照着色程序里写的算，贴着皮肤的另写了一个数。
  const [, far] = over.material.vertexShader.match(/float ahead = ([.\d]+)/), [, near] = over.material.vertexShader.match(/#ifdef ON_SKIN\s+ahead = ([.\d]+)/)
  assert.ok('ON_SKIN' in under.material.defines && !('ON_SKIN' in over.material.defines))
  const forehead = relief(part(model, '09__')), locks = ['03__', '07__', '27__'].map(key => relief(part(model, key))), { position } = over.geometry.attributes
  let brown = 0, blue = 0, lost = 0, stray = 0
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * 200, y = 701 - position.getY(i) * 200, z = position.getZ(i) * 200, skin = forehead(x, y), hair = max(...locks.map(lock => lock(x, y)))
    if (abs(x) < 46 || abs(x) > 122 || y < 440 || y > 480 || skin === -Infinity) continue
    if (hair < skin) { brown++; assert.ok(z + 200 * near > skin, `${x.toFixed(0)}, ${y.toFixed(0)} 露着额头，深褐的陷在皮肤里`) }
    else { blue++; lost += +(z + 200 * far < hair); stray += +(z + 200 * near > hair) }
  }
  // 发梢贴着皮肤的那一点点边上，深褐的会压过去一线。
  assert.ok(brown > 8 && blue > 8 && lost < .1 * blue && stray < .1 * blue, `露着 ${brown}，挡着 ${blue}，其中透不出来 ${lost}，画成深褐 ${stray}`)
})

test('头转到一边时，远处那道眉毛要么整道透出来，要么整道隐去，不会只剩一两小块粘在头发上', async () => {
  const model = await open(), hair = []
  for (const key of ['03__', '07__', '09__', '27__']) smoothBrows(part(model, key))
  paintPortrait(model.scene)
  liven(model.scene)
  model.scene.traverse(o => { if (/^(00|01|03|04|07|11|14|15|22|27)__/.test(o.name)) hair.push(o.geometry) })
  // 着色程序里那两条式子直接拿来算：眉毛底下的额头朝着镜头几分时，看得见几成，往前挪多少。
  const text = model.scene.getObjectByName('眉毛').material.vertexShader, rule = name => {
    const [, formula] = text.match(new RegExp(`float ${name} = (.*);`))
    return facing => new Function('facing', 'clamp', 'smoothstep', `return ${formula}`)(facing, MathUtils.clamp, (a, b, x) => MathUtils.smoothstep(x, a, b))
  }
  const ahead = rule('ahead'), whole = rule('whole')
  const mesh = new Mesh(), caster = new Raycaster(), from = new Vector3(), look = new Vector3(), forehead = new Vector3()
  mesh.material.side = DoubleSide
  const faded = { 1: 0, [-1]: 0 }
  for (const side of [1, -1]) for (let yaw = 0; yaw <= 70; yaw += 5) for (const rise of [-15, 0, 15, 30]) {
    // 往另一边转过去看，这一道就是远处那道。
    const [a, e] = [-side * yaw, rise].map(MathUtils.degToRad)
    look.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    const facing = forehead.set(.44 * side, -.10, .89).dot(look), seen = whole(facing)
    if (yaw <= 20) assert.ok(seen > .99, `只转过 ${yaw} 度，仰角 ${rise}，眉毛就淡了 ${seen}`)
    if (yaw >= 50) { assert.ok(seen < .01, `转过 ${yaw} 度，仰角 ${rise}，眉毛还在 ${seen}`); continue }
    if (seen < .05) { faded[side]++; continue }
    let thick = 0
    for (let u = 0; u <= 1; u += .1) {
      const x = side * (46 + 78 * u), y = 466 - 13 * (1 - (u - .56) ** 2 * 3.2) + 7 * u
      from.set(x / 200, (701 - y) / 200, (280 - .0022 * (y - 430) ** 2 - .0029 * x * x) / 200)
      caster.set(from, look)
      for (const geometry of hair) {
        mesh.geometry = geometry
        for (const { distance } of caster.intersectObject(mesh)) if (distance < 3) thick = max(thick, distance)
      }
    }
    assert.ok(thick < ahead(facing) + .02, `${side > 0 ? '左' : '右'}边那道，转过 ${yaw} 度，仰角 ${rise}，看得见 ${seen.toFixed(2)}，刘海厚 ${thick.toFixed(2)}，只挪了 ${ahead(facing).toFixed(2)}`)
  }
  assert.ok(faded[1] > 3 && faded[-1] > 3)
})

test('头一转，远处那边的腮鼓着：脸的边从眼角往下不往里削，过了腮才收回下巴，两边一样', async () => {
  const model = await open()
  seated(model)
  const skin = []
  model.scene.traverse(o => { if (o.isSkinnedMesh && /^09__|脸颊$/.test(o.name)) skin.push(o.geometry) })
  // 从斜前方看，高 y 处脸最靠外的一点在画面上离正中多远。turn 是转开几度，side 是看哪半边。
  const edge = (turn, side, y) => {
    const a = turn * Math.PI / 180, p = new Vector3()
    let out = -Infinity
    for (const { index, attributes: { position } } of skin) for (let t = 0; t < index.count; t += 3) {
      const corners = [0, 1, 2].map(k => {
        p.fromBufferAttribute(position, index.getX(t + k)).multiplyScalar(200)
        return { across: side * p.x * Math.cos(a) + p.z * Math.sin(a), y: 701 - p.y, z: p.z }
      })
      corners.forEach((c, k) => {
        const d = corners[(k + 1) % 3], f = (y - c.y) / (d.y - c.y)
        // 脑后和脖子不算。
        if (f >= 0 && f <= 1 && c.z + f * (d.z - c.z) > 120) out = Math.max(out, c.across + f * (d.across - c.across))
      })
    }
    return out
  }
  for (const turn of [25, 35]) for (const side of [1, -1]) {
    const [corner, cheek, chin] = [575, 612, 655].map(y => edge(turn, side, y))
    assert.ok(cheek > corner - 3, `转开 ${turn} 度，从眼角 ${corner} 到腮 ${cheek} 往里削了`)
    assert.ok(chin < cheek - 50, `转开 ${turn} 度，下巴 ${chin} 没有收回来，腮在 ${cheek}`)
  }
})

test('她自己的刘海：额头和太阳穴落在影子里，眼睛往下的脸颊、鼻子和嘴都是干净的', async () => {
  const model = await open()
  smoothBrows(part(model, '09__'))
  const bangs = ['03__', '07__', '27__'].map(key => part(model, key)), over = fringeOver(bangs), { image: { data } } = fringeMap(bangs)
  let covered = 0, all = 0
  for (let x = -110; x <= 110; x += 4) for (let y = 412; y <= 452; y += 4) { all++; covered += cell(over, x, y) }
  assert.ok(covered > .8 * all, `额头只盖住 ${covered} / ${all}`)
  for (let x = -70; x <= 70; x += 5) for (let y = 566; y <= 630; y += 4) assert.ok(cell(data, x, y) < 40, `${x}, ${y} 有影子 ${cell(data, x, y)}`)
})
