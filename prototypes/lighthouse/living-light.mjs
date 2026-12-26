// 她在屋里的颜色。颜料和桌面挂件是同一套（desktop3d/paint.mjs），屋里的光只定明暗：照到多少，就在原画那几档颜色里走到哪一档。
// 所以黄昏、夜里、雨天都还是她自己的颜色，只薄薄染一点天光。要用的量由 motion/finish.mjs 备好。
import {fin,hair,palette,shoe,toSkin} from '@desk/desktop3d/paint.mjs'
import {marks} from './optics.mjs'

// 天光染上来的颜色，夜里、雨天各乘多少。
const sky=(night,rain)=>`(dayMix.x*vec3(1.,.985,.965)+dayMix.y*vec3(${night})+dayMix.z*vec3(${rain}))`
// 夜里和雨天的光偏蓝，皮肤跟着走会发灰发紫。屋里亮着灯，皮肤上少染一点。
const cool=sky('.68,.73,.89','.92,.95,.99'),warm=sky('.825,.735,.770','.955,.945,.945')
// 头发底下最暗的那一档，头皮和鬓角后面露出来的那一片都是它。
const under=`vec3(.022,.021,.091)*${cool}`

const room=`
  // 照到这里的光有多亮、什么颜色，不算她自己的颜色。三种天气亮得不一样，各按平常的亮度算，1 是平常的受光面。
  vec3 got=totalDiffuse/max(vec3(.004),diffuseColor.rgb);
  float lit=luminance(got)/dot(dayMix,vec3(.37,.235,.42));
  // 海窗的光从背后擦过她的边。
  vec3 actorView=inverseTransformDirection(geometryViewDir,viewMatrix);
  float across=1.-smoothstep(.16,.96,abs(dot(roomNormal,actorView)));
  float toBay=clamp(.46+.54*dot(roomNormal,normalize(vec3(.173,.328,-.985))),0.,1.);
  float inBay=smoothstep(-1.69,2.04,-roomPoint.z)*(1.-.79*smoothstep(.75,2.08,abs(roomPoint.x)));
  vec3 fromBay=dayMix.x*vec3(1.12,.57,.25)+dayMix.y*vec3(.12,.22,.66)+dayMix.z*vec3(.32,.53,.68);
  vec3 glow=across*toBay*fromBay*(.10+.26*inBay);
  // 直直照到的地方再亮一点、暖一点。
  vec3 air=mix(vec3(1.),got/max(.004,luminance(got)),.15)*(1.+smoothstep(1.25,3.6,lit)*vec3(.16,.10,.02));
`
// 鳍耳、鞋这些小件上的明暗。
const small='float tone=smoothstep(.15,1.1,lit),shadow=1.-smoothstep(.12,.60,lit);'
// 越亮的地方越往她的肤色上靠。
const settled=(ink,to)=>`mix(vec3(1.),${toSkin(250,216,202)},smoothstep(.10,${to},luminance(${ink})))`

const paints={
  // 六成多跟着镜头走，从哪边看都看得清一绺一绺，像桌面上那样；其余听屋里真实的光。
  hair:[marks.cloth,`${room}
    vec3 ahead=normalize(vec3(cameraPosition.x-headCenter.x,.0001,cameraPosition.z-headCenter.z)),aside=vec3(ahead.z,0.,-ahead.x);
    float key=mix(dot(roomNormal,normalize(.650*ahead-.313*aside+vec3(0.,.691,0.))),1.35*smoothstep(.25,1.1,lit)-.35,.35);
    float tone=.76*smoothstep(-.42,1.07,key)+.24*smoothstep(.1,.9,lit),shadow=max(.8*(1.-smoothstep(.12,.60,lit)),insideOf(seamLocal,dot(roomNormal,cross(herLeft,vec3(0.,1.,0.)))));
    vec3 ink=paintHair(seamLocal,diffuseColor.rgb,vec3(dot(roomNormal,herLeft),roomNormal.y,dot(roomNormal,actorView)),key,tone,shadow);
    // 朝外鼓着的一面亮，贴着邻居的侧面收深，正反都有。
    ink*=mix(vec3(.42,.42,.512),vec3(1.10,1.083,1.061),smoothstep(.18,.93,dot(roomNormal,outward)));
    ink*=mix(vec3(.74,.75,.86),vec3(1.03,1.03,1.02),smoothstep(.18,1.25,lit));
    // 夕阳直照的地方会发灰，把颜色补浓一点。
    ink=max(vec3(0.),mix(vec3(luminance(ink)),ink,1.+.12*smoothstep(.55,1.5,lit)));
    outgoingLight=ink*${cool}+glow*vec3(.35,.42,.8);`],
  // 褶子和针脚也算明暗：凹下去的往暗里走一档，不是盖一层灰。
  woven:[marks.cloth,`${room}
    float t=clamp(smoothstep(.42,1.04,lit)+.95*(fold-.147*welt+tailoring)-.80*canvasShadow,0.,1.);
    vec3 dye=diffuseColor.rgb*(1.+linen+rib);
    vec3 navy=rampOf(t,vec3(.32,.36,.36),vec3(.57,.62,.58),vec3(.96,1.,.98),vec3(1.48,1.54,1.44));
    vec3 ink=dye*mix(linenRamp(t),navy,indigo)+vec3(.10,.085,.09)*stitching*(1.-.4*indigo)+vec3(.05,.055,.085)*seam*basting;
    outgoingLight=ink*air*${cool}+glow*mix(vec3(.8),vec3(.13,.17,.55),indigo);
    outgoingLight*=mix(vec3(1.),vec3(.70,.69,.80),whaleOf(diffuseColor.rgb));`],
  // 肘弯和指尖略红。胳膊弯起来时肘尖凹着一小块，照实画像块淤青，那里的暗面放浅一点。
  skin:[marks.skin,`${room}
    vec3 tip=vec3(abs(seamLocal.x),seamLocal.yz)-vec3(1.336,-.367,.421);
    float deep=mix(.42,.12,exp(-40.*dot(tip,tip)));
    float reach=abs(seamLocal.x)*200.,arm=smoothstep(176.,227.,reach),elbow=exp(-.00087*(reach-312.)*(reach-312.));
    vec3 ink=diffuseColor.rgb*skinRamp(smoothstep(deep,1.04,lit))*(1.-arm*vec3(0.,.085,.075)*(.77*elbow+.42*smoothstep(381.,466.,reach)));
    outgoingLight=ink*air*${warm}+glow;
    outgoingLight*=${settled('outgoingLight','.62')};`],
  // 越往上越藏在下巴的影子里。
  neck:[marks.skin,`${room}
    vec3 ink=vec3(1.,.70,.59)*skinRamp(smoothstep(.42,1.04,lit)*(1.-.62*smoothstep(.27,.67,collarHeight)));
    outgoingLight=ink*air*${warm}+glow;
    outgoingLight*=${settled('outgoingLight','.62')};`],
  // 刘海底下、下巴和两鬓收深一点，鼻尖总是亮的。脸的网格到太阳穴那里边是碎的，画一条顺的发际，往后都算头发底下。
  face:[marks.line,`${room}
    float side=abs(portrait.x),bangs=(1.-smoothstep(470.,558.,portrait.y))*(.76+.24*side/153.);
    float hollow=.50*bangs+.40*smoothstep(595.,676.,portrait.y)+.10*smoothstep(34.,165.,side);
    float t=smoothstep(.34,.95,lit);
    t=mix(t,max(t,.90),spot(portrait.xy-vec2(0.,588.),vec2(34.)));
    t=clamp(t*(1.-.28*hollow)-.08*hollow,0.,1.);
    vec3 paint=pow((pigment+.055)/1.055,vec3(2.4));
    vec3 ink=paint*rampOf(t,vec3(.66,.47,.47),vec3(.89,.755,.74),vec3(.98,.94,.93),vec3(1.));
    outgoingLight=(ink*air*${warm}+glow)*${settled('paint','.55')};
    float hairline=seamLocal.y-.66-.12*max(0.,.80-seamLocal.z),crisp=max(.002,fwidth(hairline));
    outgoingLight=mix(outgoingLight,${under},smoothstep(-crisp,crisp,hairline)*step(seamLocal.z,.86)*step(.5,abs(seamLocal.x)));`],
  fin:[marks.cloth,`${room}${small}outgoingLight=paintFin(seamLocal,tone,shadow)*${cool};`],
  shoe:[marks.cloth,`${room}${small}outgoingLight=paintShoe(seamLocal,tone,shadow)*${cool};`],
  // 扣子、珠子留一点自己的反光。
  trinket:[marks.cloth,`${room}outgoingLight=diffuseColor.rgb*(.69+.34*smoothstep(.15,1.1,lit))*${cool}+.34*totalSpecular;`],
  // 两眼背后的那一片是皮肤，比脸上深一点，露出来只像一道浅浅的褶。
  lining:[marks.line,`outgoingLight=mix(${under},vec3(.83,.48,.39)*${warm},diffuseColor.r);`],
  // 眼睛和脸上的线条都是平涂的，不受光。眼睛跟着天色变一点，最浅的高光不变。
  iris:[marks.line,`outgoingLight*=mix(${sky('.78,.83,.95','.94,.96,.99')},vec3(1.),smoothstep(.80,.99,min(pigment.g,pigment.b)));`],
}
const line=[marks.line,'']

// kind 见 motion/finish.mjs。dayMix 是黄昏、夜里、雨天各占几成。
export function paint(shader,kind) {
  const [mark,ink]=paints[kind]??line
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>','#include <common>\nuniform vec3 dayMix;\n'+palette+({hair,fin,shoe}[kind]??''))
    .replace('#include <opaque_fragment>','{'+ink+'}\n#include <opaque_fragment>\ngl_FragColor.a='+mark+';')
}
