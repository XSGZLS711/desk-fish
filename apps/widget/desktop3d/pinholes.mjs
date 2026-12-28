// 脸的网格上有几个针眼大的破洞，在外眼角后面、左边眉梢底下和眉心。走近了，或者刘海荡开，会露出底下的头发，像长了颗痣。
// 洞口一圈的点捏到一处，洞就合上了。模型文件不改，桌面和灯塔画室载入时各补一遍。
// 每个洞的中心和大小，按模型的单位。
const holes = [[.813, .924, .947, .048], [-.817, .930, .951, .055], [.757, .987, 1.015, .028], [-.751, .992, 1.020, .022], [.559, 1.035, 1.193, .015], [-.056, .910, 1.330, .056]]

export function closePinholes({ attributes: { position: p } }) {
  for (const [x, y, z, r] of holes) {
    const rim = []
    for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) < r) rim.push(i)
    const middle = [0, 1, 2].map(k => rim.reduce((sum, i) => sum + p.getComponent(i, k), 0) / rim.length)
    for (const i of rim) p.setXYZ(i, ...middle)
  }
}
