// 桌面边缘的一道小浪。横向采样浪脊，每截都有弧形的迎光面、背面和一线白沫。
// 小船和水花沿同一条动态曲线运动，不在桌面上贴另一层动画。
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  SphereGeometry,
} from '../spike3d/vendor/three.module.js'
import { group } from './props.mjs'

function paperBoat(parent) {
  const boat = group(parent, '纸船')
  const vertices = [], colors = []
  function facet(hex, a, b, c) {
    const rgb = new Color(hex).toArray()
    vertices.push(...a, ...b, ...c)
    colors.push(...rgb, ...rgb, ...rgb)
  }
  const bow = [.673, .32, 0], stern = [-.654, .27, 0], top = [-.054, .698, 0]
  for (const sign of [-1, 1]) {
    const fold = [-.032, .146, .235 * sign]
    const left = [-.38, 0, .121 * sign], right = [.34, 0, .121 * sign]
    facet(0xfa8b60, stern, fold, [-.22, .15, 0])
    facet(0xe37255, bow, fold, [.32, .19, 0])
    facet(0xfff4cc, top, [-.453, .11, 0], fold)
    facet(0xffd47c, top, fold, [.39, .102, 0])
    facet(0xe87a58, left, fold, right)
    facet(0xffb27e, stern, left, fold)
    facet(0xff9369, fold, right, bow)
    facet(0xffefd1, stern, [-.034, .102, .24 * sign], fold)
    facet(0xfff6db, fold, [-.034, .102, .24 * sign], bow)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  boat.add(new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide, vertexColors: true })))
  return boat
}

const profile = [
  [-.92, .1, 0x8ec8ea], [-.52, .72, 0x8edeee], [-.05, .984, 0xe2fcfa],
  [.09, 1, 0xfffdf1], [.21, .93, 0xefffff], [.32, .82, 0x95e8f5],
  [.55, .66, 0x74cfee], [.73, .52, 0x79caef], [.81, .46, 0xa1ddf6],
  [.84, .43, 0x70baeb], [.94, .13, 0x6695d7],
  [.94, .055, 0xbee9ff], [.84, 0, 0x85b8ed],
]
const columns = 88, stride = profile.length
const span = i => 4.94 * (i / columns - .5)

function breaker(parent) {
  const geo = new BufferGeometry(), rgb = [], index = []
  const positions = new Float32BufferAttribute(new Float32Array(3 * (columns + 1) * stride), 3)
  for (let i = 0; i <= columns; ++i) {
    for (const [j, [, , hex]] of profile.entries()) {
      const n = i * stride + j
      rgb.push(...new Color(hex).toArray())
      if (i && j) index.push(n - stride - 1, n - 1, n, n, n - stride, n - 1 - stride)
    }
  }
  geo.setIndex(index)
  geo.setAttribute('position', positions)
  geo.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  const surface = new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }))
  surface.frustumCulled = false
  parent.add(surface)
  return (crest, phase) => {
    for (let i = 0; i <= columns; ++i) {
      const x = span(i), h = crest(x)
      for (let j = 0; j < stride; ++j) {
        const [z, y] = profile[j]
        const foam = Math.sin(x * 15 - 4 * phase + z) * .03 + Math.cos(x * 22 - phase) * .019
        const curl = Math.sin(6 * x - 13 * phase + 2 * z) * y * (1 - y)
        positions.setXYZ(i * stride + j, x + .21 * h * (y * y - 1),
          h * (y * (1 + foam * y) + .39 * curl), z * (.39 + .46 * h))
      }
    }
    positions.needsUpdate = true
  }
}

export function boatRide(root) {
  const wave = group(root, '脚边的浪')
  const surface = breaker(wave)
  const boat = paperBoat(wave)
  const globe = new SphereGeometry(1, 10, 7)
  const dyes = [0xfffdf5, 0xb3ecff, 0x80cef9].map(color => new MeshBasicMaterial({ color }))
  const foam = Array.from({length: 24}, (_, i) => {
    const bubble = new Mesh(globe, dyes[i % 4 === 0 ? 1 : 0])
    wave.add(bubble)
    return bubble
  })
  const spray = Array.from({ length: 28 }, (_, i) => {
    const ball = new Mesh(globe, dyes[i % 3])
    wave.add(ball)
    return ball
  })
  return (offset, motion) => {
    wave.visible = !!motion && motion.high > .001
    if (!wave.visible) return
    const { high, sweep } = motion
    wave.position.set(1.67, -2.707, 4.6).sub(offset)
    wave.rotation.y = .348
    wave.scale.set(1, 1, high)
    const at = 4.31 * (sweep - .5)
    function crest(x) {
      const hump = Math.exp(-(((x - at + .14) / 1.04) ** 2))
      const wake = Math.exp(-(((x - at + 1.68) / .66) ** 2))
      return high * Math.sqrt(Math.max(0, 1 - (x / 2.47) ** 2)) *
        (.39 + .70 * hump + .31 * wake + .105 * Math.sin(x * 3.65 - 8 * sweep))
    }
    surface(crest, sweep)
    boat.visible = !!motion.boat
    boat.position.set(at, crest(at) - .041, .19)
    boat.scale.setScalar(.98 * high)
    boat.rotation.set(.14, -.14 + .27 * sweep, .12 + .19 * Math.sin(8.6 * sweep))
    foam.forEach((drop, i) => {
      const x = 4.6 * (i / (foam.length - 1) - .5) + .052 * Math.sin(i + 9 * sweep)
      const h = crest(x)
      const size = (.088 + .054 * Math.sin(3.6 * i + 11 * sweep)) * h
      drop.position.set(x, h * .94, .23)
      drop.scale.set(1.24 * size, size, size)
    })
    spray.forEach((drop, i) => {
      const seed = (i * .618034) % 1
      const start = .023 * i
      const age = (sweep - start) / (.24 + seed * .105)
      drop.visible = age > 0 && age < 1
      if (!drop.visible) return
      const arc = Math.sin(Math.PI * age)
      const x = -2.08 + start * 5.32 + .74 * age
      const height = (.34 + .55 * seed) * high
      drop.position.set(x, crest(x) + arc * height - .06, .18 + .58 * seed)
      const size = (.024 + .054 * seed) * arc * Math.sqrt(high)
      drop.scale.set(size, size * (1.8 - .7 * arc), size)
      drop.rotation.z = (2 * age - 1) * .9
    })
  }
}
