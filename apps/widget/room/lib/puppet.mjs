/**
 * 代码驱动的她（取代原地循环 / 被戳的视频片子）：一张停留画面拆成「她」一层（tools/rig/cut.py），铺上细网格，
 * 按骨骼（assets/room2/rigs/<名>.json 的 bones）做线性蒙皮变形，用 WebGL 画在一块盖住停留画面的 canvas 上。
 *
 * 画三样东西，都在同一块 canvas 里：
 * 1. 底片（plate）：停留画面本身，但把她那块挖掉（她身边那圈床单的压痕、影子还在，和现在看到的一样）；挖掉的地方透出底下的房间。
 * 2. 她：网格变形后的她。
 * 3. 闭眼：cut.py 画的闭眼那两块，和她用同一套变形，按 blink 的程度淡入；眼睛那块的网格同时往眼皮线压扁一点。
 * 颜色统一乘一个 4×5 的颜色矩阵（灯灭时的色调），可以逐帧渐变——原来 SVG 滤镜做不了渐变。
 *
 * 纯计算的部分（权重、骨骼矩阵、变形）不碰 DOM，测试里直接调（apps/widget/test/puppet.test.mjs）。
 */

/** 点到多边形的有符号距离：里面为正。 */
export function signedDistance(poly, x, y) {
  let inside = false
  let best = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    const dx = xi - xj
    const dy = yi - yj
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.max(0, Math.min(1, ((x - xj) * dx + (y - yj) * dy) / len2)) : 0
    const ex = xj + t * dx - x
    const ey = yj + t * dy - y
    best = Math.min(best, ex * ex + ey * ey)
  }
  const d = Math.sqrt(best)
  return inside ? d : -d
}

function smooth(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** 一根骨骼在 (x, y) 的原始权重：多边形（羽化宽度 feather，边线上是 0.5）× 从根到梢的 ramp。 */
export function rawWeight(bone, x, y) {
  const r = bone.region
  if (!r) return 0
  const f = Math.max(1e-3, r.feather ?? 0)
  let w = smooth(-f, f, signedDistance(r.poly, x, y))
  if (w > 0 && bone.ramp) {
    const [ax, ay] = bone.ramp.from
    const [bx, by] = bone.ramp.to
    const dx = bx - ax
    const dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    w *= 1 - (1 - (bone.ramp.min ?? 0)) * t
  }
  return w
}

/**
 * 每个点的最终权重：列表里后面的骨骼优先，拿走自己那份（原始权重 × 前面还剩的），剩下的给更前面的；最后剩下的不动（钉在停留画面上）。
 * @returns {Float32Array[]} 每根骨骼一列，长度 = 点数
 */
export function skinWeights(bones, points) {
  const n = points.length / 2
  const out = bones.map(() => new Float32Array(n))
  for (let i = 0; i < n; i++) {
    const x = points[2 * i]
    const y = points[2 * i + 1]
    let left = 1
    for (let b = bones.length - 1; b >= 0; b--) {
      const w = rawWeight(bones[b], x, y) * left
      out[b][i] = w
      left -= w
    }
  }
  return out
}

/** 2×3 仿射矩阵 [a, b, c, d, e, f]：x' = a x + c y + e，y' = b x + d y + f。 */
const IDENTITY = [1, 0, 0, 1, 0, 0]
function mul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

/** 一根骨骼自己的变换：绕 pivot 缩放（sx, sy）、旋转（rot，度，顺时针为正——屏幕坐标 y 朝下）、再平移（tx, ty）。 */
export function localMatrix(pivot, p = {}) {
  const [px, py] = pivot
  const a = ((p.rot ?? 0) * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const sx = p.sx ?? 1
  const sy = p.sy ?? 1
  // T(pivot + t) · R · S · T(-pivot)
  const m = [cos * sx, sin * sx, -sin * sy, cos * sy, 0, 0]
  m[4] = px + (p.tx ?? 0) - (m[0] * px + m[2] * py)
  m[5] = py + (p.ty ?? 0) - (m[1] * px + m[3] * py)
  return m
}

/** 按父子关系算每根骨骼的世界矩阵（父骨骼要排在子骨骼前面）。 */
export function worldMatrices(bones, params = {}) {
  const byName = {}
  return bones.map((b) => {
    const local = localMatrix(b.pivot, params[b.name])
    const parent = b.parent ? byName[b.parent] : null
    const world = parent ? mul(parent, local) : local
    byName[b.name] = world
    return world
  })
}

/**
 * 眨眼：眼睛那块往眼皮线压扁（blink=1 时压到 1 - squash），离眼睛框越远影响越小。在蒙皮之前作用于静止位置。
 */
export function blinkOffset(eyes, x, y, blink) {
  if (!eyes || !blink) return 0
  let dy = 0
  for (let i = 0; i < eyes.lids.length; i++) {
    const [bx, by, bw, bh] = eyes.box[i]
    const [, ly] = eyes.lids[i]
    const fx = 1 - smooth(bw * 0.35, bw * 0.6, Math.abs(x - (bx + bw / 2)))
    const fy = 1 - smooth(bh * 0.4, bh * 0.65, Math.abs(y - (by + bh / 2)))
    const k = fx * fy
    if (k > 0) dy += (ly - y) * (eyes.squash ?? 0) * blink * k
  }
  return dy
}

/** 把静止的网格点按骨骼和眨眼变形，写进 out。 */
export function deform(rest, weights, worlds, out, { eyes = null, blink = 0 } = {}) {
  const n = rest.length / 2
  for (let i = 0; i < n; i++) {
    const x = rest[2 * i]
    const y = rest[2 * i + 1] + blinkOffset(eyes, rest[2 * i], rest[2 * i + 1], blink)
    let ox = 0
    let oy = 0
    let left = 1
    for (let b = 0; b < worlds.length; b++) {
      const w = weights[b][i]
      if (!w) continue
      const m = worlds[b]
      ox += w * (m[0] * x + m[2] * y + m[4])
      oy += w * (m[1] * x + m[3] * y + m[5])
      left -= w
    }
    out[2 * i] = ox + left * x
    out[2 * i + 1] = oy + left * y
  }
  return out
}

/**
 * 网格：cell 像素一格，只留有她的格子（alpha 是她那层的透明度，按行排的 Uint8 数组，宽 w 高 h）。
 * @returns {{ points: Float32Array, uvs: Float32Array, indices: Uint16Array|Uint32Array }}
 */
export function buildGrid(alpha, w, h, cell = 6) {
  const cols = Math.ceil(w / cell)
  const rows = Math.ceil(h / cell)
  const keep = new Uint8Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = Math.max(0, c * cell - 1)
      const y0 = Math.max(0, r * cell - 1)
      const x1 = Math.min(w, (c + 1) * cell + 1)
      const y1 = Math.min(h, (r + 1) * cell + 1)
      outer: for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (alpha[y * w + x] > 0) { keep[r * cols + c] = 1; break outer }
    }
  }
  const index = new Int32Array((cols + 1) * (rows + 1)).fill(-1)
  const pts = []
  const tris = []
  const vid = (c, r) => {
    const k = r * (cols + 1) + c
    if (index[k] < 0) { index[k] = pts.length / 2; pts.push(Math.min(w, c * cell), Math.min(h, r * cell)) }
    return index[k]
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!keep[r * cols + c]) continue
      const a = vid(c, r)
      const b = vid(c + 1, r)
      const d = vid(c, r + 1)
      const e = vid(c + 1, r + 1)
      tris.push(a, b, d, b, e, d)
    }
  }
  const points = new Float32Array(pts)
  const uvs = new Float32Array(pts.length)
  for (let i = 0; i < pts.length; i += 2) { uvs[i] = pts[i] / w; uvs[i + 1] = pts[i + 1] / h }
  const indices = points.length / 2 > 65535 ? new Uint32Array(tris) : new Uint16Array(tris)
  return { points, uvs, indices }
}

/** 不变色的颜色矩阵（4 行 5 列，最后一列是加的常数，0~1）。 */
export const NO_TINT = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]
/** 两个颜色矩阵之间插值。 */
export function mixTint(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t) }

// ---------------------------------------------------------------- WebGL

const VS = `
attribute vec2 aPos; attribute vec2 aUv;
uniform vec2 uSize; uniform vec2 uOrigin;
varying vec2 vUv;
void main() {
  vec2 p = (aPos + uOrigin) / uSize;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  vUv = aUv;
}`
const FS = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex; uniform sampler2D uHole;
uniform float uAlpha; uniform float uUseHole;
uniform float uWipe; uniform vec4 uEyeA; uniform vec4 uEyeB; uniform vec3 uLash; uniform float uLashW;
uniform mat4 uTint; uniform vec4 uTintAdd;
void main() {
  // 纹理按「没预乘」的颜色上传（UNPACK_PREMULTIPLY_ALPHA 关着）：有的环境（Electron）预乘标志不生效，再除一次透明度会让半透明的边发白
  vec4 c = texture2D(uTex, vUv);
  vec3 rgb = c.rgb;
  float a = c.a;
  if (uUseHole > 0.5) a *= 1.0 - texture2D(uHole, vUv).a;
  if (uWipe > 0.0 && uWipe < 1.0) {
    // 半闭眼：上眼皮（闭眼那块的肤色）从眼睛框顶上往下盖到 uWipe，边上一道睫毛线
    vec4 e = (abs(vUv.x - (uEyeA.x + uEyeA.z) * 0.5) < (uEyeA.z - uEyeA.x) * 0.5) ? uEyeA : uEyeB;
    float inX = step(e.x, vUv.x) * step(vUv.x, e.z);
    float lid = e.y + (e.w - e.y) * uWipe;
    float cover = inX * step(e.y, vUv.y) * (1.0 - smoothstep(lid - 0.0006, lid + 0.0006, vUv.y));
    float line = inX * (1.0 - smoothstep(uLashW * 0.5, uLashW, abs(vUv.y - lid))) * step(0.5, a);
    a *= cover;
    rgb = mix(rgb, uLash, line);
    a = mix(a, 1.0, line);
  }
  rgb = clamp((uTint * vec4(rgb, 1.0)).rgb + uTintAdd.rgb, 0.0, 1.0);
  a *= uAlpha;
  gl_FragColor = vec4(rgb * a, a);
}`

function compile(gl, type, src) {
  const s = gl.createShader(type)
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
  return s
}

function texture(gl, image) {
  const t = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, t)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return t
}

export function alphaOf(image) {
  const c = document.createElement('canvas')
  c.width = image.naturalWidth
  c.height = image.naturalHeight
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(image, 0, 0)
  const d = ctx.getImageData(0, 0, c.width, c.height).data
  const a = new Uint8Array(c.width * c.height)
  for (let i = 0; i < a.length; i++) a[i] = d[4 * i + 3]
  return a
}

/**
 * @param {HTMLCanvasElement} canvas 舞台上的一块，覆盖 rig.rect 四周再各放出 margin 像素
 * @param {object} rig rigs/<名>.json
 * @param {{ pose: HTMLImageElement, her: HTMLImageElement, hole?: HTMLImageElement, closed?: HTMLImageElement, poseOff?: HTMLImageElement, front?: HTMLImageElement, frontOff?: HTMLImageElement }} images 底片挖洞用 hole（比她大一圈），没有就用她自己
 */
export function createPuppet(canvas, rig, images, { margin = 48, cell = 6, scale = 1 } = {}) {
  const [, , w, h] = rig.rect
  canvas.width = Math.round((w + margin * 2) * scale)
  canvas.height = Math.round((h + margin * 2) * scale)
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true })
  if (!gl) throw new Error('没有 WebGL')
  const prog = gl.createProgram()
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS))
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS))
  gl.linkProgram(prog)
  gl.useProgram(prog)
  const loc = (n) => gl.getUniformLocation(prog, n)
  const aPos = gl.getAttribLocation(prog, 'aPos')
  const aUv = gl.getAttribLocation(prog, 'aUv')
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.getExtension('OES_element_index_uint')

  const tex = { pose: texture(gl, images.pose), her: texture(gl, images.her), hole: texture(gl, images.hole ?? images.her), poseOff: images.poseOff ? texture(gl, images.poseOff) : null, front: images.front ? texture(gl, images.front) : null, frontOff: images.frontOff ? texture(gl, images.frontOff) : null, closed: images.closed ? texture(gl, images.closed) : null }
  const grid = buildGrid(alphaOf(images.her), w, h, cell)
  const weights = skinWeights(rig.bones, grid.points)
  const pos = new Float32Array(grid.points.length)
  const quad = new Float32Array([0, 0, w, 0, 0, h, w, h])
  const quadUv = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])
  const buf = { pos: gl.createBuffer(), uv: gl.createBuffer(), idx: gl.createBuffer(), quad: gl.createBuffer(), quadUv: gl.createBuffer() }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.uv); gl.bufferData(gl.ARRAY_BUFFER, grid.uvs, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid.indices, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.quad); gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.quadUv); gl.bufferData(gl.ARRAY_BUFFER, quadUv, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW)
  const idxType = grid.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT

  gl.uniform2f(loc('uSize'), w + margin * 2, h + margin * 2)
  gl.uniform2f(loc('uOrigin'), margin, margin)
  gl.uniform1i(loc('uTex'), 0)
  gl.uniform1i(loc('uHole'), 1)
  const eyes = rig.eyes ?? {}
  if (eyes.box) {
    const uv = ([bx, by, bw, bh]) => [bx / w, by / h, (bx + bw) / w, (by + bh) / h]
    gl.uniform4fv(loc('uEyeA'), uv(eyes.box[0]))
    gl.uniform4fv(loc('uEyeB'), uv(eyes.box[1] ?? eyes.box[0]))
    gl.uniform3fv(loc('uLash'), (eyes.lash ?? [20, 14, 16]).map((v) => v / 255))
    gl.uniform1f(loc('uLashW'), (eyes.lashWidth ?? 1.6) / h)
  }
  gl.uniform1f(loc('uWipe'), 0)

  function setTint(m) {
    // 行优先的 4×5 → 列优先的 mat4 + 常数列
    gl.uniformMatrix4fv(loc('uTint'), false, [m[0], m[5], m[10], m[15], m[1], m[6], m[11], m[16], m[2], m[7], m[12], m[17], m[3], m[8], m[13], m[18]])
    gl.uniform4f(loc('uTintAdd'), m[4], m[9], m[14], m[19])
  }
  function attrib(b, l) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0) }

  /**
   * @param {{ bones?: Record<string, {rot?: number, tx?: number, ty?: number, sx?: number, sy?: number}>, blink?: number, tint?: number[], plate?: boolean }} frame
   */
  function draw(frame = {}) {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    setTint(frame.tint ?? NO_TINT)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.hole)
    // 1. 底片：停留画面挖掉她
    // offK：灯灭版姿势图（她不变、桌面椅子暗了）盖上来的程度，0~1 渐变
    const offK = tex.poseOff ? Math.max(0, Math.min(1, frame.offK ?? 0)) : 0
    const quadPass = (t, alpha, hole) => {
      gl.uniform1f(loc('uUseHole'), hole ? 1 : 0); gl.uniform1f(loc('uAlpha'), alpha)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t)
      attrib(buf.quad, aPos); attrib(buf.quadUv, aUv)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    if (frame.plate !== false) {
      if (offK < 1) quadPass(tex.pose, 1, true)
      if (offK > 0) quadPass(tex.poseOff, offK < 1 ? offK : 1, true)
    }
    // 2. 她
    const blink = frame.blink ?? 0
    deform(grid.points, weights, worldMatrices(rig.bones, frame.bones), pos, { eyes: rig.eyes, blink: (rig.eyes?.squash ?? 0) ? blink : 0 })
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos)
    attrib(buf.pos, aPos); attrib(buf.uv, aUv)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx)
    gl.uniform1f(loc('uUseHole'), 0)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.her)
    gl.drawElements(gl.TRIANGLES, grid.indices.length, idxType, 0)
    // 3. 闭眼：blink 不做半透明交叉淡化（会看到灰蒙蒙的两层眼睛）——0.3 以下睁着，0.3~0.8 上眼皮盖下一半，再往上整个换成闭眼
    if (tex.closed && blink >= 0.3) {
      const half = blink < 0.8
      gl.uniform1f(loc('uWipe'), half ? eyes.half ?? 0.5 : 1)
      gl.bindTexture(gl.TEXTURE_2D, tex.closed)
      gl.drawElements(gl.TRIANGLES, grid.indices.length, idxType, 0)
      gl.uniform1f(loc('uWipe'), 0)
    }
    // 4. 挡在她前面、不动的东西（椅背）
    if (tex.front) {
      if (offK < 1 || !tex.frontOff) quadPass(tex.front, 1, false)
      if (offK > 0 && tex.frontOff) quadPass(tex.frontOff, offK, false)
      gl.uniform1f(loc('uAlpha'), 1)
    }
  }
  return { draw, margin, grid, gl }
}

/** 按 rigs/<名>.json 把图都载进来。base 是 assets/room2/ 的地址。 */
export async function loadRig(base, name) {
  const rig = await (await fetch(`${base}rigs/${name}.json`)).json()
  const load = (src) => new Promise((resolve, reject) => {
    const im = new Image()
    im.decoding = 'sync'
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error(`载不进 ${src}`))
    im.src = `${base}${src}`
  })
  const none = Promise.resolve(null)
  const front = Boolean(rig.cut?.front)
  const [pose, her, hole, closed, poseOff, frontImg, frontOff] = await Promise.all([
    load(`${rig.pose}.png`),
    load(`rigs/${name}.her.png`),
    load(`rigs/${name}.hole.png`),
    rig.eyes?.closed ? load(rig.eyes.closed) : none,
    rig.off ? load(`${rig.off}.png`) : none,
    front ? load(`rigs/${name}.front.png`) : none,
    front && rig.off ? load(`rigs/${name}.front-off.png`) : none,
  ])
  return { rig, images: { pose, her, hole, closed, poseOff, front: frontImg, frontOff } }
}
