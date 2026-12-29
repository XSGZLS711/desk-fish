// 在蒙皮之后处理软垫支撑，影子和离线测量使用同一弧面。裙摆托在膝上。
// 长发在这里只让开软墩上的鲸背。躺在床上、靠在飘窗上时怎么摆，由 portrait/hair/lying.mjs 和 nook.mjs 管。
import * as T from 'three'
import {tailor} from '../../portrait/skirt.mjs'
import {brimGLSL,brimful,brimmed,dent,dentGLSL,denting,pads} from '../support.mjs'
import {pillowFree,plot,topAt,topGLSL} from '../studio/pillow.mjs'
import {lining} from '@desk/desktop3d/haircut.mjs'
import {bearings} from '../bearing.mjs'
import {liftGLSL,plots,round,springs} from '../springy.mjs'
import {gown,gownGLSL} from './gown.mjs'
import {ribbons} from './ribbons.mjs'
const {sin,cos,hypot,sqrt,max,min,exp}=Math
const smooth=T.MathUtils.smoothstep
// 头边上枕面最高的一处在屋里哪儿、多高，从那里往床边，枕面越来越低。右鬓角最多铺到 EDGE，再往外就是枕头边了。单位米。
const BRINK={x:1.64,y:.52},EDGE=1.52
// 裙摆垂下去要让开的边沿：飘窗木头前沿离塔心多远，床前板的 x，毯子搭到边沿外面多远，单位米。
const NOOK=1.596,BED=1.42,LAPS={window:.04,bed:.085}
const support=`
attribute float supportKind;
attribute float hemPart;
uniform float seated;
uniform vec3 ankleL;
uniform vec3 ankleR;
uniform vec4 seatShape;
uniform float brim;
uniform vec4 whaleCore;
uniform vec4 whaleAxes;
uniform vec3 kneeL;
uniform vec3 kneeR;
uniform vec3 pelvis;
uniform vec3 haunch;
uniform vec2 facing;
uniform mat4 backToActor;
uniform vec4 stoolPad;
${dentGLSL(bearings)}${brimGLSL}${topGLSL}${liftGLSL}// 床单的起伏，她坐着、躺着的地方压下去。
float bedding(vec2 pt){
 float a=pt.y+.055,t=2.03-pt.x;
 float y=.325+.006*sin(12.*a+6.*t)+.006*cos(8.*a-2.*t)+.004*sin(22.*a+4.*t)+liftAt(pt);
 return y-dent(vec3(pt.x,y,pt.y),${pads.bed.far.toFixed(3)});
}
// 飘窗的垫面此刻连同塌下去的一大片有多高，挨着身子的一圈再凹进去。
float nook(vec2 pt){
 float y=.2+liftAt(pt);
 return y-brimmed(dent(vec3(pt.x,y,pt.y),${pads.window.far.toFixed(3)}),brim);
}
// 飘窗的条纹毯、床沿的针织毯搭到边沿外面，over 是那里算几成。
float overNook(vec2 pt){float t=pt.x/pt.y;return smoothstep(.51,.57,t)*(1.-smoothstep(.80,.86,t));}
float overBed(float z){return smoothstep(.32,.36,z)*(1.-smoothstep(.65,.69,z));}
// 垫面加上毯子的厚度，靠边沿的地方往下圆。face 是只算垫子塌了多少的高度。和下面的 edged 是同一套。
float edgedNook(vec2 pt,float face){
 float side=(pt.y+1.39)/.06,edge=.36*max(0.,-1.60-pt.y)-.87+.08*exp(-side*side),bent=max(0.,1.66-.06*overNook(pt)-length(pt)-.2*max(0.,.2-face));
 return face+(.012+.028*(1.-smoothstep(1.62,1.78,length(pt))))*smoothstep(-.04,0.,edge-pt.x)-140.*bent*bent*(face-.133);
}
float edgedBed(vec2 pt,float face){
 float bent=max(0.,1.50-pt.x),fold=max(0.,1.47-pt.x);
 float over=mix(-9.*bent*bent,(.010+.022*(1.-smoothstep(1.50,1.58,pt.x))-4.6*fold*fold)*(1.-smoothstep(1.98,2.03,pt.x)),overBed(pt.y));
 return face+over+(1.-smoothstep(${pads.bed.low.toFixed(3)},${pads.bed.high.toFixed(3)},.325+over))*max(0.,.325-face);
}
// 离边沿往里多远。垫子底下的木头、毯子搭下来的那一截比垫子还往外。
float brinkNook(vec2 pt){return length(pt)-${NOOK}+${LAPS.window}*overNook(pt);}
float brinkBed(vec2 pt){return pt.x-${BED}+${LAPS.bed}*overBed(pt.y);}
// 腿面有多高。a、b 是这截腿的两头，ra、rb 是皮肤比骨头高多少。
float overLeg(vec2 pt,vec3 a,vec3 b,float ra,float rb){
 vec2 axis=b.xz-a.xz;
 float s=clamp(dot(pt-a.xz,axis)/max(.0001,dot(axis,axis)),0.,1.),d=distance(pt,a.xz+s*axis);
 return mix(a.y,b.y,s)+mix(ra,rb,s*s)-d*d/.11-3.*max(0.,d-.055);
}
`
const bend=`
// 负编号只标识后发。在碰到鲸背绒层前开始沿弧面轻轻偏开。
if(whaleCore.w>0. && hemPart<0.){
 vec3 pt=(modelMatrix*vec4(transformed,1.)).xyz;
 vec3 v=pt-whaleCore.xyz;
 float a=dot(whaleAxes.xy,v.xz)/whaleAxes.z;
 float b=dot(vec2(-whaleAxes.y,whaleAxes.x),v.xz)/whaleAxes.w;
 float r=length(vec3(a,b,v.y/whaleCore.w));
 float k=.016-(r-1.)*min(whaleCore.w,min(whaleAxes.z,whaleAxes.w));
 if(k>0.){
   float offset=k+.011*(exp(-k/.011)-1.);
   pt+=v*(offset/max(.001,length(v)));
   transformed=(backToActor*vec4(pt,1.)).xyz;
 }
}
if(seatShape.x>.00001&&supportKind>.1){
 vec3 pt=(modelMatrix*vec4(transformed,1.)).xyz;
 float x=pt.x,y=pt.y,z=pt.z;
 bool windowSeat=seatShape.y<.25;
 float height=windowSeat?nook(pt.xz):bedding(pt.xz);
 float d=windowSeat?length(pt.xz)-1.62:x-1.45;
 float edge=smoothstep(-.024,.002,d);
 if(supportKind<2.5&&!windowSeat){
   // 坐着时裙子照布弯，见 gown.mjs。躺下以后裙摆和围裙软下来，顺着腿铺开，两边垂到床单上，不再像站着时那样撑成一口钟。
   // 压和不压的交界要弯得圆。围裙的格子大，折得急了跟不上小兜，兜边会翘，小鲸鱼会被顶穿。
   vec2 forward=normalize(kneeL.xz+kneeR.xz-2.*pelvis.xz);
   float along=dot(forward,pt.xz-pelvis.xz);
   float across=abs(dot(vec2(forward.y,-forward.x),pt.xz-pelvis.xz));
   float over=pt.y-.482+.034*smoothstep(-.02,.13,along)+.11*smoothstep(.10,.25,across),ease=clamp(over+.03,0.,.06);
   float sink=max(over,ease*ease/.12)*.83*smoothstep(-.15,-.037,pt.z);
   // 躺下和坐起来的半路上膝盖还拱着，布搭在腿上，只能压到腿面为止。
   float lay=max(max(overLeg(pt.xz,pelvis+haunch,kneeL,.088,.040),overLeg(pt.xz,pelvis-haunch,kneeR,.088,.040)),
                 max(overLeg(pt.xz,kneeL,ankleL,.040,.030),overLeg(pt.xz,kneeR,ankleR,.040,.030)));
   float excess=sink-pt.y+lay+(hemPart>8.5?.012:hemPart==8.?.003:.007);
   sink-=smoothstep(0.,.02,sink)*.5*(excess+sqrt(excess*excess+.00012));
   // 只管腰带往下。腰带和裙腰照旧跟着身子。
   pt.y-=seatShape.w*smoothstep(.126,.156,-position.y*.2)*(sink-.02*max(0.,hemPart-9.));
 }
 if(!windowSeat && (hemPart==1.||hemPart==2.)){
   float v=dot(facing,vec2(x,z)-pelvis.xz);
   vec2 side=vec2(facing.y,-facing.x);
   float sideOffset=dot(side,pt.xz-pelvis.xz);
   float tuck=seated*(1.-smoothstep(.0,.62,seatShape.w))*(1.-smoothstep(.024,.148,v));
   pt.xz+=tuck*(.050*facing-.223*side*sideOffset);
   pt.y-=.033*tuck*smoothstep(.0,.092,pt.y-pelvis.y);
 }
 // 窗座里，膝盖带动裙边。腰带下方收拢腿根。
 // 躺着时右袖口往枕头那边让开一点，不压在被头上。让多了胳膊会从袖口边上戳出来。
 if(!windowSeat && hemPart==6.)pt.z-=.012*seatShape.w*smoothstep(-.241,-.145,z)*smoothstep(1.673,1.744,x);
 if(windowSeat && hemPart>.5 && hemPart<4.5 && seated>.0){
   vec2 dir=normalize(kneeL.xz+kneeR.xz-2.*pelvis.xz),side=vec2(dir.y,-dir.x);
   vec2 delta=vec2(x,z)-pelvis.xz;
   float along=dot(dir,delta),across=dot(side,delta);
   pt.y-=.006*seatShape.z*smoothstep(.077,.115,y-pelvis.y);
   if(hemPart<2.5){
     float tuck=seated*(1.-smoothstep(.058,.157,along));
     pt.xz-=side*across*.238*tuck;
     pt.xz+=dir*.038*tuck;
     // 弯着腰抬腿脱鞋、穿鞋时腿根顶得最高，往下多收一截，不从围裙里冒出来。
     float low=seated*(1.-smoothstep(.12,.19,along));
     pt.y-=(.036*tuck+.024*low)*smoothstep(.011,.094,y-pelvis.y);
   }else{
     // 小腿放低时，袜口朝膝部多覆一圈。
     vec3 up=hemPart>3.5?kneeL-ankleL:kneeR-ankleR;
     pt+=up*(.052*seated*smoothstep(-.492,-.457,position.y*.2)*(1.-smoothstep(.048,.134,length(up.xz))));
   }
 }
 if(!windowSeat && supportKind==5.){
   // 鬓角、鳍耳搭在枕头上，垫高一点，不和枕面叠在一起。
   // 右鬓角陷进枕面多深，就往床边铺开多少，朝外的一面在上。不然头一沉，它像被枕头吞掉一截。
   // 枕面照一道平滑的坡算，不照正底下那一点算：枕头凹凸不平，照着它铺，翻身时一绺会皱成一团。
   // 垫高要慢慢加上去：一绺的背面比正面低几毫米，加得快了背面会翻到上面来。
   float away=max(0.,${BRINK.x}-pt.x),under=hemPart>0.?max(0.,${BRINK.y}-.35*away-2.4*away*away-pt.y):0.,room=max(.001,pt.x-${EDGE});
   pt.x-=room*(1.-exp(-under/room));
   height=max(height,pillowAt(pt.xz)+.004+hemPart*smoothstep(0.,.06,under));
 }
 // 躺着时摊在床单上的裙边按床单的起伏托住，不然会一块一块陷下去，只露出几片。荷叶边缝在蓝裙里面，仰着时在上面。
 if(!windowSeat && supportKind<2.5)height+=(hemPart==5.?.0025:.001)*seatShape.w;
 if(!windowSeat && supportKind>5.5){
   // 坐直、仰着时腰往后弯，衣身和腰带之间会错开一条细缝，把衣身下沿掖到腰带底下。
   float tuck=supportKind>6.5?1.-smoothstep(-.100,-.065,position.y*.2):0.;
   pt.z+=.012*tuck*seatShape.w;pt.y-=tuck*mix(.010*seated,.004,seatShape.w);
 }
 float soft=supportKind==5.?.021:supportKind<2.5?.015:.0055;
 float gap=pt.y-height-.001;
 // 发梢一层叠一层，压得慢一点，还分得出上下。
 if(gap<soft)pt.y+=edge*((supportKind==5.?soft/(2.-gap/soft):soft*exp((gap-soft)/soft))-gap);
 transformed=mix(transformed,(backToActor*vec4(pt,1.)).xyz,seatShape.x);
}
`
const worn=`
if(gownOn>0.&&supportKind==2.&&gownAt.w>0.){
 vec3 tilt,to=gownWear(tilt);
 vec3 pt=(modelMatrix*vec4(to,1.)).xyz;
 // 褶子最深的地方会碰到垫子，托住。
 float deep=stoolPad.w>0.?${(round.r+.004).toFixed(3)}-distance(pt.xz,stoolPad.xy):seatShape.y<.25?brinkNook(pt.xz):brinkBed(pt.xz);
 if(deep>0.){
  float face=stoolPad.w>0.?${round.waist.toFixed(3)}+liftAt(pt.xz):seatShape.y<.25?edgedNook(pt.xz,nook(pt.xz)):edgedBed(pt.xz,bedding(pt.xz));
  if(stoolPad.w>0.)face-=dent(vec3(pt.x,face,pt.z),${pads.desk.far.toFixed(3)});
  float gap=pt.y-face-.001;
  if(gap<.006&&gap>-.06)pt.y+=smoothstep(0.,.02,deep)*(.006*exp((gap-.006)/.006)-gap);
  to=(backToActor*vec4(pt,1.)).xyz;
 }
 transformed=mix(transformed,to,gownOn*gownAt.w);
 NORMAL
}
`
// 内衬从来不该露在蓝裙外面。它的格子比蓝裙大，布折得急的地方有几处会抄近路戳出来，画的时候让它排在两厘米以后。
// 花边缝在蓝裙里面的那一截也往后排一点。
const lined=`
if(supportKind==2.&&(hemPart==8.||hemPart==5.)){
 vec4 back=projectionMatrix*(mvPosition-vec4(0.,0.,hemPart==8.?.02:.005*(1.-smoothstep(9.5,10.8,gownAt.y)),0.));
 gl_Position.z=back.z/back.w*gl_Position.w;
}
`
const V=()=>new T.Vector3()
// 飘窗的条纹毯、床沿的针织毯盖在垫子上，靠边沿的地方厚，搭到边沿外面。裙摆摊过去要铺在毯子上面。
const overNook=(x,z)=>smooth(x/z,.51,.57)*(1-smooth(x/z,.80,.86)),overBed=z=>smooth(z,.32,.36)*(1-smooth(z,.65,.69))
// 一帧要量几千回，hypot 慢得多。
const away=(x,z)=>sqrt(x*x+z*z)
// 边沿那一圈的面本来就低，垫子塌下去也只跟着矮几成，飘窗的还往外鼓一点。
const edged={
 window(x,z,face){
   const r=away(x,z),bent=max(0,1.66-.06*overNook(x,z)-r-.2*max(0,.2-face))
   return face+(.012+.028*(1-smooth(r,1.62,1.78)))*smooth(.36*max(0,-1.60-z)-.87+.08*exp(-(((z+1.39)/.06)**2))-x,-.04,0)-140*bent*bent*(face-.133)
 },
 bed(x,z,face){
   const over=T.MathUtils.lerp(-9*max(0,1.50-x)**2,(.010+.022*(1-smooth(x,1.50,1.58))-4.6*max(0,1.47-x)**2)*(1-smooth(x,1.98,2.03)),overBed(z))
   return face+over+(1-smooth(.325+over,pads.bed.low,pads.bed.high))*max(0,.325-face)
 },
}
const brink={window:(x,z)=>away(x,z)-NOOK+LAPS.window*overNook(x,z),bed:(x,z)=>x-BED+LAPS.bed*overBed(z)}
// 没压着的时候这两张垫子的面多高，和压下去以后多高。
const sheet=(x,z,swell)=>{const a=z+.055,t=2.03-x;return .325+.006*sin(12*a+6*t)+.006*cos(8*a-2*t)+.004*sin(22*a+4*t)+swell.at(x,z)}
function bedding(v,press,swell){
 const y=sheet(v.x,v.z,swell)
 return y-dent(press,v.x,y,v.z,pads.bed.far)
}
function nook(v,press,swell,load){
 const y=.2+swell.at(v.x,v.z)
 return y-brimmed(dent(press,v.x,y,v.z,pads.window.far),load)
}
function overLeg(v,ax,ay,az,b,ra,rb){
 const x=b.x-ax,z=b.z-az,s=max(0,min(1,((v.x-ax)*x+(v.z-az)*z)/max(.0001,x*x+z*z)))
 const d=hypot(v.x-ax-s*x,v.z-az-s*z)
 return ay+(b.y-ay)*s+ra+(rb-ra)*s*s-d*d/.11-3*max(0,d-.055)
}
// 每张垫子：top 是垫面多高，deep 是离边沿往里多远，away 是出了边沿朝哪边（i 是 0 给 x，是 1 给 z）。
// 飘窗的多一个 crest，是不管身子压着没有，垫子上这里最高能有多高：手上七百多个点，先拿它把够不着垫子的挑掉，剩下的才细问 top。边沿以外不能信。
// 三张垫子怎么鼓都到不了 CREST 这么高，比它还高的几截压不着。
const CREST=.45
export const stools={
 window({press,swell,load=0}){
   const low=denting(press,pads.window.far,CREST)
   return {top(x,z){const y=.2+swell.at(x,z);return edged.window(x,z,y-brimmed(low(x,y,z),load))},crest:(x,z)=>edged.window(x,z,.2+swell.at(x,z)+brimful(load)),deep:brink.window,away:(x,z,i)=>-(i?z:x)/away(x,z)}
 },
 bed({press,swell}){
   const low=denting(press,pads.bed.far,CREST)
   return {top(x,z){const y=sheet(x,z,swell);return edged.bed(x,z,y-low(x,y,z))},deep:brink.bed,away:(x,z,i)=>i-1,ramp:.05,lip:.075}
 },
 desk({press,swell},{stool}){
   const low=denting(press,pads.desk.far,CREST),far=(x,z)=>away(x-stool.x,z-stool.z)
   return {top(x,z){const y=round.waist+swell.at(x,z);return y-low(x,y,z)},deep:(x,z)=>round.r+.004-far(x,z),away:(x,z,i)=>(i?z-stool.z:x-stool.x)/far(x,z)}
 },
}
export function settle(rig,layout){
 // 使用和手掌相同的鲸背锚点与水平长短轴。纵向半径与充绒内芯高度的比例来自原生模型。
 const whale=layout?.contact?.plush
 const halfHeight=whale&&layout.plush?(whale.top[1]-layout.plush.y)*(.153/.270):0
 const core=new T.Vector4(0,0,0,0),axes=new T.Vector4(),tuft=V()
 const whaleCore={value:core},whaleAxes={value:axes}
 if(halfHeight>0){
   const [x,y,z]=whale.top
   core.set(x,y-halfHeight,z,0)
   axes.set(whale.front[0],whale.front[2],whale.lengthRadius,whale.widthRadius)
 }
 function overWhale(v,world){
   tuft.copy(v).applyMatrix4(world)
   const x=tuft.x-core.x,y=tuft.y-core.y,z=tuft.z-core.z
   const a=(axes.x*x+axes.y*z)/axes.z,b=(-axes.y*x+axes.x*z)/axes.w
   const r=hypot(a,b,y/core.w),k=.016-(r-1)*min(core.w,axes.z,axes.w)
   if(k<=0)return
   const d=(k+.011*(exp(-k/.011)-1))/max(.001,hypot(x,y,z))
   v.set(tuft.x+x*d,tuft.y+y*d,tuft.z+z*d).applyMatrix4(backToActor.value)
 }
 const facing={value:new T.Vector2(0,1)}
 const brim={value:0},seatShape={value:new T.Vector4(0,0,0,0)},kneeL={value:V()},kneeR={value:V()},pelvis={value:V()},haunch={value:V()},backToActor={value:new T.Matrix4()}
 // 画凳在哪、垫子此刻往外鼓了几成，坐着时最后一个数是 1。
 const stoolPad={value:new T.Vector4(0,0,1,0)}
 const seated={value:0},ankleL={value:V()},ankleR={value:V()}
 const pressA={value:Array.from({length:bearings},()=>new T.Vector4())},pressB={value:Array.from({length:bearings},V)}
 let press=[],pillow=pillowFree,swell
 // 飘窗、床各一张图，坐在哪就换成哪张。
 const seatLift={value:null},seatGrid={value:V()},lifts={}
 function rest(on){
   const {columns,rows,x,z,step}=plots[on.site],now=lifts[on.site]??={picture:new T.DataTexture(on.lift.slice(),columns,rows,T.RedFormat,T.FloatType),version:-1}
   swell=on
   if(now.version!==on.version){now.version=on.version;now.picture.image.data.set(on.lift);now.picture.needsUpdate=true}
   seatLift.value=now.picture;seatGrid.value.set(x,z,step)
 }
 rest(springs('window'))
 const pillowTop={value:new T.DataTexture(pillowFree.top.slice(),plot.columns,plot.rows,T.RedFormat,T.FloatType)}
 pillowTop.value.needsUpdate=true
 const world=o=>o.getWorldPosition(V())
 const touched=new Set(),skirts=[],dress=gown(rig)
 // 躺下以后裙子上的一点有多高。part 是哪一层，above 是比围裙高多少，share 是腰带往下算几成。
 function laid(v,part,above,share){
   const P=pelvis.value,L=kneeL.value,R=kneeR.value,H=haunch.value,w=seatShape.value.w*share
   if(!w)return v.y
   let ax=L.x+R.x-2*P.x,az=L.z+R.z-2*P.z
   const len=hypot(ax,az);ax/=len;az/=len
   const along=ax*(v.x-P.x)+az*(v.z-P.z),across=Math.abs(az*(v.x-P.x)-ax*(v.z-P.z))
   const over=v.y-.482+.034*smooth(along,-.02,.13)+.11*smooth(across,.10,.25),ease=max(0,min(.06,over+.03))
   let sink=max(over,ease*ease/.12)*.83*smooth(v.z,-.15,-.037)
   const lay=max(overLeg(v,P.x+H.x,P.y+H.y,P.z+H.z,L,.088,.040),overLeg(v,P.x-H.x,P.y-H.y,P.z-H.z,R,.088,.040),
     overLeg(v,L.x,L.y,L.z,ankleL.value,.040,.030),overLeg(v,R.x,R.y,R.z,ankleR.value,.040,.030))
   const excess=sink-v.y+lay+(part===9?.012:part===8?.003:.007)
   sink-=smooth(sink,0,.02)*.5*(excess+Math.sqrt(excess*excess+.00012))
   return v.y-w*(sink-above)
 }
 const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.BackSide})
 // 裙子的网只接到布上。一个顶点最多带十六样数，头发自己的走向、绺号就占了一大半，再带上网里的两样就放不下，整块头发都画不出来。
 function install(m,cloth=true){
   if(touched.has(m))return
   touched.add(m)
   const hook=m.onBeforeCompile,key=m.customProgramCacheKey()
   m.customProgramCacheKey=()=>key
   m.onBeforeCompile=(shader,r)=>{
     hook.call(m,shader,r)
     Object.assign(shader.uniforms,{seatLift,seatGrid,pillowTop,whaleCore,whaleAxes,facing,seated,ankleL,ankleR,pressA,pressB,brim,seatShape,kneeL,kneeR,pelvis,haunch,backToActor,stoolPad})
     Object.assign(shader.uniforms,dress.uniforms)
     shader.vertexShader=support+(cloth?gownGLSL:'')+shader.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\n'+bend+(cloth?worn.replace('NORMAL',!m.isMeshStandardMaterial?'':'vNormal=normalize(mix(vNormal,normalize(normalMatrix*tilt),gownOn*gownAt.w));'):''))
     if(cloth&&m!==depth)shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n'+lined)
   }
 }
 install(depth)
 rig.root.traverse(mesh=>{
   if(!mesh.isSkinnedMesh)return
   // 打底裤跟着它里头那条腿。
   const name=mesh.userData.as??mesh.name
   const type=name.startsWith('21__')?4:/^((02|05|06|24)__|围裙_)/.test(name)?2:/^(10|12|20|32)__/.test(name)?3:/^(30|31|35|38)__/.test(name)?4:/^(03|07|13|16|17|18|42|43)__/.test(name)?5:/^23__/.test(name)?6:/^(25|33|34)__/.test(name)?7:0
   const p=mesh.geometry.attributes.position
   // 围裙是 9。缝在它上面的小兜和小鲸鱼跟着同一条弧线，各高一点，高多少折进编号的小数里，两厘米合一。
   const loft=mesh.geometry.attributes.loft
   const part=loft?9:({12:1,10:2,20:3,32:4,'05':5,21:6,'02':7,24:8,'06':9})[name.slice(0,2)]??0
   const tail=name==='长发'
   const zones=new Float32Array(p.count).fill(tail?-1:part)
   if(loft)for(let i=0;i<p.count;i++)zones[i]+=loft.getX(i)/.02
   // 右鬓角记的是搭在枕头上时每一点垫多高，单位米：原来在上面的一绺还在上面，朝外的一面在上，梢头收成一点。
   // 压在脸颊底下的两绺和垫在最里面的几片陷在枕头里，不托出来，不然眼角旁边会冒出半截。
   const holds=new Float32Array(p.count).fill(type)
   if(name.startsWith('07__'))for(const lock of rig.locks.filter(lock=>lock.mesh===mesh)){
     const at=mesh.geometry.attributes.lockAt,{first,count,tier}=lock,sunk=lining(lock)||lock.name.startsWith('垂肩')
     for(let i=first;i<first+count;i++){
       zones[i]=.004+.002*tier+(i<first+count/2?.003:-.003)*(1-at.getZ(i)**4)*(1-smooth(at.getY(i),.9,1))
       if(sunk)holds[i]=0
     }
   }
   mesh.geometry.setAttribute('hemPart',new T.Float32BufferAttribute(zones,1))
   mesh.geometry.setAttribute('supportKind',new T.Float32BufferAttribute(holds,1))
   install(mesh.material,!mesh.geometry.attributes.strand)
   // 长发碰到鲸背时让开，影子跟着让。靠垫、窗子由 portrait/hair/nook.mjs 管。
   if(tail){
     const sample=mesh.getVertexPosition
     install(mesh.customDepthMaterial,false)
     mesh.getVertexPosition=(i,target)=>{
       sample.call(mesh,i,target)
       if(core.w>0)overWhale(target,mesh.matrixWorld)
       return target
     }
   }
   if(!type)return
   mesh.customDepthMaterial=depth
   if(type===2)skirts.push(mesh)
   const sample=mesh.getVertexPosition
   mesh.getVertexPosition=function(i,target){
     sample.call(this,i,target)
     const mix=seatShape.value.x
     if(!mix||!holds[i])return target
     const v=target.clone().applyMatrix4(this.matrixWorld)
     const {x,y,z}=v,window=seatShape.value.y<.25,above=loft?.getX(i)??0
     let h=window?nook(v,press,swell,brim.value):bedding(v,press,swell)
     const edge=smooth(window?hypot(x,z)-1.62:x-1.45,-.024,.002)
     if(type===2&&!window)v.y=laid(v,part,above,smooth(-p.getY(i)*.2,.126,.156))
     if(!window&&(part===1||part===2)){
       const ax=facing.value.x,az=facing.value.y,P=pelvis.value
       const along=ax*(x-P.x)+az*(z-P.z),side=az*(v.x-P.x)-ax*(v.z-P.z)
       const tuck=seated.value*(1-smooth(seatShape.value.w,0,.62))*(1-smooth(along,.024,.148))
       v.x+=tuck*(.050*ax-.223*az*side)
       v.z+=tuck*(.050*az+.223*ax*side)
       v.y-=.033*tuck*smooth(v.y-P.y,0,.092)
     }
     if(!window&&part===6)v.z-=.012*seatShape.value.w*smooth(z,-.241,-.145)*smooth(x,1.673,1.744)
     if(window&&part&&part<5&&seated.value>0){
       const L=kneeL.value,R=kneeR.value,P=pelvis.value
       const dx=L.x+R.x-2*P.x,dz=L.z+R.z-2*P.z
       const size=hypot(dx,dz),ax=dx/size,az=dz/size
       const along=(x-P.x)*ax+(z-P.z)*az,across=(x-P.x)*az-(z-P.z)*ax
       v.y-=.006*seatShape.value.z*smooth(y-P.y,.077,.115)
       if(part<3){
         const tuck=seated.value*(1-smooth(along,.058,.157)),low=seated.value*(1-smooth(along,.12,.19))
         v.x+=tuck*(ax*.038-az*across*.238)
         v.z+=tuck*(az*.038+ax*across*.238)
         v.y-=(.036*tuck+.024*low)*smooth(y-P.y,.011,.094)
       }else{
         const ankle=part===4?ankleL.value:ankleR.value,knee=part===4?L:R,len=hypot(ankle.x-knee.x,ankle.z-knee.z)
         const join=.052*seated.value*smooth(p.getY(i)*.2,-.492,-.457)*(1-smooth(len,.048,.134))
         v.x+=join*(knee.x-ankle.x);v.y+=join*(knee.y-ankle.y);v.z+=join*(knee.z-ankle.z)
       }
     }
     if(!window&&type===5){
       const ply=zones[i],away=max(0,BRINK.x-v.x),under=ply?max(0,BRINK.y-.35*away-2.4*away*away-v.y):0,room=max(.001,v.x-EDGE)
       v.x-=room*(1-exp(-under/room))
       h=max(h,topAt(pillow.top,v.x,v.z)+.004+ply*smooth(under,0,.06))
     }
     if(!window&&type===2)h+=(part===5?.0025:.001)*seatShape.value.w
     if(!window&&type>5){
       const tuck=type===7?1-smooth(p.getY(i)*.2,-.100,-.065):0,down=.010*seated.value
       v.z+=.012*tuck*seatShape.value.w;v.y-=tuck*(down+(.004-down)*seatShape.value.w)
     }
     const soft=type===5?.021:type===2?.015:.0055,gap=v.y-h-.001
     if(gap<soft)v.y+=edge*((type===5?soft/(2-gap/soft):soft*exp((gap-soft)/soft))-gap)
     return target.lerp(v.applyMatrix4(backToActor.value),mix)
   }
 })
 const trim=tailor(T,rig.root,layout?.plush)
 for(const mesh of skirts){
   dress.bind(mesh)
   const sample=mesh.getVertexPosition,to=V()
   mesh.getVertexPosition=function(i,target){
     sample.call(this,i,target)
     if(!dress.uniforms.gownOn.value)return target
     const share=dress.wear(this.geometry,i,to)
     return share?target.lerp(propped(to.applyMatrix4(this.matrixWorld)).applyMatrix4(backToActor.value),share):target
   }
 }
 dress.tuck(...['05','02'].map(k=>skirts.find(m=>m.name.startsWith(k))))
 const trail=ribbons(rig,dress)
 // 褶子最深的地方会碰到垫子，托住。和着色器里 worn 那一段是同一套。
 function propped(v){
   const pad=stoolPad.value,window=seatShape.value.y<.25
   const deep=pad.w>0?round.r+.004-hypot(v.x-pad.x,v.z-pad.y):brink[window?'window':'bed'](v.x,v.z)
   if(deep<=0)return v
   const flat=round.waist+swell.at(v.x,v.z),face=pad.w>0?flat-dent(press,v.x,flat,v.z,pads.desk.far):window?edged.window(v.x,v.z,nook(v,press,swell,brim.value)):edged.bed(v.x,v.z,bedding(v,press,swell))
   const gap=v.y-face-.001
   if(gap<.006&&gap>-.06)v.y+=smooth(deep,0,.02)*(.006*exp((gap-.006)/.006)-gap)
   return v
 }
 // 一坐下裙子就交给布去算。躺下时布先收回到躺着的样子上，再换成上面躺着的公式。
 // 站起来时布从腿上落回身上要一会儿，收得太快会猛地一抽，所以 free 每秒最多降 SLACK。
 const SLACK=2.5
 let free=0,last=-Infinity
 function wear(pose,sat,off,hold,seat,press=0,drape=null){
   const want=smooth(sat,0,.4)*(1-hold),time=pose.lifeTime,gone=time-last
   free=gone>=0&&gone<.25?max(want,free-SLACK*gone):want
   last=time
   const on=max(smooth(sat,0,.06),smooth(free,0,.15))*(1-off)
   const still=dress.step(time,{on,free,settled:smooth(sat,.8,1),seat,press,drape})
   // 模型自带的坐姿变形只有平平一片，照布弯的时候用不着。
   if(on)for(const o of skirts)o.morphTargetInfluences[0]*=1-on
   // 往后躺时飘带早一点收回身后，不跟着摊开的裙子往两边甩。
   trail(on*(1-smooth(hold,0,.6)),time,still)
 }
 // 躺下的半路上，布往躺着的样子上靠。p 是网上一格照骨架该在的地方，down 是它站直时离腰多低。
 function drape(p,down){
   p.y=laid(p,7,0,smooth(down,.126,.156))
   const gap=p.y-bedding(p,press,swell)-.002
   if(gap<.015)p.y+=smooth(p.x-1.45,-.024,.002)*(.015*exp((gap-.015)/.015)-gap)
 }
 return (s,pose,walk)=>{
   // 离开座位的窄道仍由导航接管，界面先留在“返回”。抬腿已开始，裙摆同时跟随。
   trim(walk.moving||walk.returning||walk.site==='plush',pose.lifeTime,!!pose.visit,pose.retreat)
   const anchor=rig.bones.Hips.getWorldPosition(pelvis.value)
   core.w=halfHeight>0&&!s&&!pose.visit&&hypot(anchor.x-core.x,anchor.z-core.z)<.83+max(axes.z,axes.w)?halfHeight:0
   const pushed=on=>{
     press=on.press;rest(on.swell)
     press.forEach((c,i)=>{pressA.value[i].set(c.ax,c.ay,c.az,c.round);pressB.value[i].set(c.bx,c.by,c.bz)})
   }
   stoolPad.value.w=0
   if(!s){
     seatShape.value.set(0,.20,0,0)
     seated.value=brim.value=0
     const on=walk.support
     if(pose.visit&&on?.site==='desk'){
       pushed(on)
       stoolPad.value.set(layout.stool.x,layout.stool.z,round.r/(round.r+round.squeeze*on.swell.mean()),1)
     }
     if(core.w>0||stoolPad.value.w)backToActor.value.copy(rig.root.matrixWorld).invert()
     const sat=pose.visit?pose.sit??0:0
     wear(pose,sat,0,0,on?.site==='desk'&&on.press?.length?stools.desk(on,layout):null)
     return
   }
   const w=smooth(s.at,s.site==='window'?.63:1.51,2.48)
   seated.value=smooth(s.at,2.34,3.025)
   pushed(s.support)
   if(walk.pillow!==pillow){pillow=walk.pillow;pillowTop.value.image.data.set(pillow.top);pillowTop.value.needsUpdate=true}
   brim.value=s.site==='window'?s.support.load:0
   seatShape.value.set(w,s.site==='window'?.20:.322,smooth(s.at,3.21,4.34)*(1-(s.recline??0)),s.recline??0)
   ankleL.value.copy(world(rig.bones.FootL));ankleR.value.copy(world(rig.bones.FootR))
   kneeL.value.copy(world(rig.bones.ShinL));kneeR.value.copy(world(rig.bones.ShinR))
   pelvis.value.copy(s.p)
   // 左边胯窝在胯的哪一侧。侧着时两条腿一上一下。
   const [L,R,P]=[kneeL,kneeR,pelvis].map(k=>k.value),ax=L.x+R.x-2*P.x,az=L.z+R.z-2*P.z,wide=.068*cos(s.spin??0)/hypot(ax,az)
   haunch.value.set(az*wide,.068*sin(s.spin??0),-ax*wide)
   facing.value.set(sin(s.yaw),cos(s.yaw))
   backToActor.value.copy(rig.root.matrixWorld).invert()
   const flat=s.recline??0
   wear(pose,s.sit,smooth(flat,.94,1),smooth(flat,.25,.92),s.support?.press?.length?stools[s.site](s.support):null,smooth(flat,.5,.9),flat?drape:null)
 }
}