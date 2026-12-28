// 在蒙皮之后处理软垫支撑，影子和离线测量使用同一弧面。裙摆托在膝上。
// 长发在这里只让开软墩上的鲸背。躺在床上、靠在飘窗上时怎么摆，由 portrait/hair/lying.mjs 和 nook.mjs 管。
import * as T from 'three'
import {tailor} from '../../portrait/skirt.mjs'
import {brimGLSL,brimmed,dent,dentGLSL,pads} from '../support.mjs'
import {pillowFree,plot,topAt,topGLSL} from '../studio/pillow.mjs'
import {bearings} from '../bearing.mjs'
import {liftGLSL,plots,round,springs} from '../springy.mjs'
const {sin,cos,hypot,max,min,exp}=Math
const smooth=T.MathUtils.smoothstep
// 右鬓角搭在枕头上最多往外铺开多远，单位米。
const SPILL=.2
// 坐在床沿时裙子怎么垂，是照陷下去这么深配的。
const SEATED=.055
// 裙子一层一层摊在画凳上，每一层比垫面高多少：围裙、蓝裙、花边，最底下是内衬。编号见下面的 hemPart。
const ply=part=>part>8.5?.0085:part===7?.005:part===5?.0025:.001
const support=`
attribute float supportKind;
attribute float hemPart;
uniform float seated;
uniform float pleat;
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
uniform vec3 sag;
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
// 小腿斜立时，裙边只能沿着袜口外弧下垂。在膝间离开这两条承托带，布面便顺重力回落。
float shinCloth(vec2 pt,vec3 a,vec3 b){
 vec2 axis=b.xz-a.xz;
 float s=clamp(dot(pt-a.xz,axis)/max(.0001,dot(axis,axis)),0.,1.);
 vec3 joint=mix(a,b,s);
 float crown=a.y+.073-.132*smoothstep(.042,.119,distance(pt,a.xz));
 return max(crown,joint.y+.074-.018*s-.184*smoothstep(.038,.093,distance(pt,joint.xz)));
}
// 裙底内衬向膝间和侧边落下，不把膝盖外接矩形当作一整块硬板。
float calfEdge(vec2 pt,vec3 a,vec3 b){
 vec2 axis=b.xz-a.xz;
 float s=clamp(dot(pt-a.xz,axis)/max(.0001,dot(axis,axis)),0.,1.);
 vec3 joint=mix(a,b,s);
 float crown=a.y+.077-.224*smoothstep(.049,.095,distance(pt,a.xz));
 return max(crown,joint.y+.078-.014*s-.213*smoothstep(.052,.098,distance(pt,joint.xz)));
}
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
// 坐画凳时裙子摊在圆垫上，过了垫子的边再垂下去。垫子被压得往外鼓，跟着放宽。
if(stoolPad.w>0.&&supportKind==2.){
 vec3 pt=(modelMatrix*vec4(transformed,1.)).xyz;
 vec2 off=(pt.xz-stoolPad.xy)*stoolPad.z;
 float face=${round.waist.toFixed(3)}+liftAt(stoolPad.xy+off);
 float gap=pt.y-face+dent(vec3(pt.x,face,pt.z),${pads.desk.far.toFixed(3)})-(hemPart>8.5?${ply(9)}:hemPart==7.?${ply(7)}:hemPart==5.?${ply(5)}:${ply(8)});
 if(gap<.012)pt.y+=(1.-smoothstep(${round.r.toFixed(3)},${(round.r+.035).toFixed(3)},length(off)))*(.012*exp((gap-.012)/.012)-gap);
 transformed=(backToActor*vec4(pt,1.)).xyz;
}
if(seatShape.x>.00001&&supportKind>.1){
 vec3 pt=(modelMatrix*vec4(transformed,1.)).xyz;
 float x=pt.x,y=pt.y,z=pt.z;
 bool windowSeat=seatShape.y<.25;
 float height=windowSeat?nook(pt.xz):bedding(pt.xz);
 float d=windowSeat?length(pt.xz)-1.62:x-1.45;
 float edge=smoothstep(-.024,.002,d);
 if(supportKind<2.5){
   float reach=distance(pt.xz,pelvis.xz);
   float s=smoothstep(.048,.165,reach);
   float dL=distance(pt.xz,kneeL.xz),dR=distance(pt.xz,kneeR.xz);
   float liftL=max(0.,kneeL.y-pelvis.y-.008)*(1.-smoothstep(.052,.177,dL));
   float liftR=max(0.,kneeR.y-pelvis.y-.008)*(1.-smoothstep(.052,.177,dR));
   vec2 forward=normalize(kneeL.xz+kneeR.xz-2.*pelvis.xz);
   float along=dot(forward,pt.xz-pelvis.xz);
   float across=abs(dot(vec2(forward.y,-forward.x),pt.xz-pelvis.xz));
   float drape=.102*smoothstep(.117,.203,across)*smoothstep(.018,.129,along)
                +.046*smoothstep(.245,.305,along)*smoothstep(.04,.149,across);
   drape*=1.-smoothstep(.122,.203,pt.y-pelvis.y);
   pt.y+=seatShape.z*(max(liftL,liftR)*s-drape);
   pt.xz-=seatShape.z*forward*.016*smoothstep(.238,.318,along);
   vec2 left=vec2(forward.y,-forward.x);
   float fan=.023*smoothstep(.062,.143,across)*smoothstep(.032,.147,along);
   pt.xz+=left*seatShape.z*fan*sign(dot(left,pt.xz-pelvis.xz));
   // 躺下以后裙摆和围裙软下来，顺着腿铺开，两边垂到床单上，不再像站着时那样撑成一口钟。
   // 压和不压的交界要弯得圆。围裙的格子大，折得急了跟不上小兜，兜边会翘，小鲸鱼会被顶穿。
   float over=pt.y-.482+.034*smoothstep(-.02,.13,along)+.11*smoothstep(.10,.25,across),ease=clamp(over+.03,0.,.06);
   float sink=max(over,ease*ease/.12)*.83*smoothstep(-.15,-.037,pt.z);
   // 躺下和坐起来的半路上膝盖还拱着，布搭在腿上，只能压到腿面为止。
   float lay=max(max(overLeg(pt.xz,pelvis+haunch,kneeL,.088,.040),overLeg(pt.xz,pelvis-haunch,kneeR,.088,.040)),
                 max(overLeg(pt.xz,kneeL,ankleL,.040,.030),overLeg(pt.xz,kneeR,ankleR,.040,.030)));
   float excess=sink-pt.y+lay+(hemPart>8.5?.012:hemPart==8.?.003:.007);
   sink-=smoothstep(0.,.02,sink)*.5*(excess+sqrt(excess*excess+.00012));
   pt.y-=seatShape.w*sink;
   if(hemPart>9.)pt.y+=.02*(hemPart-9.)*seatShape.w;
   pt.xz-=left*(.051*seatShape.z*smoothstep(.139,.288,dot(left,pt.xz-pelvis.xz)));
   if(!windowSeat){
     // 床边双膝交替抬起，百褶和围裙共同跨过膝间，顶点按衣片层次回落。
     // 只给前片承托。
     float turn=seated*(1.-smoothstep(.043,.57,seatShape.w));
     float knee=max(kneeL.y,kneeR.y)-pelvis.y;
     float high=smoothstep(-.053,.105,knee);
     float loose=smoothstep(.073,.146,along)*(1.-smoothstep(.136,.225,across));
     float front=turn*loose;
     float trim=hemPart==5.?1.:0.;
     pt.xz+=forward*.012*front*trim;
     float n=dot(forward,pt.xz-pelvis.xz);
     float u=dot(left,pt.xz-pelvis.xz);
     float d=abs(u);
     float a=max(.018,kneeL.y-pelvis.y),b=max(.018,kneeR.y-pelvis.y);
     float up=mix(b,a,smoothstep(-.094,.094,u));
     float rise=up*.83+max(a,b)*.17;
     // 坐在床沿时大腿斜着往下，前片贴着两条腿各自的斜度铺，不悬在半空。过了膝盖就平着垂，两膝之间也不往下掉。
     float slope=mix(sag.y,sag.x,smoothstep(-.094,.094,u));
     rise+=slope*clamp(n/.19,0.,1.);
     float h=pelvis.y+.066+rise;
     h-=high*(.033*smoothstep(.185,.348,n)+.018*(1.-smoothstep(.051,.118,n)));
     h-=.028*(1.-high)*smoothstep(.117,.288,n);
     h-=mix(.132,.161,high)*smoothstep(.126,.239,d);
     float hang=smoothstep(.153,.302,n);
     // 小兜里揣着手机，撑着围裙这一截不往膝间掉，过了兜底才垂下去。窗边也是这样。
     float crease=hemPart>8.5?smoothstep(.221,.317,n):hang;
     h-=(.033+.047*high)*hang+.084*high*(1.-smoothstep(.008,.086,d))*crease;
     float support=max(shinCloth(pt.xz,kneeL,ankleL),shinCloth(pt.xz,kneeR,ankleR));
     h+=max(0.,support-h)*smoothstep(.091,.18,n);
     h+=.0048*sin(d*126.+n*8.)*smoothstep(.0,.114,d);
     h+=.012*smoothstep(.05,.128,n)*(1.-smoothstep(.183,.239,n));
     // 围裙的格子比小鲸鱼粗，折弯处小鲸鱼多垫半毫米。两边膝盖一高一低，布斜得陡，再多垫一点。
     h+=hemPart>8.5?.008+(.0222+.15*abs(a-b))*(hemPart-9.):hemPart==5.?-.009:hemPart==8.?-.012:0.;
     float fallEdge=max(calfEdge(pt.xz,kneeL,ankleL),calfEdge(pt.xz,kneeR,ankleR));
     float trimDrop=(.045+.012*high)*(1.-smoothstep(.02,.08,sag.z-slope));
     float drop=trimDrop*(1.-smoothstep(.012,.048,d))*(hemPart>8.5?.38:1.);
     h-=min(max(0.,h-fallEdge),drop*(hemPart>8.5?crease:smoothstep(.169,.283,n)));
     float gap=pt.y-h;
     pt.y+=front*(.0035*gap/sqrt(gap*gap+.00054)-gap);
     float edge=turn*(1.-loose)*smoothstep(.126,.215,across);
     pt.xz-=left*dot(left,pt.xz-pelvis.xz)*edge*trim*.042;
     pt.y-=edge*trim*.016;
   }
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
 if(windowSeat && hemPart>.5 && seated>.0){
   vec2 dir=normalize(kneeL.xz+kneeR.xz-2.*pelvis.xz),side=vec2(dir.y,-dir.x);
   vec2 delta=vec2(x,z)-pelvis.xz;
   float along=dot(dir,delta),across=dot(side,delta),k=seatShape.z;
   if(hemPart<4.5)pt.y-=.006*k*smoothstep(.077,.115,y-pelvis.y);
   if(hemPart<2.5){
     float tuck=seated*(1.-smoothstep(.058,.157,along));
     pt.xz-=side*across*.238*tuck;
     pt.xz+=dir*.038*tuck;
     // 弯着腰抬腿脱鞋、穿鞋时腿根顶得最高，往下多收一截，不从围裙里冒出来。
     float low=seated*(1.-smoothstep(.12,.19,along));
     pt.y-=(.036*tuck+.024*low)*smoothstep(.011,.094,y-pelvis.y);
   }else if(hemPart<4.5){
     // 小腿放低时，袜口朝膝部多覆一圈。
     vec3 up=hemPart>3.5?kneeL-ankleL:kneeR-ankleR;
     pt+=up*(.052*seated*smoothstep(-.492,-.457,position.y*.2)*(1.-smoothstep(.048,.134,length(up.xz))));
   }else if(hemPart!=6.){
     // 前裙依膝盖弧度分出围裙、百褶、蕾丝和内衬，保留裁片原有的小褶。
     float w=abs(across);
     float trim=hemPart==5.?1.:0.;
     float lining=hemPart==8.?1.:0.;
     float top=hemPart>8.5?1.:0.;
     float front=k*smoothstep(.17,.235,along)*(1.-smoothstep(.103,.198,w));
     // 大腿放平了，前片才摊开分层。早了裙边会先掀到胯那么高，晚了白衬会从蓝裙里冒出来。
     float level=1.-smoothstep(-.03,.05,pelvis.y-.5*(kneeL.y+kneeR.y));
     float fold=max(k,.74*seated*level)*smoothstep(.104,.173,along)*(1.-smoothstep(.147,.241,w));
     float shift=.022*front*trim;
     pt.xz-=side*across*.019*lining*smoothstep(.068,.146,w)*fold;
     pt.xz+=dir*shift;
     float n=dot(dir,pt.xz-pelvis.xz);
     float d=abs(dot(side,pt.xz-pelvis.xz));
     float h=pelvis.y+.1266-.039*smoothstep(.203,.339,n)-.167*smoothstep(.107,.241,d);
     float raiseL=max(.0,kneeL.y-pelvis.y-.071)*(1.-smoothstep(.068,.192,distance(pt.xz,kneeL.xz)));
     float raiseR=max(.0,kneeR.y-pelvis.y-.069)*(1.-smoothstep(.068,.192,distance(pt.xz,kneeR.xz)));
     h+=1.29*max(raiseL,raiseR);
     h+=.0037*sin(d*121.+n*7.)*smoothstep(.0,.113,d);
     // 脱鞋、抬腿时膝盖顶得高，布在膝前立起来，上下只差几毫米的几层会互相冒头，隔开一些。
     float steep=smoothstep(0.,.045,max(raiseL,raiseR));
     // 花边上半截压在蓝裙底下，本来看不见，多往里收，不从膝头冒出来。前片还没摊平时各层留着自己的小褶，收得更多。
     float flank=abs(position.x)/max(.001,length(position.xz)),under=trim*smoothstep(0.,.06,position.y+1.86-.12*flank*flank*flank);
     h+=(.007+.02*(hemPart-9.)+.006*steep)*top-(.0055+.010*steep)*trim-(.012+.040*(1.-fold))*under-(.011+.012*steep)*lining;
     float gap=pt.y-h;
     pt.y+=fold*(.0032*gap/sqrt(gap*gap+.00052)-gap);
     float wide=max(.0,abs(dot(side,pt.xz-pelvis.xz))-.158);
     float ease=seated*(1.-smoothstep(.133,.224,along))*(1.-smoothstep(.118,.187,pt.y-pelvis.y));
     pt.xz-=side*sign(across)*ease*(wide-.035*(1.-exp(-wide/.035)));
     // 屁股后侧的白荷叶边压进外裙下，回折处有余量，不把一条白边晾在座面上。
     float turned=trim*seated*(1.-smoothstep(.062,.142,along));
     pt.xz-=side*across*.114*turned;
     pt.xz+=dir*.026*turned;
     pt.y+=.021*turned;
     // 往里收到了坑的更深处，贴着那里的垫子，夹在垫子和蓝裙中间，不从蓝裙上面翻出来。
     // 坐下去、站起来那一阵离垫子还远，就不去够它，免得把花边扯长。
     if(turned>0.){height=nook(pt.xz);float apart=max(0.,pt.y-height);pt.y-=edge*turned*apart*(1.-smoothstep(.03,.07,apart));}
     // 转腿时围裙随膝间弧线垂落，前摆略向前翻，逐层露出水蓝裙褶与白边。
     // 鞋尖离开坐垫后再收褶。每条小腿的斜弧单独限制下垂深度。
     // 小兜里揣着手机，撑着围裙这一截不往膝间掉，过了兜底才垂下去。
     float fall=pleat*smoothstep(.139+.082*top,.272+.045*top,n);
     float skirt=(1.-smoothstep(.005,.086,d));
     float over=fall*(.006+.025*skirt);
     pt.xz+=dir*over;
     float supportL=calfEdge(pt.xz,kneeL,ankleL);
     float supportR=calfEdge(pt.xz,kneeR,ankleR);
     float ankle=max(shinCloth(pt.xz,kneeL,ankleL),shinCloth(pt.xz,kneeR,ankleR));
     float toe=mix(max(supportL,supportR)-.036,ankle+.006,smoothstep(.004,.032,d));
     float rim=max(.204,toe)+.009*top-.005*trim-.013*lining;
     float depth=fall*(.036+.127*skirt-.035*top);
     float lip=pelvis.y+.008+.023*top-.01*trim+.014*sin(21.*n+4.*d);
     pt.y-=min(depth,max(.0,pt.y-max(lip,rim)));
   }
 }
 // 上面这些只管腰带往下。腰带、裙腰和肩带照旧跟着身子，不然膝盖拱起来时腰带会掀到胸口，往后靠时肩带会陷进衣身里，断成一截一截的。
 if(hemPart>6.5)pt=mix(vec3(x,y,z),pt,smoothstep(.126,.156,-position.y*.2));
 if(!windowSeat && supportKind==5.){
   // 鬓角、鳍耳搭在枕头上，垫高一点，不和枕面叠在一起。
   // 右鬓角低过枕面多少，就往屋里铺开多少，朝外的一面在上。不然头一沉，它像被枕头吞掉一截。
   float under=hemPart>0.?max(0.,pillowAt(pt.xz)+.004-pt.y):0.;
   pt.x-=${SPILL}*(1.-exp(-under/${SPILL}));
   height=max(height,pillowAt(pt.xz)+.004+hemPart*smoothstep(0.,.02,under));
 }
 // 躺着时摊在床单上的裙边按床单的起伏托住，不然会一块一块陷下去，只露出几片。荷叶边缝在蓝裙里面，仰着时在上面。
 if(!windowSeat && supportKind<2.5)height+=(hemPart==5.?.0025:.001)*seatShape.w;
 if(!windowSeat && supportKind>5.5){
   // 坐直、仰着时腰往后弯，衣身和腰带之间会错开一条细缝，把衣身下沿掖到腰带底下。
   float tuck=supportKind>6.5?1.-smoothstep(-.100,-.065,position.y*.2):0.;
   pt.z+=.012*tuck*seatShape.w;pt.y-=tuck*mix(.010*seated,.004,seatShape.w);
 }
 float soft=supportKind==5.?.021:supportKind<2.5?.015:.0055;
 // 坐着时裙摆后沿的荷叶边比蓝裙更贴着垫子，不从蓝裙上面冒出来。
 float bound=height+.001-(hemPart==5.?.004*seated*(1.-seatShape.w):0.);
 float gap=pt.y-bound;
 // 发梢一层叠一层，压得慢一点，还分得出上下。
 if(gap<soft)pt.y+=edge*((supportKind==5.?soft/(2.-gap/soft):soft*exp((gap-soft)/soft))-gap);
 if(windowSeat&&hemPart==7.)pt.y+=.0047*seated*(1.-smoothstep(.013,.048,pt.y-.2-liftAt(pt.xz)));
 transformed=mix(transformed,(backToActor*vec4(pt,1.)).xyz,seatShape.x);
}
`
const V=()=>new T.Vector3()
function overStool(v,part,pad,press,swell){
 const x=(v.x-pad.x)*pad.z,z=(v.z-pad.y)*pad.z,face=round.waist+swell.at(pad.x+x,pad.y+z)
 const gap=v.y-face+dent(press,v.x,face,v.z,pads.desk.far)-ply(part)
 if(gap<.012)v.y+=(1-smooth(hypot(x,z),round.r,round.r+.035))*(.012*exp((gap-.012)/.012)-gap)
 return v
}
function bedding(v,press,swell){
 const a=v.z+.055,t=2.03-v.x,y=.325+.006*sin(12*a+6*t)+.006*cos(8*a-2*t)+.004*sin(22*a+4*t)+swell.at(v.x,v.z)
 return y-dent(press,v.x,y,v.z,pads.bed.far)
}
function nook(v,press,swell,load){
 const y=.2+swell.at(v.x,v.z)
 return y-brimmed(dent(press,v.x,y,v.z,pads.window.far),load)
}
function shinCloth(v,a,b){
 const x=b.x-a.x,z=b.z-a.z
 const f=max(0,min(1,((v.x-a.x)*x+(v.z-a.z)*z)/max(.0001,x*x+z*z)))
 const d=hypot(v.x-a.x-f*x,v.z-a.z-f*z)
 const crown=a.y+.073-.132*smooth(hypot(v.x-a.x,v.z-a.z),.042,.119)
 return max(crown,a.y+(b.y-a.y)*f+.074-.018*f-.184*smooth(d,.038,.093))
}
function calfEdge(v,a,b){
 const x=b.x-a.x,z=b.z-a.z
 const f=max(0,min(1,((v.x-a.x)*x+(v.z-a.z)*z)/max(.0001,x*x+z*z)))
 const d=hypot(v.x-a.x-f*x,v.z-a.z-f*z)
 const crown=a.y+.077-.224*smooth(hypot(v.x-a.x,v.z-a.z),.049,.095)
 return max(crown,a.y+(b.y-a.y)*f+.078-.014*f-.213*smooth(d,.052,.098))
}
function overLeg(v,ax,ay,az,b,ra,rb){
 const x=b.x-ax,z=b.z-az,s=max(0,min(1,((v.x-ax)*x+(v.z-az)*z)/max(.0001,x*x+z*z)))
 const d=hypot(v.x-ax-s*x,v.z-az-s*z)
 return ay+(b.y-ay)*s+ra+(rb-ra)*s*s-d*d/.11-3*max(0,d-.055)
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
 const pleat={value:0},seated={value:0},sag={value:V()},ankleL={value:V()},ankleR={value:V()}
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
 const touched=new Set(),skirts=[]
 const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.BackSide})
 function install(m){
   if(touched.has(m))return
   touched.add(m)
   const hook=m.onBeforeCompile,key=m.customProgramCacheKey()
   m.customProgramCacheKey=()=>key
   m.onBeforeCompile=(shader,r)=>{
     hook.call(m,shader,r)
     Object.assign(shader.uniforms,{seatLift,seatGrid,pillowTop,whaleCore,whaleAxes,facing,pleat,seated,ankleL,ankleR,pressA,pressB,brim,seatShape,kneeL,kneeR,pelvis,haunch,sag,backToActor,stoolPad})
     shader.vertexShader=support+shader.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\n'+bend)
   }
 }
 install(depth)
 rig.root.traverse(mesh=>{
   if(!mesh.isSkinnedMesh)return
   const name=mesh.name
   const type=name.startsWith('21__')?4:/^((02|05|06|24)__|围裙_)/.test(name)?2:/^(10|12|20|32)__/.test(name)?3:/^(30|31|35|38)__/.test(name)?4:/^(03|07|16|17)__/.test(name)?5:/^23__/.test(name)?6:/^(25|33|34)__/.test(name)?7:0
   const p=mesh.geometry.attributes.position
   // 围裙是 9。缝在它上面的小兜和小鲸鱼跟着同一条弧线，各高一点，高多少折进编号的小数里，两厘米合一。
   const loft=mesh.geometry.attributes.loft
   const part=loft?9:({12:1,10:2,20:3,32:4,'05':5,21:6,'02':7,24:8,'06':9})[name.slice(0,2)]??0
   const tail=name==='长发'
   const zones=new Float32Array(p.count).fill(tail?-1:part)
   if(loft)for(let i=0;i<p.count;i++)zones[i]+=loft.getX(i)/.02
   // 右鬓角记的是搭在枕头上时每一点垫多高，单位米：朝外的一面高，贴着脸的一面低。
   if(name.startsWith('07__')){
     const n=mesh.geometry.attributes.normal
     for(let i=0;i<p.count;i++){const a=p.getX(i),b=p.getZ(i)-.2;zones[i]=.005+.004*(n.getX(i)*a+n.getZ(i)*b)/hypot(a,b)}
   }
   mesh.geometry.setAttribute('hemPart',new T.Float32BufferAttribute(zones,1))
   mesh.geometry.setAttribute('supportKind',new T.Float32BufferAttribute(new Float32Array(p.count).fill(type),1))
   install(mesh.material)
   // 长发碰到鲸背时让开，影子跟着让。靠垫、窗子由 portrait/hair/nook.mjs 管。
   if(tail){
     const sample=mesh.getVertexPosition
     install(mesh.customDepthMaterial)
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
     if(type===2&&stoolPad.value.w)return overStool(target.applyMatrix4(this.matrixWorld),part,stoolPad.value,press,swell).applyMatrix4(backToActor.value)
     const mix=seatShape.value.x
     if(!mix)return target
     const v=target.clone().applyMatrix4(this.matrixWorld)
     const {x,y,z}=v,t=seatShape.value.z,window=seatShape.value.y<.25,above=loft?.getX(i)??0
     let h=window?nook(v,press,swell,brim.value):bedding(v,press,swell)
     const edge=smooth(window?hypot(x,z)-1.62:x-1.45,-.024,.002)
     if(type===2){
       const dist=p=>hypot(x-p.value.x,z-p.value.z)
       const lift=p=>max(0,p.value.y-pelvis.value.y-.008)*(1-smooth(dist(p),.052,.177))
       let ax=kneeL.value.x+kneeR.value.x-2*pelvis.value.x,az=kneeL.value.z+kneeR.value.z-2*pelvis.value.z
       const len=hypot(ax,az);ax/=len;az/=len
       const x1=x-pelvis.value.x,z1=z-pelvis.value.z
       const along=ax*x1+az*z1,across=Math.abs(az*x1-ax*z1)
       const drape=(.102*smooth(across,.117,.203)*smooth(along,.018,.129)
                   +.046*smooth(along,.245,.305)*smooth(across,.04,.149))*(1-smooth(v.y-pelvis.value.y,.122,.203))
       v.y+=t*(max(lift(kneeL),lift(kneeR))*smooth(dist(pelvis),.048,.165)-drape)
       const hem=t*.016*smooth(along,.238,.318)
       v.x-=ax*hem;v.z-=az*hem
       const fan=.023*smooth(across,.062,.143)*smooth(along,.032,.147)*t*Math.sign(az*x1-ax*z1)
       v.x+=az*fan;v.z-=ax*fan
       if(seatShape.value.w){
         const over=v.y-.482+.034*smooth(along,-.02,.13)+.11*smooth(across,.10,.25),ease=max(0,min(.06,over+.03))
         let sink=max(over,ease*ease/.12)*.83*smooth(v.z,-.15,-.037)
         const P=pelvis.value,L=kneeL.value,R=kneeR.value,H=haunch.value
         const lay=max(overLeg(v,P.x+H.x,P.y+H.y,P.z+H.z,L,.088,.040),overLeg(v,P.x-H.x,P.y-H.y,P.z-H.z,R,.088,.040),
           overLeg(v,L.x,L.y,L.z,ankleL.value,.040,.030),overLeg(v,R.x,R.y,R.z,ankleR.value,.040,.030))
         const excess=sink-v.y+lay+(part===9?.012:part===8?.003:.007)
         sink-=smooth(sink,0,.02)*.5*(excess+Math.sqrt(excess*excess+.00012))
         v.y-=seatShape.value.w*sink
       }
       v.y+=above*seatShape.value.w
       const pin=.051*t*smooth(az*(v.x-pelvis.value.x)-ax*(v.z-pelvis.value.z),.139,.288)
       v.x-=az*pin;v.z+=ax*pin
       if(!window){
         const L=kneeL.value,R=kneeR.value,P=pelvis.value
         const turn=seated.value*(1-smooth(seatShape.value.w,.043,.57))
         const high=smooth(max(L.y,R.y)-P.y,-.053,.105)
         const loose=smooth(along,.073,.146)*(1-smooth(across,.136,.225))
         const front=turn*loose,trim=Number(part===5)
         v.x+=ax*.012*front*trim;v.z+=az*.012*front*trim
         const n=ax*(v.x-P.x)+az*(v.z-P.z),u=az*(v.x-P.x)-ax*(v.z-P.z),d=Math.abs(u)
         const a=max(.018,L.y-P.y),b=max(.018,R.y-P.y),up=b+(a-b)*smooth(u,-.094,.094)
         const slope=sag.value.y+(sag.value.x-sag.value.y)*smooth(u,-.094,.094)
         const rise=up*.83+max(a,b)*.17+slope*min(1,max(0,n/.19))
         let h=P.y+.066+rise
         h-=high*(.033*smooth(n,.185,.348)+.018*(1-smooth(n,.051,.118)))
         h-=.028*(1-high)*smooth(n,.117,.288)
         h-=(.132+.029*high)*smooth(d,.126,.239)
         const hang=smooth(n,.153,.302),crease=part===9?smooth(n,.221,.317):hang
         h-=(.033+.047*high)*hang+.084*high*(1-smooth(d,.008,.086))*crease
         const support=max(shinCloth(v,L,ankleL.value),shinCloth(v,R,ankleR.value))
         h+=max(0,support-h)*smooth(n,.091,.18)
         h+=.0048*sin(d*126+n*8)*smooth(d,0,.114)
         h+=.012*smooth(n,.05,.128)*(1-smooth(n,.183,.239))
         h+=part===9?.008+above*(1.11+7.5*Math.abs(a-b)):part===5?-.009:part===8?-.012:0
         const fallEdge=max(calfEdge(v,L,ankleL.value),calfEdge(v,R,ankleR.value))
         const trimDrop=(.045+.012*high)*(1-smooth(sag.value.z-slope,.02,.08))
         const drop=trimDrop*(1-smooth(d,.012,.048))*(part===9?.38:1)
         h-=min(max(0,h-fallEdge),drop*(part===9?crease:smooth(n,.169,.283)))
         const gap=v.y-h
         v.y+=front*(.0035*gap/Math.sqrt(gap*gap+.00054)-gap)
         const edge=turn*(1-loose)*smooth(across,.126,.215)*trim
         v.x-=az*u*edge*.042;v.z+=ax*u*edge*.042
         v.y-=edge*.016
       }
     }
     if(!window&&(part===1||part===2)){
       const ax=facing.value.x,az=facing.value.y,P=pelvis.value
       const along=ax*(x-P.x)+az*(z-P.z),side=az*(v.x-P.x)-ax*(v.z-P.z)
       const tuck=seated.value*(1-smooth(seatShape.value.w,0,.62))*(1-smooth(along,.024,.148))
       v.x+=tuck*(.050*ax-.223*az*side)
       v.z+=tuck*(.050*az+.223*ax*side)
       v.y-=.033*tuck*smooth(v.y-P.y,0,.092)
     }
     if(!window&&part===6)v.z-=.012*seatShape.value.w*smooth(z,-.241,-.145)*smooth(x,1.673,1.744)
     if(window&&part&&part!==6&&seated.value>0){
       const L=kneeL.value,R=kneeR.value,P=pelvis.value
       const dx=L.x+R.x-2*P.x,dz=L.z+R.z-2*P.z
       const size=hypot(dx,dz),ax=dx/size,az=dz/size
       const along=(x-P.x)*ax+(z-P.z)*az,across=(x-P.x)*az-(z-P.z)*ax
       if(part<5)v.y-=.006*t*smooth(y-P.y,.077,.115)
       if(part<3){
         const tuck=seated.value*(1-smooth(along,.058,.157)),low=seated.value*(1-smooth(along,.12,.19))
         v.x+=tuck*(ax*.038-az*across*.238)
         v.z+=tuck*(az*.038+ax*across*.238)
         v.y-=(.036*tuck+.024*low)*smooth(y-P.y,.011,.094)
       }else if(part<5){
         const ankle=part===4?ankleL.value:ankleR.value,knee=part===4?L:R,len=hypot(ankle.x-knee.x,ankle.z-knee.z)
         const join=.052*seated.value*smooth(p.getY(i)*.2,-.492,-.457)*(1-smooth(len,.048,.134))
         v.x+=join*(knee.x-ankle.x);v.y+=join*(knee.y-ankle.y);v.z+=join*(knee.z-ankle.z)
       }else{
         const w=Math.abs(across)
         const trim=Number(part===5),lining=Number(part===8),top=Number(part===9)
         const front=t*smooth(along,.17,.235)*(1-smooth(w,.103,.198))
         const level=1-smooth(P.y-(L.y+R.y)/2,-.03,.05)
         const fold=max(t,.74*seated.value*level)*smooth(along,.104,.173)*(1-smooth(w,.147,.241))
         const shift=.022*front*trim
         const pinch=across*.019*lining*smooth(w,.068,.146)*fold
         v.x-=az*pinch;v.z+=ax*pinch
         v.x+=ax*shift;v.z+=az*shift
         const n=ax*(v.x-P.x)+az*(v.z-P.z),d=Math.abs(az*(v.x-P.x)-ax*(v.z-P.z))
         let crown=P.y+.1266-.039*smooth(n,.203,.339)-.167*smooth(d,.107,.241)
         const raiseL=max(0,L.y-P.y-.071)*(1-smooth(hypot(v.x-L.x,v.z-L.z),.068,.192))
         const raiseR=max(0,R.y-P.y-.069)*(1-smooth(hypot(v.x-R.x,v.z-R.z),.068,.192))
         crown+=1.29*max(raiseL,raiseR)
         crown+=.0037*Math.sin(d*121+n*7)*smooth(d,0,.113)
         const steep=smooth(max(raiseL,raiseR),0,.045)
         const flank=Math.abs(p.getX(i))/max(.001,hypot(p.getX(i),p.getZ(i))),under=trim*smooth(p.getY(i)+1.86-.12*flank**3,0,.06)
         crown+=(.007+.006*steep)*top+above-(.0055+.010*steep)*trim-(.012+.040*(1-fold))*under-(.011+.012*steep)*lining
         const gap=v.y-crown
         v.y+=fold*(.0032*gap/Math.sqrt(gap*gap+.00052)-gap)
         const wide=max(0,Math.abs(az*(v.x-P.x)-ax*(v.z-P.z))-.158)
         const ease=seated.value*(1-smooth(along,.133,.224))*(1-smooth(v.y-P.y,.118,.187))
         const inward=Math.sign(across)*ease*(wide-.035*(1-Math.exp(-wide/.035)))
         v.x-=az*inward;v.z+=ax*inward
         const turned=trim*seated.value*(1-smooth(along,.062,.142))
         v.x+=(-az*across*.114+ax*.026)*turned
         v.z+=(ax*across*.114+az*.026)*turned
         v.y+=.021*turned
         if(turned){h=nook(v,press,swell,brim.value);const apart=max(0,v.y-h);v.y-=edge*turned*apart*(1-smooth(apart,.03,.07))}
         const fall=pleat.value*smooth(n,.139+.082*top,.272+.045*top)
         const skirt=1-smooth(d,.005,.086)
         const over=fall*(.006+.025*skirt)
         v.x+=ax*over;v.z+=az*over
         const supportL=calfEdge(v,L,ankleL.value)
         const supportR=calfEdge(v,R,ankleR.value)
         const ankle=max(shinCloth(v,L,ankleL.value),shinCloth(v,R,ankleR.value))
         const gapTop=max(supportL,supportR)-.036
         const toe=gapTop+(ankle+.006-gapTop)*smooth(d,.004,.032)
         const rim=max(.204,toe)+.009*top-.005*trim-.013*lining
         const depth=fall*(.036+.127*skirt-.035*top)
         const lip=P.y+.008+.023*top-.01*trim+.014*sin(21*n+4*d)
         v.y-=min(depth,max(0,v.y-max(lip,rim)))
       }
     }
     if(part>6){
       const k=smooth(-p.getY(i)*.2,.126,.156)
       v.x=x+(v.x-x)*k;v.y=y+(v.y-y)*k;v.z=z+(v.z-z)*k
     }
     if(!window&&type===5){
       const ply=zones[i],under=ply?max(0,topAt(pillow.top,v.x,v.z)+.004-v.y):0
       v.x-=SPILL*(1-exp(-under/SPILL))
       h=max(h,topAt(pillow.top,v.x,v.z)+.004+ply*smooth(under,0,.02))
     }
     if(!window&&type===2)h+=(part===5?.0025:.001)*seatShape.value.w
     if(!window&&type>5){
       const tuck=type===7?1-smooth(p.getY(i)*.2,-.100,-.065):0,down=.010*seated.value
       v.z+=.012*tuck*seatShape.value.w;v.y-=tuck*(down+(.004-down)*seatShape.value.w)
     }
     const soft=type===5?.021:type===2?.015:.0055,gap=v.y-h-.001+(part===5?.004*seated.value*(1-seatShape.value.w):0)
     if(gap<soft)v.y+=edge*((type===5?soft/(2-gap/soft):soft*exp((gap-soft)/soft))-gap)
     if(window&&part===7)v.y+=.0047*seated.value*(1-smooth(v.y-.2-swell.at(v.x,v.z),.013,.048))
     return target.lerp(v.applyMatrix4(backToActor.value),mix)
   }
 })
 const trim=tailor(T,rig.root,layout?.plush)
 const knees={x:0,y:0}
 let last=-Infinity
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
     return
   }
   const w=smooth(s.at,s.site==='window'?.63:1.51,2.48)
   seated.value=smooth(s.at,2.34,3.025)
   pleat.value=s.site==='window'?smooth(s.at,2.82,3.3)*(1-smooth(s.at,5.65,6.31)):0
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
   // 两边膝盖各比胯低多少。腿蹬直又弯起来时膝盖一格能跳一厘米多，布慢一点跟，裙边才不抖。胯颠起来膝盖没动，搭在膝盖上的布也不动。
   const dt=pose.lifeTime-last,ease=dt>=0&&dt<.2?1-exp(-dt/.05):1
   last=pose.lifeTime
   for(const [axis,knee] of [['x',kneeL],['y',kneeR]]){
     knees[axis]+=(knee.value.y-knees[axis])*ease
     sag.value[axis]=min(0,knees[axis]-pelvis.value.y)
   }
   // 坐得深、颠到底的时候大腿没那么斜，两腿中间的布不跟着往下掉，照平常坐着的深浅算。
   sag.value.z=max(0,s.support.sink-SEATED)
   // 坐姿的裙形是照大腿放平做的。床高，坐在床沿腿还斜着，这时多留几分站着的垂势。
   if(s.site==='bed')for(const o of skirts)o.morphTargetInfluences[0]*=1-.8*smooth(sag.value.z-(sag.value.x+sag.value.y)/2,.06,.138)
   backToActor.value.copy(rig.root.matrixWorld).invert()
 }
}
