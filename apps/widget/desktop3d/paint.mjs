// 桌面挂件和灯塔画室里的啾啾用同一套颜料，看着才是同一个人。这里只管颜色，明暗和反光由两边照各自的光来。
// at 是模型上的位置，x 往她的左手边，y 往上，z 往她正前方。dye 是网格自带的底色，tone 是亮到几成，shadow 是落在上面的影子。

const linear = c => c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
// 受光时的肤色。两边原来亮到的颜色不一样，按各自的比例落到这一个上。
const complexion = linear([248, 216, 203])
export const toSkin = (...from) => {
  const base = linear(from)
  return `vec3(${complexion.map((v, i) => (v / base[i]).toFixed(3)).join()})`
}
// 反过来，从受光的肤色暗到这个颜色，要乘多少。
export const fromSkin = (...to) => `vec3(${linear(to).map((v, i) => (v / complexion[i]).toFixed(3)).join()})`

export const palette = /* glsl */ `
  // 照原画的四档颜色走，t 从暗到亮。
  vec3 rampOf(float t, vec3 deep, vec3 shade, vec3 mid, vec3 lit) {
    vec3 c = mix(deep, shade, smoothstep(0., .30, t));
    return mix(mix(c, mid, smoothstep(.26, .60, t)), lit, smoothstep(.58, 1., t));
  }
  // 手脚的暗面往珊瑚色走，不发灰。
  vec3 skinRamp(float t) { return rampOf(t, vec3(.50,.335,.34), vec3(.74,.585,.58), vec3(.955,.985,1.02), vec3(.985,1.13,1.20)); }
  // 白布的暗面偏紫。
  vec3 linenRamp(float t) { return rampOf(t, vec3(.27,.26,.41), vec3(.56,.54,.645), vec3(.86,.85,.87), vec3(.99,1.035,1.01)); }
  // 围裙上绣的小鲸鱼。
  float whaleOf(vec3 dye) { return smoothstep(.22, .40, dye.b - dye.r) * smoothstep(.18, .32, dye.g); }
  // 亮到快顶的时候才收一收，别把所有亮面压成同一档。
  vec3 underWhite(vec3 c) {
    float peak = max(max(c.r, c.g), c.b);
    return peak > .90 ? c * (1. - .01 / (peak - .80)) / peak : c;
  }
`

const ink = (...c) => `vec3(${linear(c).map(v => v.toFixed(4)).join()})`

export const tress = /* glsl */ `
  // 头顶上那一小片反光的颜色。
  const vec3 tressGlint = ${ink(116, 143, 196)};
  // 垂在身后的头发，从前面看到的是里层，当成在影子里，前面的发束靠它衬出来。过了肩膀就不算了，那里褪成了天蓝。
  // front 是这一面朝她正前方多少。
  float insideOf(vec3 at, float front) {
    return .85 * smoothstep(.05,.55,front) * (1. - smoothstep(-.35,.25,at.z)) * smoothstep(-.35,.45,at.y) * (1. - smoothstep(1.6,2.1,at.y));
  }
  // 照视频里的大肥鱼上色，网格自带的底色只拿来看这一根褪了多少。头顶到脸边是清亮的蓝，往红里多一点就发紫、发灰。
  // 长发从肩膀起慢慢褪成天蓝，到胳膊肘那么高就褪完了。前面分好绺的，垂到下巴底下的那一截也褪，别的只在梢上浅一点。
  // lock 是在第几绺上、走了几成（tresses.mjs）。
  vec3 tressDye(vec3 at, vec3 dye, vec4 lock) {
    float front = step(.5,lock.x), low = front * smoothstep(.42,.08,at.y);
    float faded = max(max(smoothstep(.045,.22,dye.g), .95 * smoothstep(.60,-.45,at.y)) * (1. - smoothstep(.2,.85,at.y)), low);
    vec3 color = mix(vec3(.0355,.0605,.166), vec3(.142,.268,.462), faded);
    return color * mix(vec3(1.), vec3(1.50,1.45,1.22), front * smoothstep(.45,1.,lock.y) * (1. - low));
  }
`

// 耳朵照视频里的大肥鱼上色：皮是偏紫的藏青，上沿靠耳根的地方有一小片亮的；底下的白绒像在影子里，是淡淡的蓝紫，几道褶子若有若无。
// plume 是 ears.mjs 给每个点记的：离耳根多远，横着在哪（皮 0 到 1，白绒 1 到 2），在一片绒的哪里，是不是正面。
export const fin = /* glsl */ `
  vec3 paintFin(vec4 plume, float tone, float shadow) {
    float far = plume.x, across = plume.y, down = across - 1.;
    vec3 skin = mix(${ink(43, 47, 90)}, ${ink(55, 49, 88)}, smoothstep(.1, .95, far));
    float glint = smoothstep(.05, .10, across) * (1. - smoothstep(.17, .27, across)) * max(smoothstep(.20, .27, far) * (1. - smoothstep(.34, .56, far)), .7 * smoothstep(.61, .65, far) * (1. - smoothstep(.69, .76, far)));
    skin = mix(skin, ${ink(122, 116, 158)}, .62 * glint * plume.w) * (.78 + .34 * tone);
    float fold = smoothstep(.0, .5, plume.z) * (1. - smoothstep(.5, 1., plume.z));
    vec3 plush = mix(${ink(168, 171, 205)}, ${ink(211, 214, 234)}, smoothstep(.02, .48, down) * (.62 + .38 * fold)) * (.86 + .16 * tone);
    // 耳根压在头发底下，挨着头发的那一截暗一些，再往里和头发一个颜色，才像是从里面长出来的，发丝缝里也不会露白。
    float rooted = 1. - smoothstep(.04, .25, far);
    plush = mix(plush * mix(vec3(1.), vec3(.44,.47,.62), rooted), ${ink(48, 56, 108)}, 1. - smoothstep(-.005, .06, far));
    return (across > 1. ? plush : skin * (1. - .26 * rooted)) * (1. - .18 * shadow);
  }
`

// 鞋口沿用模型的绘图标尺，纵坐标从头顶向下，每个模型单位对应 200 个绘图单位。
export const shoe = /* glsl */ `
  vec3 paintShoe(vec3 at, float tone, float shadow) {
    // 区分鞋口、搭带和鞋底，鞋里的白袜不再糊成一道反光。
    vec2 p = vec2(abs(at.x)*200.,701. - at.y*200.);
    float atToe = smoothstep(109.,132.,at.z * 200.);
    float dx = abs(p.x - 74.);
    float opening = (1. - smoothstep(34.,39.,dx)) * smoothstep(1302.,1308.,p.y) *
      (1. - smoothstep(1336.,1341.,p.y + .0045*dx*dx));
    float strap = 1. - smoothstep(4.7,6.3,abs(p.y - 1320. + .0018*dx*dx));
    float sole = smoothstep(1382.,1388.,p.y);
    vec3 leather = mix(vec3(.026,.033,.10),vec3(.011,.014,.041),sole);
    vec3 sock = vec3(.672,.641,.763);
    vec3 color = mix(leather, sock, atToe * opening * (1. - strap));
    return color * mix(vec3(.54,.55,.68),vec3(1.23,1.21,1.25),tone) * (1. - shadow * vec3(.26,.27,.22));
  }
`
