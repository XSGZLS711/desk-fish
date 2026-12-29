// 她在屋里的颜色。颜料和桌面挂件是同一套（desktop3d/paint.mjs），明暗、反光和冷暖全由屋里的灯和天色来，照不到的地方就暗下去，和家具在同一个屋子里。要用的量由 motion/finish.mjs 备好。
import {hairline} from '@desk/desktop3d/cheek.mjs'
import {fin,fromSkin,palette,shoe,toSkin,tress} from '@desk/desktop3d/paint.mjs'
import {marks} from './optics.mjs'

const room=`
  // 照到这里的光有多亮、什么颜色，不算她自己的颜色。三种天气亮得不一样，各按平常的亮度算，1 是平常的受光面。
  vec3 got=totalDiffuse/max(vec3(.004),diffuseColor.rgb);
  float lit=luminance(got)/dot(dayMix,vec3(.37,.235,.42));
  vec3 hue=clamp(got/max(.004,luminance(got)),.35,1.9);
  // 夜里、雨天整个人跟着屋子暗下来。
  float day=dot(dayMix,vec3(.80,.60,.67)),bright=day*mix(.50,1.10,smoothstep(0.,2.1,lit));
  // 海窗的光从背后擦过她的边。
  vec3 actorView=inverseTransformDirection(geometryViewDir,viewMatrix);
  float across=1.-smoothstep(.16,.96,abs(dot(roomNormal,actorView)));
  float toBay=clamp(.46+.54*dot(roomNormal,normalize(vec3(.173,.328,-.985))),0.,1.);
  float inBay=smoothstep(-1.69,2.04,-roomPoint.z)*(1.-.79*smoothstep(.75,2.08,abs(roomPoint.x)));
  vec3 fromBay=dayMix.x*vec3(1.12,.57,.25)+dayMix.y*vec3(.12,.22,.66)+dayMix.z*vec3(.32,.53,.68);
  vec3 glow=across*toBay*fromBay*(.10+.26*inBay);
`
// 屋里的光落在颜料上：往灯的颜色上偏几成，照不到时还剩多少，照到了再添多少。
const air=(tint,least,more)=>`mix(vec3(1.),hue,${tint})*(${least}+${more}*bright)`
// 皮肤偏得少，不然傍晚发黄、夜里发灰。
const onSkin=air('.16','.44','.64')
// 脸的肤色浅，夜里、雨天的冷光掺一点就发灰，所以脸上只掺暖的光。
const onFace=air('.16*smoothstep(-.1,.3,hue.r-hue.b)','.44','.64')
// 越亮的地方越往她的肤色上靠。
const settled=(ink,to)=>`mix(vec3(1.),${toSkin(250,216,202)},smoothstep(.10,${to},luminance(${ink})))`
// 朝向拧得太急的窄边上收掉反光，不然远远看去是一串一粒一粒的白点。
const calm='(1.-smoothstep(.06,.50,length(fwidth(roomNormal))))'
// 不算灯光的那几样，只跟着天色暗一点。
const sky=(night,rain)=>`(dayMix.x*vec3(1.,.985,.965)+dayMix.y*vec3(${night})+dayMix.z*vec3(${rain}))`
// 头发底下最暗的那一档，头皮和鬓角后面露出来的那一片都是它。
const under=`vec3(.017,.024,.086)*${sky('.68,.73,.89','.92,.95,.99')}`

const paints={
  hair:[marks.cloth,`${room}
    // 六成多听屋里的光，余下的从镜头这边补，背着光时一绺一绺也看得清。鼓起来的地方亮，缝里深，垂在身后的里层最深。
    // 头发的背面只从绺和绺中间的缝里看得见，一律当最里层，也不接擦边的光，不然一走动缝里就透出一粒粒亮点。
    float facing=gl_FrontFacing?1.:0.,rise=1.-smoothstep(-.9,.9,inCleft),inside=mix(1.,insideOf(seamLocal,dot(roomNormal,cross(herLeft,vec3(0.,1.,0.)))),facing);
    float fill=smoothstep(-.35,1.,dot(roomNormal,normalize(normalize(cameraPosition-headCenter)+vec3(0.,.75,0.))));
    float t=clamp((.66*smoothstep(.05,1.7,lit)+.40*fill)*mix(.80,1.065,rise)*(1.-.55*inside),0.,1.3);
    vec3 dye=tressDye(seamLocal,diffuseColor.rgb,tressAt);
    vec3 ink=strandInk(dye*mix(vec3(.24,.26,.40),vec3(1.70,1.86,1.90),t)*mix(vec3(.90,.915,.96),vec3(1.),rise),hair);
    // 发带底下、头顶根上深一点。
    ink*=1.-vec3(.35,.35,.25)*smoothstep(1.86,2.70,seamLocal.y)*(1.-smoothstep(2.77,3.,seamLocal.y));
    // 反光见 portrait/gloss.mjs，缝里和里层收一收。亮的一片只在头顶，垂下来的弱一半多，不然一绺绺像塑料、像缎带。
    float still=${calm},crown=smoothstep(.9,1.7,seamLocal.y),clean=mix(.79,1.,smoothstep(0.,.85,rise))*(1.-.85*inside)*mix(.25,1.,still);
    float over=mix(.36,.30,crown)*luminance(glossOver)*clean,below=.14*luminance(glossUnder)*clean;
    over/=1.+.8*over;below/=1.+.8*below;
    // 再亮也是头发自己的蓝，不往白里走，一发白就像塑料。灯的颜色只染一点点，夕阳照着不会发黄发灰。
    vec3 tinge=mix(vec3(1.),clamp(glossOver/max(1e-4,luminance(glossOver)),.4,1.7),.15*min(1.,1.5*over));
    ink+=below*(1.6*dye+vec3(.007,.011,.030))*mix(vec3(1.),tinge,.4)+over*(1.05*dye+vec3(.080,.110,.215))*tinge;
    // 刘海正中点一小片亮蓝，和挂件上的是同一笔（desktop3d/strands.mjs），往灯和镜头那边偏一点，屋里暗它也暗。
    vec3 above=(viewMatrix*vec4(aloft,0.)).xyz,shine=normalize((viewMatrix*vec4(lamp,0.)).xyz+geometryViewDir);
    ink=mix(ink,tressGlint*mix(.62,1.08,smoothstep(.2,1.5,lit)),.9*dome*facing*(1.-inside)*strandPatch(arc,normalize(normalize((viewMatrix*vec4(ahead,0.)).xyz+.36*above)+.45*shine),above,hair));
    // 从背后擦过来的光，弱的地方是蓝的，强的地方才是天色。照原样的橙黄会和蓝头发混成灰褐。每一绺的边上都有，要淡，不然像勾了一道亮线。
    // 头顶和刘海照整个头的弧来找边。照网格的朝向找，两片刘海的接缝也算边，她一转身就冒出一条白印。
    float graze=1.-saturate(abs(dot(sleek,geometryViewDir)));
    float edge=.55*(.66*pow(graze,2.2)*smoothstep(.40,.95,toBay)*(.25+inBay)+.066*luminance(glossEdge)*pow(graze,1.6))*mix(.6,1.,rise)*mix(.3,1.,still)*max(0.,1.+.35*hair.y+.25*hair.z)*facing;
    vec3 sun=fromBay/max(fromBay.r,max(fromBay.g,fromBay.b));
    ink=ink*mix(vec3(1.),hue,.12)*dot(dayMix,vec3(1.,.80,.88));
    outgoingLight=ink+edge*mix(vec3(.10,.17,.60),mix(vec3(.80,.78,1.),sun,.35),smoothstep(0.,.35,edge));`],
  // 褶子和针脚也算明暗：凹下去的往暗里走一档，不是盖一层灰。
  woven:[marks.cloth,`${room}
    float t=clamp(smoothstep(.10,1.55,lit)+.95*(fold-.147*welt+tailoring)-.80*canvasShadow,0.,1.);
    // 头箍顶着光，低头时也别发灰。
    t=max(t,step(1.5,seamLocal.y)*(1.-indigo)*(.55+.40*t));
    vec3 dye=diffuseColor.rgb*(1.+linen+rib);
    vec3 navy=rampOf(t,vec3(.31,.33,.40),vec3(.61,.66,.71),vec3(1.13,1.18,1.20),vec3(1.89,1.91,1.91));
    vec3 white=rampOf(t,vec3(.36,.30,.40),vec3(.62,.56,.64),vec3(.88,.84,.86),vec3(1.03,1.02,.99));
    vec3 ink=dye*mix(white,navy,indigo)+vec3(.10,.085,.09)*stitching*(1.-.4*indigo)+vec3(.05,.055,.085)*seam*basting;
    outgoingLight=ink*${air('.42','.10','.95')}+glow*mix(vec3(.8),vec3(.13,.17,.55),indigo);
    outgoingLight*=mix(vec3(1.),vec3(.82,.81,.88),whaleOf(diffuseColor.rgb));`],
  // 肘弯和指尖略红。胳膊弯起来时肘尖凹着一小块，照实画像块淤青，那里的暗面放浅一点。
  skin:[marks.skin,`${room}
    vec3 tip=vec3(abs(seamLocal.x),seamLocal.yz)-vec3(1.336,-.367,.421);
    float deep=.06-.36*exp(-40.*dot(tip,tip));
    float reach=abs(seamLocal.x)*200.,arm=smoothstep(176.,227.,reach),elbow=exp(-.00087*(reach-312.)*(reach-312.));
    vec3 ink=diffuseColor.rgb*skinRamp(smoothstep(deep,1.45,lit))*(1.-arm*vec3(0.,.085,.075)*(.77*elbow+.42*smoothstep(381.,466.,reach)));
    outgoingLight=ink*${onSkin}+glow;
    outgoingLight*=${settled('outgoingLight','.62')};`],
  // 越往上越藏在下巴的影子里，collarHeight 从下巴数到锁骨。
  neck:[marks.skin,`${room}
    vec3 ink=vec3(1.,.70,.59)*skinRamp(smoothstep(.06,1.45,lit)*mix(.05,.64,smoothstep(.32,.82,collarHeight)));
    outgoingLight=ink*${onSkin}+glow;
    outgoingLight*=${settled('outgoingLight','.62')};`],
  // 哪边亮、哪边暗、影子落在哪，和挂件同一份，见 desktop3d/facelight.mjs。灯在哪边由 portrait/lamp.mjs 找，屋里的光照不到的地方再暗一点。
  // 两边脸颊和太阳穴都补过皮肤（desktop3d/cheek.mjs），画一条顺的发际，从耳朵前面斜着往上到太阳穴，往后都算头发底下。鬓角甩开时看到的还是脸。
  face:[marks.line,`${room}
    vec3 dye=pow((pigment+.055)/1.055,vec3(2.4));
    vec3 tone=roundly(portrait,${fromSkin(212,146,138)},${fromSkin(240,194,182)},${fromSkin(255,229,217)})*mix(vec3(.84,.76,.76),vec3(1.),smoothstep(.05,1.10,lit));
    // 台灯凑得再近，刘海和下巴底下也照不进去，那里不跟着变亮，不然坐到桌前脸又平了。
    bright=min(bright,day*mix(.62,1.,smoothstep(.45,.90,luminance(tone))));
    // 夜里的灯是冷的，皮肤会发灰，掺一点暖的。嘴里、嘴边的深色线条不跟着变。
    tone*=mix(vec3(1.),vec3(1.05,.985,.96),dayMix.y);
    outgoingLight=(dye*mix(vec3(1.),tone,smoothstep(.02,.35,luminance(dye)))*${onFace}+glow)*${settled('dye','.55')};
    float temple=max(${hairline.base}+${hairline.slope}*seamLocal.z,${hairline.steep}*seamLocal.z${hairline.from});
    float hairline=seamLocal.y-temple,crisp=max(.002,fwidth(hairline));
    outgoingLight=mix(outgoingLight,${under},smoothstep(-crisp,crisp,hairline)*step(.5,abs(seamLocal.x)));`],
  // 光点是屋里的灯照出来的，不是画的。
  fin:[marks.cloth,`${room}
    float t=smoothstep(.05,1.5,lit);
    outgoingLight=paintFin(plumeAt,.15+.85*t,1.-t)*${air('.22','.42','.74')}+totalSpecular*${calm}+glow*vec3(.35,.5,.8);`],
  shoe:[marks.cloth,`${room}
    float t=smoothstep(.05,1.5,lit);
    outgoingLight=paintShoe(seamLocal,.15+.85*t,1.-t)*${air('.22','.42','.74')}+totalSpecular*${calm}+glow*vec3(.35,.5,.8);`],
  // 扣子、珠子。
  trinket:[marks.cloth,`${room}
    outgoingLight=diffuseColor.rgb*(.69+.34*smoothstep(.15,1.1,lit))*${air('.22','.42','.74')}+.34*totalSpecular;`],
  // 两眼背后的那一片是皮肤，比脸上深一点，露出来只像一道浅浅的褶。皮肤和头发的交界要分明，混在一起，从太阳穴边上看像蹭了一块灰。
  lining:[marks.line,`outgoingLight=mix(${under},vec3(.83,.48,.39)*${sky('.825,.735,.770','.955,.945,.945')},smoothstep(.45,.60,diffuseColor.r));`],
  // 眼睛和脸上的线条都是平涂的，不受光。眼睛跟着天色暗一点，最浅的高光不变。
  iris:[marks.line,`outgoingLight*=mix(${sky('.73,.75,.79','.83,.84,.85')},vec3(1.),smoothstep(.80,.99,min(pigment.g,pigment.b)));`],
}
const line=[marks.line,'']

// kind 见 motion/finish.mjs。dayMix 是黄昏、夜里、雨天各占几成。
export function paint(shader,kind) {
  const [mark,ink]=paints[kind]??line
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>','#include <common>\nuniform vec3 dayMix;\n'+palette+({hair:tress,fin,shoe}[kind]??''))
    .replace('#include <opaque_fragment>','{'+ink+'}\n#include <opaque_fragment>\ngl_FragColor.a='+mark+';')
}
