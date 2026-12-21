/**
 * 坐姿原画 sit-4（296 × 404）。坐骨固定，腿从膝下摆，头绕颈部转。
 * 保留原画的鳍耳、头发和服装。手腕、手指与平板在同一坐标系里换握，笔尖留在屏幕后。
 */
const CX = 148
const HEIGHT = 410
const WIDTH = HEIGHT * 240 / 250

function device(p) {
  return { x: CX - 4 * p.writing, y: 274 - 27 * p.lift + p.breath, angle: p.tilt }
}

// 反算到平板的局部坐标。边缘多留一点，避免她正在动时难以点中。
export function tabletHit(p, box, x, y) {
  if (!box.width || !box.height) return false
  const d = device(p)
  const dx = (x - box.left) * WIDTH / box.width - WIDTH / 2 + CX - d.x
  const dy = (y - box.top) * HEIGHT / box.height - 2 - d.y
  const c = Math.cos(d.angle), s = Math.sin(d.angle)
  return Math.abs(c * dx + s * dy) < 70 && Math.abs(c * dy - s * dx) < 44
}

function part(c, x, y, angle, draw) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  draw()
  c.restore()
}
function shape(c, outline, fill, stroke, width = 1.25) {
  const path = typeof outline === 'string' ? new Path2D(outline) : outline
  if (fill) { c.fillStyle = fill; c.fill(path) }
  if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(path) }
}
function tint(c, y0, y1, ...colors) {
  const g = c.createLinearGradient(0, y0, 0, y1)
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}
function oval(c, x, y, w, h, fill) {
  c.beginPath()
  c.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
  c.fillStyle = fill
  c.fill()
}
function rounded(c, x, y, w, h, r, fill, stroke) {
  const path = new Path2D()
  path.roundRect(x, y, w, h, r)
  shape(c, path, fill, stroke)
}
function cut(c, image, mask) {
  c.save()
  c.clip(mask)
  c.drawImage(image, 0, 0)
  c.restore()
}

// 同一原画反复使用的轮廓只建一次；无图形环境时仍可引用本模块做动作测试。
let contours
function masks() {
  return contours ??= {
    torso: new Path2D('M0 180 L50 180 L57 156 L86 185 L101 222 Q148 238 196 222 L210 185 L239 156 L246 180 H296 V352 H176 V325 H120 V352 H0Z'),
    left: new Path2D('M120 331 Q118 306 134 305 Q148 306 148 320 V405 H110 V334Z'),
    right: new Path2D('M148 320 Q150 301 166 306 Q177 311 176 331 L184 335 V405 H148Z'),
    head: new Path2D('M0 0 H296 V94 H232 L225 119 L229 140 Q257 209 216 239 L210 212 L200 209 Q192 225 148 229 Q111 228 95 208 L85 216 L78 239 Q42 202 69 139 L68 110 L64 95 H0Z'),
    earL: new Path2D('M0 91 H66 L72 114 L68 142 L53 181 H0Z'),
    earR: new Path2D('M296 91 H231 L224 118 L227 144 L244 184 H296Z'),
  }
}

function body(c, img, p) {
  const m = masks()
  // 裙摆在小腿后面，抬脚时鞋尖顺势向外转，腿的投影稍短。
  oval(c, 148, 331, 38, 14, '#202848')
  // 抬头时露出的鬓发和颈部。底层不留原来的下巴，避免出现两道轮廓线。
  shape(c, 'M59 176 H237 L209 227 L148 235 L88 228Z', '#242c51')
  shape(c, 'M122 207 H174 L162 228 L148 234 L133 228Z', '#dc9781')
  cut(c, img, m.torso)
  for (const side of [-1, 1]) {
    const x = CX + side * 15
    const kick = p.kick * (side < 0 ? 1 : .27)
    part(c, x, 320, -side * kick * .29, () => {
      c.scale(1, 1 - kick * .16)
      c.translate(-x, -320)
      cut(c, img, side < 0 ? m.left : m.right)
    })
  }
  // 原坐姿把双手搁在膝上。换握时露出的是下面的白围裙和两处褶皱。
  shape(c, 'M106 265 Q145 279 191 265 L189 289 Q196 292 192 297 Q193 302 185 302 Q180 306 173 303 Q167 307 161 304 Q154 308 148 305 Q140 308 135 304 Q125 307 120 303 Q111 305 109 300 L105 296Z',
    tint(c, 269, 305, '#b7bdd3', '#e4e6f7', '#fffcfa', '#e4dfe7'), '#676079', .9)
  shape(c, 'M113 290 Q149 303 183 290 M119 295 L116 300 M130 298 L129 303 M163 298 L165 303 M177 295 L179 301', null, '#bab8ca', 1.5)
}

function eye(c, img, p, side) {
  // 眼珠取自原画，两边共享相同的视线方向。闭眼时上下眼睑真正合拢。
  const x = 148.5 + side * 31.9
  const mirror = -side
  part(c, x, 185, 0, () => {
    c.scale(mirror, 1)
    shape(c, 'M-25 -3 L-23 -9 Q-9 -25 10 -16 Q16 -13 16 2 L15 12 Q3 18 -10 12 L-21 6Z',
      tint(c, -17, 14, '#ffddcb', '#ffecdb', '#ffefdd', '#ffe3d5'))
    const lid = 1 - p.blink
    const high = 5 - (26 - p.gazeY * 1.95) * lid
    const corner = 4 - lid * (6 - p.gazeY * .38)
    const upper = 'M-20 ' + corner + ' C-15 ' + high + ' 6 ' + (high - 3) + ' 13 ' + (5 - lid * (14 - .86 * p.gazeY))
    const opening = new Path2D(upper + ' Q16 ' + (6 + 8 * lid) + ' 0 ' + (6 + 8 * lid) + ' Q-14 ' + (6 + 8 * lid) + ' -20 ' + corner + 'Z')
    if (lid > .08) {
      shape(c, opening, tint(c, -10, 10, '#aaa5b8', '#fffaff', '#fff'))
      c.save()
      c.clip(opening)
      const dx = mirror * p.gazeX, dy = p.gazeY
      c.translate(dx, dy)
      c.beginPath()
      c.ellipse(0, .5, 12.1, 13.1, 0, 0, 2 * Math.PI)
      c.clip()
      c.scale(mirror, 1)
      c.drawImage(img, x - 12.2, 172.5, 24.4, 26, -12.2, -12.5, 24.4, 26)
      oval(c, -5, -6, 2.7, 2.8, '#fff')
      c.restore()
    }
    shape(c, upper, null, '#3a222f', 1.8 + 2.7 * lid)
    shape(c, 'M-23 ' + (corner - 2) + ' Q-19 ' + (corner + 2) + ' -15 ' + (corner - 2 - 5 * lid), null, '#291a28', 2.4)
  })
}

function head(c, img, p) {
  const m = masks()
  part(c, CX, 222 + p.nod + p.breath, p.roll, () => {
    c.translate(-CX, -222)
    for (const side of [-1, 1]) {
      const x = CX + side * 81
      const flap = (p.side === side ? p.ear : p.ear * .33) + p.sway
      part(c, x, 124, -side * flap, () => {
        c.translate(-x, -124)
        cut(c, img, side < 0 ? m.earL : m.earR)
      })
    }
    cut(c, img, m.head)
    eye(c, img, p, -1)
    eye(c, img, p, 1)
    if (p.look > .1) {
      part(c, CX, 212, 0, () => {
        c.scale(1, p.look)
        shape(c, 'M-8 -1 Q0 3 8 -1 Q1 13 -8 -1Z', '#f28989', '#a75056', .95)
      })
    }
    // 屏幕的反光只落在下巴附近。
    const g = c.createRadialGradient(CX, 224, 0, CX, 224, 47)
    g.addColorStop(0, 'rgba(153,225,255,' + (.12 + .24 * p.lift) + ')')
    g.addColorStop(1, 'rgba(179,222,255,0)')
    oval(c, CX, 219, 52, 41, g)
  })
}

function slate(c) {
  rounded(c, -60, -34, 120, 73, 8, '#384460', '#202848')
  rounded(c, -60, -37, 120, 73, 8, tint(c, -37, 37, '#bfcfe8', '#93a9cc', '#687ea7'), '#323959')
  shape(c, 'M-57 -31 Q-56 -35 -50 -35 H51', null, '#e1efff', 1.5)
  rounded(c, -55, -32, 18, 11, 5.5, '#596d95')
  for (const x of [-49.5, -42]) {
    oval(c, x, -26.5, 3, 3, '#1e2b50')
    oval(c, x - .6, -27.5, .9, .9, '#c3e5ff')
  }
  // 平板背面的鲸鱼徽记。
  shape(c, 'M-16 2 C-14 -10 0 -10 5 -3 Q11 5 15 0 Q10 -1 10 -6 Q15 -7 17 -3 Q20 -6 23 -4 Q23 1 18 2 C14 15 -16 13 -16 2Z', '#c2e6ff', '#6382b1', 1)
  oval(c, -10, 0, 1.1, 1.2, '#426798')
  shape(c, 'M-9 -11 Q-10 -15 -14 -15 M-7 -11 Q-6 -16 -3 -16', null, '#def5ff', 1.6)
}

const outline = '#885b67'
function arm(c, side, x, y) {
  const shoulder = CX + side * 32
  const elbowX = x + side * 8
  // 手腕在屏幕后。上臂和肘部之间用连续曲线连接，肘尖随着换握走。
  const elbowY = Math.max(265, y + 16)
  const armPath = 'M' + shoulder + ' 262 Q' + elbowX + ' ' + (elbowY + 21) + ' ' + x + ' ' + y
  shape(c, armPath, null, outline, 18)
  shape(c, armPath, null, tint(c, 255, 298, '#ffdac4', '#ffe9d7', '#f8bfae'), 15.5)
}
function grip(c, x, y, side, angle) {
  part(c, x, y, angle, () => {
    c.scale(-side, 1)
    shape(c, 'M-7 10 C-16 4 -12 -8 -7 -12 Q-2 -16 6 -13 Q11 -11 9 -8 Q14 -6 11 -2 Q14 0 10 3 Q10 7 5 8 L-2 12 Q-5 12 -7 10Z',
      tint(c, -14, 12, '#fff1dd', '#ffe2ca', '#ffbcaa'), outline, 1.25)
    shape(c, 'M1 -8 Q6 -9 9 -8 M2 -3 Q7 -4 11 -2 M2 2 Q7 1 10 3', null, '#cf857b', 1)
  })
}
function handsAndDevice(c, p) {
  const d = device(p)
  // 手指和圆角平板共享一次旋转。左手划屏，写评论时右手握笔。
  const hands = [-1, 1].map(side => {
    const pen = side > 0 ? p.writing : 0
    const swipe = side < 0 ? p.scroll : 0
    const u = side * (60 - 12 * swipe + 9 * pen) + (side > 0 ? p.penX : 0)
    const v = 9 - 45 * swipe - 21 * pen + (side > 0 ? p.penY : 0)
    const x = d.x + u * Math.cos(d.angle) - v * Math.sin(d.angle)
    const y = d.y + u * Math.sin(d.angle) + v * Math.cos(d.angle)
    return { side, u, v, x, y, pen, swipe }
  })
  for (const h of hands) arm(c, h.side, h.x, h.y)
  part(c, d.x, d.y, d.angle, () => {
    const right = hands[1]
    if (right.pen > .01) {
      part(c, right.u, right.v, .65 + p.penX * .02, () => {
        c.scale(1, right.pen)
        rounded(c, -3.4, -55, 6.8, 78, 3.4, '#f2fbff', '#415481')
        rounded(c, -3.5, -48, 7, 6, 1, '#64b2de')
      })
    }
    const left = hands[0]
    if (left.swipe > 0) {
      part(c, left.u, left.v, .9, () => {
        c.scale(1, left.swipe)
        rounded(c, -5, -23, 10, 23, 5, '#ffe3cc', outline)
      })
    }
    slate(c)
    for (const h of hands) grip(c, h.u, h.v, h.side, h.side * .14 - h.swipe * .55)
  })
}

export function drawTablet(c, image, p) {
  c.clearRect(0, 0, c.canvas.width, c.canvas.height)
  c.save()
  c.scale(c.canvas.width / WIDTH, c.canvas.height / HEIGHT)
  c.translate(WIDTH / 2 - CX, 2)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  body(c, image, p)
  head(c, image, p)
  handsAndDevice(c, p)
  c.restore()
}
