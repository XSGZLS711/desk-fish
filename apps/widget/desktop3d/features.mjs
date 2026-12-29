// 嘴和眉毛的画法，桌面挂件和灯塔房间里的她用同一份。都接在 portrait.mjs 那张脸的着色程序上。
// 单位和 portrait.mjs 一样：x 从鼻梁起，y 从头顶往下，200 个单位是模型里的 1。
const { max, min } = Math
const mix = (a, b, k) => a + (b - a) * k
const clamp = (x, a, b) => min(b, max(a, x))

// 脸上另外加的量，平时全为零。
export const plain = Object.freeze({
  browL: 0, browR: 0, // 眉毛抬多高，正数往上
  knitL: 0, knitR: 0, // 正数眉头往下压，负数眉头往上提
  lidL: 0, lidR: 0, // 眼皮再合上多少，负数睁大
  lookX: 0, lookY: 0, // 眼珠往画面右边、往下偏多少
  pupil: 0, shine: 0, flush: 0, // 瞳孔放大、眼里的光变亮、脸红
  wide: 0, lift: 0, open: 0, round: 0, cat: 0, wave: 0, skew: 0, side: 0, // 嘴
})

// 闭着是一条线，张开是两条线夹着的一块，小圆口是一个椭圆。x 从左嘴角 -1 到右嘴角 1，往下为正。
// ink 是线的一半多粗，taper 是到嘴角细去几成，lines、deep 是线和嘴里从深到浅的颜色。
const rgb = c => `vec3(${c.map(v => v.toFixed(3)).join()})`
const lips = ({ ink = 1.35, taper = .35, lines = [[.42, .22, .23], [.70, .40, .39]], deep = [[.80, .43, .43], [.93, .60, .57]] } = {}) => /* glsl */ `
  uniform vec4 lipSize; // 半宽、嘴角翘多高、张开多高、多圆
  uniform vec4 lipShape; // 猫嘴、波浪、歪、往旁边偏
  uniform vec2 lipMore; // 往下移、几成像一只小碗
  uniform float flush;

  float lipTop(float x) {
    float u = x * x, line = lipSize.y * (.38 - u) + lipShape.x * (sqrt(abs(sin(3.14159 * x)) + .004) - .56);
    // 小碗的沿是平的，正中略略拱起，两个嘴角尖尖地翘着。
    line += lipMore.y * lipSize.z * (-.05 + .27 * u - .28 * u * u);
    return line + lipShape.y * sin(7.2 * x) - lipShape.z * x;
  }
  // 下唇从两个嘴角往下兜成一个弯，次方越小兜得越方，像碗底。
  float lipBend() { return .46 - .10 * lipMore.y; }
  float lipLow(float x) { return lipTop(x) + lipSize.z * pow(max(0., 1. - x * x), lipBend()); }
  vec3 mouthOn(vec3 skin) {
    vec2 q = vec2(portrait.x - lipShape.w, portrait.y - 625. - lipMore.x);
    if (abs(q.x) > 64. || abs(q.y) > 64. || portrait.z < 200.) return skin;
    float w = lipSize.x, x = clamp(q.x / w, -1., 1.), top = lipTop(x), low = lipLow(x), aa = max(.7, .6 * fwidth(portrait.y));
    // 离嘴唇多远，嘴里面是负数。线斜着走时按斜率折算，猫嘴和笑脸的粗细才一样。
    float a = max(-1., x - .03), b = min(1., x + .03), run = w * (b - a), tilt = (lipTop(b) - lipTop(a)) / run;
    float over = (top - q.y) / sqrt(1. + tilt * tilt);
    float under = (q.y - low) / sqrt(1. + pow((lipLow(b) - lipLow(a)) / run, 2.));
    float past = max(0., abs(q.x) - w), d = max(over, under);
    d = past > 0. ? length(vec2(past, max(0., d))) : d;
    // 张大了，两边的下唇差不多是直着往下的，按斜率折算会拖出一道毛边，改照弯成的那个圈量。
    float sink = 1. / lipBend(), deep = max(0., q.y - top) / max(1., lipSize.z), steep = sink * pow(deep + 1e-4, sink - 1.) / max(1., lipSize.z);
    float bowl = (pow(deep + 1e-4, sink) + q.x * q.x / (w * w) - 1.) / max(1e-3, length(vec2(2. * q.x / (w * w) - steep * tilt, steep)));
    d = mix(d, past > 0. ? length(max(vec2(0.), vec2(bowl, over))) : max(over, bowl), smoothstep(4., 9., lipSize.z));
    vec2 r = vec2(w, max(2., .5 * lipSize.z));
    float k = length(q / r), ring = k < .001 ? -min(r.x, r.y) : k * (k - 1.) / length(q / (r * r));
    d = mix(d, ring, lipSize.w);
    top = mix(top, -r.y * sqrt(max(0., 1. - x * x)), lipSize.w);
    low = mix(low, r.y * sqrt(max(0., 1. - x * x)), lipSize.w);
    float gap = low - top;
    vec3 cave = mix(${deep.map(rgb).join()}, (q.y - top) / max(1., gap));
    // 舌头从下面拱起来一块。
    float hump = lipLow(0.) * (1. - lipSize.w) + r.y * lipSize.w - lipSize.z * .46 * max(0., 1. - pow(q.x / (.74 * w), 2.));
    vec3 tongue = mix(vec3(.975, .690, .660), vec3(.945, .600, .575), smoothstep(0., .5 * lipSize.z, q.y - hump));
    cave = mix(cave, tongue, smoothstep(-aa, aa, q.y - hump) * smoothstep(9., 17., lipSize.z));
    // 小碗里粉粉的一片，只有两个嘴角底下各有一小角是深的。
    float nook = (abs(x) - .60) / .40 - (q.y - top) / max(1., .40 * lipSize.z);
    cave = mix(cave, mix(vec3(.955, .650, .618), vec3(.520, .240, .250), smoothstep(-.12, .12, nook)), .9 * lipMore.y);
    skin = mix(skin, cave, smoothstep(aa, -aa, d) * smoothstep(1., 4., lipSize.z));
    float body = ${ink.toFixed(3)} * (1. - ${taper.toFixed(3)} * smoothstep(.45, 1., abs(x)) * (1. - lipSize.w)), ink = 1. - smoothstep(body - aa, body + aa, abs(d));
    skin = mix(skin, mix(${lines.map(rgb).join()}, smoothstep(8., 24., lipSize.z) * mix(smoothstep(top, low, q.y), smoothstep(.6, 1.05, deep), lipMore.y)), ink);
    return skin;
  }
`

// 在着色程序里换掉一句，那句不在了就报错，免得悄悄没接上。
export function swap(text, from, to) {
  if (!text.includes(from)) throw new Error('portrait.mjs 改过了，接不上：' + from)
  return text.replace(from, to)
}

// 把 portrait.mjs 那张脸的嘴换成上面这一张，顺带能脸红。
export function withMouth(text, style) {
  text = swap(text, 'vec3 complexion() {', lips(style) + '\n  vec3 complexion() {')
  text = swap(text, 'skin = mix(skin,lips,fill);', `skin = mix(skin, vec3(.985, .47, .5), flush * (.62 * spot(p - vec2(106., 602.), vec2(46., 22.)) + .2 * spot(p - vec2(0., 582.), vec2(60., 10.))));
    skin = mouthOn(skin);`)
  return swap(text, 'skin += vec3(.0,.051,.048) * spot(p-vec2(0.,617.3),vec2(8.,1.85));', '')
}

// 嘴此刻画成什么样，写进 lips 用的那几个量。p 是动作里的，f 是脸上另外加的，见 plain。
export function mouth({ lipSize, lipShape, lipMore }, p, f) {
  const { smile = 0, laugh = 0, parted = 0, round = 0, start = 0, intent = 0, yawn = 0 } = p
  const circle = clamp(max(round, yawn, f.round), 0, 1), lift = 2.6 + 4.6 * smile + 2.4 * laugh - 8 * intent + .6 * f.lift
  const part = 25 * parted + 17 * laugh + f.open
  // 笑着张开嘴时照视频里的，张得圆圆的像一只小碗。吓一跳、打哈欠是圆的，皱着眉张嘴是撇着的，都不算。
  const bowl = clamp((lift - 3) / 4, 0, 1) * (1 - circle) * clamp((part - 3) / 9, 0, 1)
  const gape = part + bowl * min(1.2 * part, max(0, 43 - part))
  // 她的嘴很小，闭着只有一点点弯，张开、笑出声时才跟着变宽。
  const wide = 10 + 5 * smile + 6 * laugh - 2 * intent + .32 * gape
  lipSize.value.set(
    max(6, min(29, mix(mix(wide, 10.5 + 4.5 * start, round), 19, yawn) + .6 * f.wide)),
    lift * (1 - mix(.7 * clamp(gape / 40, 0, 1), 1, bowl)),
    clamp(mix(gape + 10 * start * round, 45, yawn), 0, 46),
    circle)
  lipShape.value.set(f.cat, f.wave, f.skew, f.side)
  lipMore.value.set(5 * yawn - (.34 + .36 * bowl) * gape * (1 - circle), bowl)
}

// 一道眉毛。at 是脸上的一点，rest 是平时多高，bold 是最粗的地方多粗。返回离眉毛的中线多远、那里有多粗。
export const browLine = /* glsl */ `
  uniform vec4 brows; // 左右各抬多高，眉头各压多低。左右都是她自己的左右
  vec2 browAt(vec2 at, float rest, float bold) {
    float left = step(0., at.x), raise = mix(brows.y, brows.x, left), knit = mix(brows.w, brows.z, left);
    // u 从眉头到眉梢，平平的，到梢上才弯下来。压眉头时眉毛往中间挤。
    float x = abs(at.x) + 4. * max(0., knit), u = (x - 50.) / 78.;
    float line = rest - raise - 7. * u + 21.5 * u * u + knit * (15. - 27. * u);
    float slope = (43. * u - 7. - 27. * knit) / 78.;
    float d = (at.y - line) / sqrt(1. + slope * slope);
    float past = max(0., max(-u, u - 1.)) * 78.;
    return vec2(length(vec2(past, d)), mix(.34 * bold, bold, smoothstep(0., .22, u) * smoothstep(1.06, .4, u)));
  }
`
