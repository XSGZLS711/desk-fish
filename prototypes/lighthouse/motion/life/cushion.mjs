// 在蒙皮之后处理软垫支撑，影子和离线测量使用同一弧面。坐到软垫上时发尾向两侧铺开，裙摆托在膝上。
import * as T from 'three'
import {tailor} from '../../portrait/skirt.mjs'
const {sin,cos,hypot,max,min,exp}=Math
const smooth=T.MathUtils.smoothstep
const support=`
attribute float supportKind;
attribute float hemPart;
uniform float seated;
uniform float pleat;
uniform vec3 ankleL;
uniform vec3 ankleR;
uniform vec4 seatShape;
uniform float compression;
uniform float byWindow;
uniform vec4 whaleCore;
uniform vec4 whaleAxes;
uniform vec3 kneeL;
uniform vec3 kneeR;
uniform vec3 pelvis;
uniform vec2 sag;
uniform vec2 facing;
uniform mat4 backToActor;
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
`
const bend=`
// 负编号只标识后发及耳后细丝。在碰到鲸背绒层前开始沿弧面轻轻偏开。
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
if((seatShape.x>.00001&&supportKind>.1)||(byWindow>.00001&&supportKind==1.)){
 vec3 pt=(modelMatrix*vec4(transformed,1.)).xyz;
 float x=pt.x,y=pt.y,z=pt.z;
 float k=supportKind<1.5?max(byWindow,smoothstep(.0,.185,seatShape.x)):seatShape.x;
 bool windowSeat=seatShape.y<.25;
 float height=seatShape.y-compression*(1.-smoothstep(.09,.242,distance(pt.xz,pelvis.xz)));
 float d=windowSeat?length(pt.xz)-1.62:x-1.45;
 float edge=smoothstep(-.024,.002,d);
 if(supportKind<1.5){
   float fly=smoothstep(.68,.92,y);
   // 双臂撑在床沿或窗垫时，背发先随上臂绕到肩后。肩线以上的短发和鬓边不跟动。
   float back=seatShape.x*(1.-smoothstep(.0,.38,seatShape.w));
   float side=abs(dot(vec2(facing.y,-facing.x),pt.xz-pelvis.xz));
   float pass=back*smoothstep(.074,.157,side)*(1.-smoothstep(.183,.328,pt.y-pelvis.y));
   if(windowSeat){
     // 两只靠垫分别收边。按切向分出各束走向，法向只在靠近织面时柔和地压扁。
     float contact=smoothstep(-.09,.161,-x-.83)*(1.-fly)*smoothstep(1.372,1.562,-z);
     pt.z+=contact*(.051+.056*smoothstep(.0,.166,-x-.847));
     float extra=dot(facing,pt.xz-pelvis.xz)+.082;
     pt.xz-=facing*pass*.5*(extra+sqrt(extra*extra+.0032));
     float blue=pt.z+2.178,striped=pt.z+1.807,dy=pt.y-.28;
     float b=-.888-.62*blue*blue-.44*dy*dy-.16*smoothstep(.185,.325,abs(blue));
     float s=-.854-.61*striped*striped-.46*dy*dy-.24*smoothstep(.093,.191,-striped);
     float limit=max(b,s)-.16*smoothstep(.501,.746,pt.y);
     float gap=pt.x-limit;
     if(gap<.064)pt.x+=.064*exp((gap-.064)/.064)-gap;
     float radius=length(pt.xz),excess=radius-2.443;
     float reduction=(1.-smoothstep(.287,.457,pt.y))*.5*(excess+sqrt(excess*excess+.00098));
     pt.xz-=pt.xz*reduction/max(.001,radius);
     // 朝玻璃的发梢沿座垫落下；织毯所在一片比裸坐垫高几毫米。
     float seatR=smoothstep(2.238,2.42,radius);
     float blanket=(1.-smoothstep(.0,.112,pt.x+.78-.37*(pt.z+2.1)))*(1.-smoothstep(2.116,2.181,-pt.z));
     height=max(height-.004*seatR,.198-.004*seatR+.019*blanket);
     float skim=seated*(1.-smoothstep(.214,.447,pt.y))*smoothstep(2.083,2.196,-pt.z);
     pt.y-=.022*skim;
     pt.x+=.018*skim*smoothstep(-.827,-.68,pt.x);
   }
   if(!windowSeat){
     float extra=dot(facing,pt.xz-pelvis.xz)+.113;
     pt.xz-=facing*pass*.5*(extra+sqrt(extra*extra+.0032));
     float fan=smoothstep(-.371,-.157,pt.z)*seatShape.w;
     pt.z-=fan*.082;
     pt.y-=fan*max(0.,pt.y-.338)*.73;
     // 靠枕两侧的发尾在掀被前收往枕边，软约束保留发束弧度。
     float gather=smoothstep(.35,.729,seatShape.w)*(1.-smoothstep(.394,.651,pt.y));
     float excess=max(.0,pt.z+.437);
     pt.z-=gather*(.602+.197*smoothstep(2.089,2.231,pt.x))*excess;
     pt.y+=.014*gather;

   }
 }else if(supportKind<2.5){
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
   pt.y-=seatShape.w*max(0.,pt.y-.485)*.81*smoothstep(-.15,-.037,pt.z);
   if(hemPart>9.)pt.y+=.02*(hemPart-9.)*seatShape.w;
   pt.xz-=left*(.051*seatShape.z*smoothstep(.139,.288,dot(left,pt.xz-pelvis.xz)));
   if(!windowSeat){
     // 床边双膝交替抬起，百褶和围裙共同跨过膝间，顶点按衣片层次回落。
     // 只给前片承托，肩带、腰间白边维持原生蒙皮。
     float turn=seated*(1.-smoothstep(.043,.57,seatShape.w));
     float knee=max(kneeL.y,kneeR.y)-pelvis.y;
     float high=smoothstep(-.053,.105,knee);
     float loose=smoothstep(.073,.146,along)*(1.-smoothstep(.136,.225,across));
     float bib=hemPart>8.5?smoothstep(.084,.160,-position.y*.2):1.;
     float front=turn*loose*bib;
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
     h+=hemPart>8.5?.008+.02*(hemPart-9.):hemPart==5.?-.009:hemPart==8.?-.012:0.;
     float fallEdge=max(calfEdge(pt.xz,kneeL,ankleL),calfEdge(pt.xz,kneeR,ankleR));
     float trimDrop=(.045+.012*high)*(1.-smoothstep(.02,.08,-slope));
     float drop=trimDrop*(1.-smoothstep(.012,.048,d))*(1.-.62*bib*(hemPart>8.5?1.:0.));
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
 // 窗座里，膝盖带动裙边。腰带下方收拢腿根，袜脚随踝骨折入鞋口。
 if(!windowSeat && hemPart==6.)pt.z-=.029*seatShape.w*smoothstep(-.241,-.145,z)*smoothstep(1.673,1.744,x);
 if(windowSeat && hemPart>.5 && seated>.0){
   vec2 dir=normalize(kneeL.xz+kneeR.xz-2.*pelvis.xz),side=vec2(dir.y,-dir.x);
   vec2 delta=vec2(x,z)-pelvis.xz;
   float along=dot(dir,delta),across=dot(side,delta),k=seatShape.z;
   if(hemPart<4.5)pt.y-=.006*k*smoothstep(.077,.115,y-pelvis.y);
   if(hemPart<2.5){
     float tuck=seated*(1.-smoothstep(.058,.157,along));
     pt.xz-=side*across*.238*tuck;
     pt.xz+=dir*.038*tuck;
     pt.y-=.036*tuck*smoothstep(.011,.094,y-pelvis.y);
   }else if(hemPart<4.5){
     bool l=hemPart>3.5;
     vec3 ankle=l?ankleL:ankleR;
     vec2 axis=normalize(ankle.xz-(l?kneeL:kneeR).xz),lat=vec2(axis.y,-axis.x);
     vec2 v=vec2(x,z)-ankle.xz;
     // 收进鞋口的位移在脚踝上方渐退。小腿放低时，袜口朝膝部多覆一圈。
     float p=dot(axis,v),u=dot(lat,v),sockY=position.y*.2;
     float go=k*smoothstep(-.097,-.027,p)*(1.-smoothstep(-.573,-.502,sockY));
     pt.xz+=go*(axis*(.009-p*.247)-lat*u*.284);
     pt.y-=go*(.018+.006*smoothstep(-.023,.024,p));
     vec3 up=(l?kneeL:kneeR)-ankle;
     pt+=up*(.052*seated*smoothstep(-.492,-.457,sockY)*(1.-smoothstep(.048,.134,length(up.xz))));
   }else if(hemPart>9.5){
     pt.y-=.032*k*(hemPart-10.);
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
     h+=(.007+.02*(hemPart-9.))*top-.0055*trim-.011*lining;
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
     float edge=max(.204,toe)+.009*top-.005*trim-.013*lining;
     float depth=fall*(.036+.127*skirt-.035*top);
     float lip=pelvis.y+.008+.023*top-.01*trim+.014*sin(21.*n+4.*d);
     pt.y-=min(depth,max(.0,pt.y-max(lip,edge)));
   }
 }
 if(!windowSeat && (supportKind<1.5 || supportKind==5.)){
   // 床枕的径向轮廓取自原生 tuft 曲面，接触带随肩颈侧滚，与床单的压深解耦。
   vec2 q=pt.xz-vec2(1.897,-.546);
   vec2 d=q/vec2(.33,.254);
   float radius=max(0.,1.-d.x*d.x)*max(0.,1.-d.y*d.y);
   float face=.361+.094*pow(radius,.46)-.004*smoothstep(.33,.58,radius);
   float w=smoothstep(.35,.95,seatShape.w)*smoothstep(.344,.432,face);
   float u=(q.x-(pelvis.x-1.893)*1.6)/.215,v=q.y/.152;
   float ink=exp(-u*u-v*v);
   face+=w*(-.053*ink+.006*exp(-27.7*(ink-.29)*(ink-.29)));
   float strength=(1.-smoothstep(.324,.368,abs(q.x)))*(1.-smoothstep(.248,.292,abs(q.y)));
   float a=pt.z+.055,t=2.03-pt.x;
   height=.332-compression*(1.-smoothstep(.09,.242,distance(pt.xz,pelvis.xz)))+.006*sin(12.*a+6.*t)+.006*cos(8.*a-2.*t)+.004*sin(22.*a+4.*t);
   height=mix(height,face,strength);
 }
 if(!windowSeat && supportKind>5.5)pt.y-=seatShape.w*(supportKind<6.5?.021:.011)*smoothstep(.521,.602,y);
 float soft=supportKind<1.5?.036:supportKind==5.?.021:supportKind<2.5?.015:.0055;
 float bound=height+(supportKind<1.5?.005:.001);
 float gap=pt.y-bound;
 if(hemPart<9.5 && gap<soft)pt.y+=edge*(soft*exp((gap-soft)/soft)-gap);
 if(windowSeat&&hemPart==7.)pt.y+=.0047*seated*(1.-smoothstep(.213,.248,pt.y));
 if(windowSeat && supportKind<1.5)pt.z=max(pt.z,-2.55);
 transformed=mix(transformed,(backToActor*vec4(pt,1.)).xyz,k);
}
`
const V=()=>new T.Vector3()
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
 const byWindow={value:0},compression={value:0},seatShape={value:new T.Vector4(0,0,0,0)},kneeL={value:V()},kneeR={value:V()},pelvis={value:V()},backToActor={value:new T.Matrix4()}
 const pleat={value:0},seated={value:0},sag={value:new T.Vector2(0,0)},ankleL={value:V()},ankleR={value:V()}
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
     Object.assign(shader.uniforms,{whaleCore,whaleAxes,facing,pleat,seated,ankleL,ankleR,compression,byWindow,seatShape,kneeL,kneeR,pelvis,sag,backToActor})
     shader.vertexShader=support+shader.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\n'+bend)
   }
 }
 install(depth)
 const hair=[]
 rig.root.traverse(mesh=>{
   if(!mesh.isSkinnedMesh)return
   const name=mesh.name
   const shoe=/^(28|29)__/.test(name)
   const type=shoe||name.startsWith('21__')?4:/^(00|01|04|11|14|22)__|^游丝/.test(name)?1:/^((02|05|06|24)__|围裙_)/.test(name)?2:/^(10|12|20|32)__/.test(name)?3:/^(30|31|35|38)__/.test(name)?4:/^(03|07|16|17)__/.test(name)?5:/^23__/.test(name)?6:/^(25|33|34)__/.test(name)?7:0
   const p=mesh.geometry.attributes.position
   // 围裙是 9。缝在它上面的小兜和小鲸鱼跟着同一条弧线，各高一点，高多少折进编号的小数里，两厘米合一。
   const loft=mesh.geometry.attributes.loft
   const part=loft?9:({12:1,10:2,20:3,32:4,'05':5,21:6,'02':7,24:8,'06':9})[name.slice(0,2)]??0
   const tail=/^(00__|游丝)/.test(name)
   const zones=new Float32Array(p.count).fill(tail?-1:part)
   if(loft)for(let i=0;i<p.count;i++)zones[i]+=loft.getX(i)/.02
   if(shoe){
     // 皮鞋靠脚跟一侧的绒口随脚踝略向下折，鞋掌、跟底和扣饰不动。
     for(let i=0;i<p.count;i++)zones[i]=10+smooth(.2*p.getY(i),-.647,-.593)*(1-smooth(.2*p.getZ(i),.053,.094))
   }
   mesh.geometry.setAttribute('hemPart',new T.Float32BufferAttribute(zones,1))
   mesh.geometry.setAttribute('supportKind',new T.Float32BufferAttribute(new Float32Array(p.count).fill(type),1))
   install(mesh.material)
   if(!type)return
   if(/^(00|01|04)__/.test(name))hair.push(mesh)
   mesh.customDepthMaterial=depth
   if(type===2)skirts.push(mesh)
   const sample=mesh.getVertexPosition
   mesh.getVertexPosition=function(i,target){
     sample.call(this,i,target)
     if(tail&&core.w>0)overWhale(target,this.matrixWorld)
     const mix=type===1?max(byWindow.value,smooth(seatShape.value.x,0,.185)):seatShape.value.x
     if(!mix)return target
     const v=target.clone().applyMatrix4(this.matrixWorld)
     const {x,y,z}=v,t=seatShape.value.z,window=seatShape.value.y<.25,above=loft?.getX(i)??0
     let h=seatShape.value.y-compression.value*(1-smooth(hypot(x-pelvis.value.x,z-pelvis.value.z),.09,.242))
     if(shoe){
       if(!window)return target
       v.y-=.032*t*(zones[i]-10)
       return target.lerp(v.applyMatrix4(backToActor.value),mix)
     }
     const edge=smooth(window?hypot(x,z)-1.62:x-1.45,-.024,.002)
     if(type===1){
       const ax=facing.value.x,az=facing.value.y
       const back=seatShape.value.x*(1-smooth(seatShape.value.w,0,.38))
       const side=Math.abs(az*(v.x-pelvis.value.x)-ax*(v.z-pelvis.value.z))
       const pass=back*smooth(side,.074,.157)*(1-smooth(v.y-pelvis.value.y,.183,.328))
       if(window){
         const q=smooth(-x-.83,-.09,.161)*(1-smooth(y,.68,.92))*smooth(-z,1.372,1.562)
         v.z+=q*(.051+.056*smooth(-x-.847,0,.166))
         const extra=ax*(v.x-pelvis.value.x)+az*(v.z-pelvis.value.z)+.082
         const drift=pass*.5*(extra+Math.sqrt(extra*extra+.0032))
         v.x-=ax*drift;v.z-=az*drift
         const blue=v.z+2.178,striped=v.z+1.807,dy=v.y-.28
         const b=-.888-.62*blue*blue-.44*dy*dy-.16*smooth(Math.abs(blue),.185,.325)
         const s=-.854-.61*striped*striped-.46*dy*dy-.24*smooth(-striped,.093,.191)
         const limit=max(b,s)-.16*smooth(v.y,.501,.746)
         const gap=v.x-limit
         if(gap<.064)v.x+=.064*exp((gap-.064)/.064)-gap
         const radius=hypot(v.x,v.z),excess=radius-2.443
         const reduction=(1-smooth(v.y,.287,.457))*.5*(excess+Math.sqrt(excess*excess+.00098))
         v.x-=v.x*reduction/max(.001,radius)
         v.z-=v.z*reduction/max(.001,radius)
         const seatR=smooth(radius,2.238,2.42)
         const blanket=(1-smooth(v.x+.78-.37*(v.z+2.1),0,.112))*(1-smooth(-v.z,2.116,2.181))
         h=max(h-.004*seatR,.198-.004*seatR+.019*blanket)
         const skim=seated.value*(1-smooth(v.y,.214,.447))*smooth(-v.z,2.083,2.196)
         v.y-=.022*skim
         v.x+=.018*skim*smooth(v.x,-.827,-.68)
       }
       if(!window){
         const extra=ax*(v.x-pelvis.value.x)+az*(v.z-pelvis.value.z)+.113
         const drift=pass*.5*(extra+Math.sqrt(extra*extra+.0032))
         v.x-=ax*drift;v.z-=az*drift
         const fan=smooth(v.z,-.371,-.157)*seatShape.value.w
         v.z-=fan*.082
         v.y-=fan*max(0,v.y-.338)*.73
         const gather=smooth(seatShape.value.w,.35,.729)*(1-smooth(v.y,.394,.651))
         const excess=max(0,v.z+.437)
         v.z-=gather*(.602+.197*smooth(v.x,2.089,2.231))*excess
         v.y+=.014*gather
       }
     }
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
       v.y-=seatShape.value.w*max(0,v.y-.485)*.81*smooth(v.z,-.15,-.037)
       v.y+=above*seatShape.value.w
       const pin=.051*t*smooth(az*x1-ax*z1,.139,.288)
       v.x-=az*pin;v.z+=ax*pin
       if(!window){
         const L=kneeL.value,R=kneeR.value,P=pelvis.value
         const turn=seated.value*(1-smooth(seatShape.value.w,.043,.57))
         const high=smooth(max(L.y,R.y)-P.y,-.053,.105)
         const loose=smooth(along,.073,.146)*(1-smooth(across,.136,.225))
         const bib=part===9?smooth(-p.getY(i)*.2,.084,.160):1
         const front=turn*loose*bib,trim=Number(part===5)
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
         h+=part===9?.008+above:part===5?-.009:part===8?-.012:0
         const fallEdge=max(calfEdge(v,L,ankleL.value),calfEdge(v,R,ankleR.value))
         const trimDrop=(.045+.012*high)*(1-smooth(-slope,.02,.08))
         const drop=trimDrop*(1-smooth(d,.012,.048))*(1-.62*bib*(part===9?1:0))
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
     if(!window&&part===6)v.z-=.029*seatShape.value.w*smooth(z,-.241,-.145)*smooth(x,1.673,1.744)
     if(window&&part&&part!==6&&seated.value>0){
       const L=kneeL.value,R=kneeR.value,P=pelvis.value
       const dx=L.x+R.x-2*P.x,dz=L.z+R.z-2*P.z
       const size=hypot(dx,dz),ax=dx/size,az=dz/size
       const along=(x-P.x)*ax+(z-P.z)*az,across=(x-P.x)*az-(z-P.z)*ax
       if(part<5)v.y-=.006*t*smooth(y-P.y,.077,.115)
       if(part<3){
         const tuck=seated.value*(1-smooth(along,.058,.157))
         v.x+=tuck*(ax*.038-az*across*.238)
         v.z+=tuck*(az*.038+ax*across*.238)
         v.y-=.036*tuck*smooth(y-P.y,.011,.094)
       }else if(part<5){
         const ankle=part===4?ankleL.value:ankleR.value,knee=part===4?L:R
         const dx=ankle.x-knee.x,dz=ankle.z-knee.z,len=hypot(dx,dz)
         const tx=dx/len,tz=dz/len,p=(x-ankle.x)*tx+(z-ankle.z)*tz,u=(x-ankle.x)*tz-(z-ankle.z)*tx
         const sockY=mesh.geometry.attributes.position.getY(i)*.2
         const go=t*smooth(p,-.097,-.027)*(1-smooth(sockY,-.573,-.502))
         v.x+=go*(tx*(.009-p*.247)-tz*u*.284)
         v.z+=go*(tz*(.009-p*.247)+tx*u*.284)
         v.y-=go*(.018+.006*smooth(p,-.023,.024))
         const join=.052*seated.value*smooth(sockY,-.492,-.457)*(1-smooth(len,.048,.134))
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
         let h=P.y+.1266-.039*smooth(n,.203,.339)-.167*smooth(d,.107,.241)
         const raiseL=max(0,L.y-P.y-.071)*(1-smooth(hypot(v.x-L.x,v.z-L.z),.068,.192))
         const raiseR=max(0,R.y-P.y-.069)*(1-smooth(hypot(v.x-R.x,v.z-R.z),.068,.192))
         h+=1.29*max(raiseL,raiseR)
         h+=.0037*Math.sin(d*121+n*7)*smooth(d,0,.113)
         h+=.007*top+above-.0055*trim-.011*lining
         const gap=v.y-h
         v.y+=fold*(.0032*gap/Math.sqrt(gap*gap+.00052)-gap)
         const wide=max(0,Math.abs(az*(v.x-P.x)-ax*(v.z-P.z))-.158)
         const ease=seated.value*(1-smooth(along,.133,.224))*(1-smooth(v.y-P.y,.118,.187))
         const press=Math.sign(across)*ease*(wide-.035*(1-Math.exp(-wide/.035)))
         v.x-=az*press;v.z+=ax*press
         const turned=trim*seated.value*(1-smooth(along,.062,.142))
         v.x+=(-az*across*.114+ax*.026)*turned
         v.z+=(ax*across*.114+az*.026)*turned
         v.y+=.021*turned
         const fall=pleat.value*smooth(n,.139+.082*top,.272+.045*top)
         const skirt=1-smooth(d,.005,.086)
         const over=fall*(.006+.025*skirt)
         v.x+=ax*over;v.z+=az*over
         const supportL=calfEdge(v,L,ankleL.value)
         const supportR=calfEdge(v,R,ankleR.value)
         const ankle=max(shinCloth(v,L,ankleL.value),shinCloth(v,R,ankleR.value))
         const gapTop=max(supportL,supportR)-.036
         const toe=gapTop+(ankle+.006-gapTop)*smooth(d,.004,.032)
         const edge=max(.204,toe)+.009*top-.005*trim-.013*lining
         const depth=fall*(.036+.127*skirt-.035*top)
         const lip=P.y+.008+.023*top-.01*trim+.014*sin(21*n+4*d)
         v.y-=min(depth,max(0,v.y-max(lip,edge)))
       }
     }
     if(!window&&(type===1||type===5)){
       const dx=v.x-1.897,dz=v.z+.546
       const radius=max(0,1-(dx/.33)**2)*max(0,1-(dz/.254)**2)
       let top=.361+.094*radius**.46-.004*smooth(radius,.33,.58)
       const load=smooth(seatShape.value.w,.35,.95)*smooth(top,.344,.432)
       const ink=exp(-(((dx-(pelvis.value.x-1.893)*1.6)/.215)**2+(dz/.152)**2))
       top+=load*(-.053*ink+.006*exp(-27.7*(ink-.29)**2))
       const strength=(1-smooth(Math.abs(dx),.324,.368))*(1-smooth(Math.abs(dz),.248,.292))
       const a=v.z+.055,t=2.03-v.x
       h=.332-compression.value*(1-smooth(hypot(v.x-pelvis.value.x,v.z-pelvis.value.z),.09,.242))+.006*sin(12*a+6*t)+.006*cos(8*a-2*t)+.004*sin(22*a+4*t)
       h+=strength*(top-h)
     }
     if(!window&&type>5)v.y-=seatShape.value.w*(type===6?.021:.011)*smooth(y,.521,.602)
     const soft=type===1?.036:type===5?.021:type===2?.015:.0055,gap=v.y-h-(type===1?.005:.001)
     if(gap<soft)v.y+=edge*(soft*exp((gap-soft)/soft)-gap)
     if(window&&part===7)v.y+=.0047*seated.value*(1-smooth(v.y,.213,.248))
     if(window&&type===1)v.z=max(v.z,-2.55)
     return target.lerp(v.applyMatrix4(backToActor.value),mix)
   }
 })
 const trim=tailor(T,rig.root,layout?.plush)
 let last=-Infinity
 return (s,pose,walk)=>{
   // 离开座位的窄道仍由导航接管，界面先留在“返回”。抬腿已开始，裙摆同时跟随。
   trim(walk.moving||walk.returning||walk.site==='plush',pose.lifeTime,!!pose.visit,pose.retreat)
   // 进入/退出窗座后切回自由导航，惯性仍会带着发梢越过靠枕边缘。
   // 用真实髋部离棉垫的距离渐退，不依赖当前是否保留了活动对象。
   const anchor=rig.bones.Hips.getWorldPosition(pelvis.value)
   core.w=halfHeight>0&&!s&&!pose.visit&&hypot(anchor.x-core.x,anchor.z-core.z)<.83+max(axes.z,axes.w)?halfHeight:0
   byWindow.value=smooth(-anchor.z,1.052,1.282)*smooth(-anchor.x,.135,.418)*(1-smooth(-anchor.x,.91,1.31))
   if(!s){
     seatShape.value.set(0,.20,0,0)
     compression.value=seated.value=0
     if(byWindow.value||core.w>0)backToActor.value.copy(rig.root.matrixWorld).invert()
     return
   }
   const w=smooth(s.at,s.site==='window'?.63:1.51,2.48)
   seated.value=smooth(s.at,2.34,3.025)
   pleat.value=s.site==='window'?smooth(s.at,2.82,3.3)*(1-smooth(s.at,5.65,6.31)):0
   compression.value=s.sink??0
   seatShape.value.set(w,s.site==='window'?.20:.322,smooth(s.at,3.21,4.34),s.recline??0)
   for(const o of hair)o.morphTargetInfluences[0]*=1-.81*w
   ankleL.value.copy(world(rig.bones.FootL));ankleR.value.copy(world(rig.bones.FootR))
   kneeL.value.copy(world(rig.bones.ShinL));kneeR.value.copy(world(rig.bones.ShinR))
   pelvis.value.copy(s.p)
   facing.value.set(sin(s.yaw),cos(s.yaw))
   // 两边膝盖各比胯低多少。腿蹬直又弯起来时膝盖一格能跳一厘米多，布慢一点跟，裙边才不抖。
   const dt=pose.lifeTime-last,ease=dt>=0&&dt<.2?1-exp(-dt/.05):1
   last=pose.lifeTime
   for(const [axis,knee] of [['x',kneeL],['y',kneeR]])sag.value[axis]+=(min(0,knee.value.y-pelvis.value.y)-sag.value[axis])*ease
   // 坐姿的裙形是照大腿放平做的。床高，坐在床沿腿还斜着，这时多留几分站着的垂势。
   if(s.site==='bed')for(const o of skirts)o.morphTargetInfluences[0]*=1-.8*smooth(-(sag.value.x+sag.value.y)/2,.06,.138)
   backToActor.value.copy(rig.root.matrixWorld).invert()
 }
}
