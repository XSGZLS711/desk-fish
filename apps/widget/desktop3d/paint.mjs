// 桌面挂件和灯塔画室里的啾啾用同一套颜料，看着才是同一个人。这里只管颜色，明暗由两边照各自的光算好了交进来。
// at 是模型上的位置，dye 是网格自带的底色，key 是左上方的主光正对着多少，tone 是亮到几成，shadow 是落在上面的影子。
// n 是朝向，x 往她的左手边，y 往上，z 往镜头。

const linear = c => c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
// 受光时的肤色。两边原来亮到的颜色不一样，按各自的比例落到这一个上。
const complexion = linear([246, 205, 188])
export const toSkin = (...from) => {
  const base = linear(from)
  return `vec3(${complexion.map((v, i) => (v / base[i]).toFixed(3)).join()})`
}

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

export const hair = /* glsl */ `
  // 垂在身后的头发，从前面看到的是里层，当成在影子里，前面的发束靠它衬出来。front 是这一面朝她正前方多少。
  float insideOf(vec3 at, float front) {
    return .85 * smoothstep(.05,.55,front) * (1. - smoothstep(-.35,.25,at.z)) * smoothstep(-.9,.1,at.y) * (1. - smoothstep(1.6,2.1,at.y));
  }

  vec3 paintHair(vec3 at, vec3 dye, vec3 n, float key, float tone, float shadow) {
    // 覆盖底色里的环状反光，保留发梢从夜蓝到浅蓝的渐变。
    float x = at.x, y = at.y;
    // 前发和后发共用材质，在额前保留柔和的夜蓝色与短笔触，脸颊下方再过渡到侧发。
    float fringe = smoothstep(.48,.87,at.z) * smoothstep(.75,.89,y) * (1. - smoothstep(2.4,2.53,y));
    float crown = smoothstep(.33,1.05,y);
    // 头顶是夜蓝，红和绿要压得低，多一点就发灰。发梢越浅越往紫里带，原画是蓝紫色，不是天蓝。
    vec3 ends = dye * vec3(mix(.78,1.04,smoothstep(.05,.30,dye.g)),.96,1.);
    vec3 color = mix(ends, vec3(.035,.041,.146), .98 * crown);
    float light = .53*tone + .30*smoothstep(-.17,.16,key) + .17*smoothstep(.56,.79,key);
    vec3 ink = color * mix(vec3(.32,.34,.53), vec3(1.80,1.75,1.70), light);
    ink += vec3(.002,.003,.010);
    // 越往发带底下越深。
    ink *= 1. - vec3(.30,.30,.21) * smoothstep(1.86,2.70,y) * (1. - smoothstep(2.77,3.,y));
    // 上层发束向发根收拢，发尾用更长的弧线。笔触贴在发束上，随头转动。
    float u = x*(1. + .41*(y - 1.71)) + .024*y - .083*sin(2.6*y + .7*x);
    float swept = x*(1. + .54*(y - 1.71)) + .071*y - .073*sin(2.86*y + .73*x) - .047;
    float flow = mix(x + clamp(x*2.,-1.,1.)*.28*sin(y*2.94 - .045) + .18*at.z, swept, crown);
    flow = mix(flow, mix(x + .19*sin(y*3.06 + .53*x) + .13*at.z, u, crown), fringe);
    float split = .51*sin(19.*flow+.42*y) + .28*sin(34.*flow+1.18*y) + .21*sin(63.*flow+1.41*y);
    ink *= 1. + split * mix(mix(.127,.115,crown),mix(.107,.098,crown),fringe);
    float narrow = sin(34.*flow + 2.33*y + .78*sin(13.*flow));
    ink *= 1. - .073 * smoothstep(.79,1.,narrow) * smoothstep(-.64,.78,sin(7.*flow-4.*y));
    ink *= mix(.80,1.,smoothstep(.06,.58,abs(n.z)));
    ink *= 1. - shadow * vec3(.42,.40,.24);
    // 脸庞的发梢被肤色映暖，耳下和肩边带少量天光。
    float temple = smoothstep(.43,1.25,at.z) * (1. - smoothstep(.77,1.02,abs(x)));
    float rim = (1. - smoothstep(.84,1.53,y)) * smoothstep(.39,.78,y) * temple * (1. - fringe);
    ink = mix(ink, vec3(.184,.113,.243), rim * (.63+.18*split));
    float sky = smoothstep(.95,1.53,abs(x)) * (1. - smoothstep(.65,1.37,y)) * smoothstep(-.82,.21,y);
    ink += sky * vec3(.017,.023,.047) * (.8 + .6*split);
    // 肩旁的细束在转弯处接到浅蓝。
    float bend = smoothstep(1.27,1.91,abs(x)) * (1. - smoothstep(.0,.56,abs(y+.28)));
    ink += vec3(.025,.035,.092) * bend * (.74 + .35*split);
    float lift = smoothstep(1.41,1.8,abs(x)) * smoothstep(-.84,-.43,y) * (1. - smoothstep(-.34,.04,y));
    ink += vec3(.041,.035,.091) * lift * smoothstep(-.06,.76,2.*n.x*sign(x) + n.y);
    float curl = smoothstep(2.76,3.29,y) * (1. - smoothstep(-.44,.18,x));
    ink += vec3(.017,.017,.038) * curl * smoothstep(.31,.85,key);
    // 刘海上那道淡紫色的反光。疏密不同的短簇，沿刘海的弧度留出断口。
    float v = y - (1.71 + .199*x*x + .032*sin(4.*x) + .08*(at.z - 1.16));
    vec4 sections = (vec4(u) - vec4(-.76,-.14,.42,1.03)) / vec4(.19,.34,.176,.235);
    float tuft = dot(vec4(.78,.87,.55,.79), 1. - smoothstep(vec4(.32),vec4(1.),abs(sections)));
    tuft *= .85 + .15*sin(32.*u + 1.12*cos(12.*u));
    float tip = .5 + .5*cos(79.*u + .9*sin(32.*u));
    float brush = .013 + tuft * (.059 + .055*tip);
    float edge = abs(v + .015*sin(27.*u) + .009*sin(64.*u) - .012*tip) - brush*1.35;
    float aa = max(.009,.5*fwidth(edge));
    float stroke = (1. - smoothstep(-aa,aa,edge)) * smoothstep(.0,.93,tuft);
    float bleed = (1. - smoothstep(.04,.195,abs(v))) * (.22 + .72*tuft);
    float front = smoothstep(.49,.99,at.z) * (1. - smoothstep(1.11,1.31,abs(x)));
    return ink + vec3(.30,.245,.41) * front * (stroke * (.60+.40*tip) + .18*bleed) * (.62 + .38*tone);
  }
`

// 鳍耳和鞋口沿用模型的绘图标尺，纵坐标从头顶向下，每个模型单位对应 200 个绘图单位。
export const fin = /* glsl */ `
  vec3 paintFin(vec3 at, float tone, float shadow) {
    // 两侧鳍耳的渐变和小光点来自立绘，覆盖模型上被拉长的旧白斑。
    vec2 p = vec2(abs(at.x)*200.,701. - at.y*200.);
    float h = p.y - .16 * (p.x - 309.);
    vec3 dye = mix(vec3(.030,.035,.125),vec3(.052,.066,.215),smoothstep(300.,386.,h));
    dye = mix(dye,vec3(.125,.265,.640),smoothstep(350.,412.,h));
    dye = mix(dye,vec3(.36,.64,.93),smoothstep(387.,423.,h));
    float dot1 = 1. - smoothstep(3.1,5.6,length(p-vec2(296.,333.)));
    float dot2 = 1. - smoothstep(1.6,3.4,length(p-vec2(313.,345.)));
    vec3 ink = dye * (.72 + .36*tone) * (1. - .16*shadow);
    return mix(ink, vec3(.76,.86,1.), (.706*dot1 + .55*dot2) * smoothstep(.015,.095,at.z));
  }
`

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

// 描边多宽、什么颜色，宽按模型的单位算。手指挨在一起时颜色一样，全靠线分开，手臂和手的线比腿上的深一点。
const lines = {
  arm: [.008, 0xa4645a],
  skin: [.008, 0xbd7c70],
  lace: [.009, 0xa99bb5],
  hair: [.0132, 0x1e2143],
  other: [.0132, 0x29264e],
}
export function lineOf({ name, material }) {
  const kind = /^3[01]__/.test(name) ? 'arm' : { 暖瓷: 'skin', 蕾丝: 'lace', 夜蓝: 'hair' }[material.name.slice(0, 2)] ?? 'other'
  const [width, color] = lines[kind]
  return { kind, width, color }
}
