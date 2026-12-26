// 按裁片区分缎带、泡袖和棉围裙。所有针脚在原生绑定坐标系，布料的受力方向随最终蒙皮法线转动。
// 这里只算哪里鼓、哪里凹、哪里有针脚，上什么颜色见 ../living-light.mjs。
import {pouchSeams} from './pouch.mjs'
export const weave=/* glsl */`
 vec3 weaveP=seamLocal*200.;
 float xw=abs(weaveP.x),yw=weaveP.y,zw=weaveP.z;
 float arc=atan(weaveP.x,weaveP.z-95.);
 float pleat=sin(18.*arc+.27*sin(weaveP.y*.053));
 float skirtLine=smoothstep(112.,191.,-weaveP.y)*(1.-smoothstep(348.,403.,-weaveP.y));
 vec2 thread=vec2(weaveP.x+.23*weaveP.z,weaveP.y+.26*weaveP.z);
 thread.x+=skirtLine*(pleat*3.3+.14*weaveP.y*sin(arc));
 // 脑后的蝴蝶结是胸前那只放大一倍多做的，布纹跟着加密，看起来仍是同一块料子。
 vec2 density=thread*vec2(1.77,2.29)*(1.+1.05*step(23.1,cutID)*step(cutID,23.3));
 vec2 resolve=1.-smoothstep(vec2(1.2),vec2(3.9),fwidth(density));
 float linen=dot(.043*sin(density+sin(density.yx)*.4),resolve);
 float rib=sin(.33*thread.y+.25*sin(.096*thread.x))*.012*(1.-smoothstep(2.,5.,fwidth(.33*thread.y)));
 float overlap=sin(5.*arc+weaveP.y*.033);
 float flank=softEdge*skirtLine;
 float fold=flank*(.139*pleat-.151*smoothstep(.42,.96,-pleat)*(.62+.38*overlap));
 float trim=abs(weaveP.y+299.+3.6*sin(11.*arc));
 float welt=flank*exp(-.086*trim*trim);
 float seam=flank*exp(-.25*(trim-4.)*(trim-4.));
 float basting=.49+.51*sin(149.*arc)*(1.-smoothstep(1.4,3.9,fwidth(149.*arc)));
 float indigo=1.-smoothstep(.145,.45,diffuseColor.r);
 float piece=floor(cutID+.5);
 float cuff=float(piece==19.||piece==21.);
 float bow=float(piece==23.);
 // 40 是围裙正中小兜的面子，41 是翻进去的里子。
 float pocket=float(piece==40.||piece==41.);
 float cotton=float(piece==6.||piece==25.)+pocket;
 float tailoring=0.;
 float canvasShadow=0.;
 float stitching=0.;
 // 泡袖的五道细褶从袖口的松紧带向肩顶散开，有内凹也有突起的弧面。
 float fluting=atan(zw-100.,yw+10.);
 float bunch=fluting*8.+sin(3.*fluting+.07*xw)+.028*(xw-160.);
 float puff=sin(bunch)*.58+.24*cos(bunch*2.2+.1*yw)+.18*sin(5.*fluting+.04*xw);
 float puckering=cuff*smoothstep(129.,194.,xw);
 tailoring+=cuff*(.094+.17*puckering)*puff;
 canvasShadow+=cuff*(.14+.15*smoothstep(169.,204.,xw))*smoothstep(.0,.74,-puff);
 // 蝴蝶结两翼在结芯处错开，右下垂带压在左边内衬上。
 float tailLine=abs(yw-2.2-.117*xw);
 float cinch=exp(-.0098*xw*xw);
 float bowFold=(yw-.173*xw)*(.071+.17*exp(-.036*xw));
 float bowWave=cos(bowFold+.41)*.55+.45*sin(2.*bowFold-.4);
 tailoring+=bow*(.33*bowWave+.21*cinch+.24*exp(-.061*(tailLine-12.)*(tailLine-12.)));
 canvasShadow+=.31*bow*exp(-.092*(xw-12.)*(xw-12.));
 // 领口、前襟、围裙由连贯曲线缝合。近景保留明线的节距，缩小时留下平顺的宽暗边。
 float front=cotton*smoothstep(126.,168.,zw);
 float band=yw+107.+.0006*xw*xw;
 float waist=exp(-.0091*(abs(band)-12.)*(abs(band)-12.));
 float edgeCurve=length(vec2(xw/143.,(yw+153.)/116.));
 float apron=front*smoothstep(123.,149.,-yw);
 float gather=sin(.17*xw+1.25*sin(.037*xw+.013*yw)+.029*yw);
 float depth=smoothstep(9.,55.,xw);
 float stitchLine=exp(-2600.*(edgeCurve-.964)*(edgeCurve-.964));
 float ruched=exp(-.008*(xw-61.)*(xw-61.))*(1.-smoothstep(82.,107.,-yw));
 float piping=exp(-150.*(edgeCurve-1.)*(edgeCurve-1.));
 float frill=sin(.172*xw+.136*yw+1.84*sin(.02*xw));
 tailoring+=front*(.08*ruched*cos(.15*yw)+.043*gather*depth+.035*cos(.091*xw)*exp(-.0012*band*band));
 tailoring+=apron*(.12*frill*smoothstep(1.04,1.21,edgeCurve)+.069*gather*depth);
 canvasShadow+=front*(.244*ruched+.31*waist+.12*smoothstep(62.,125.,xw));
 canvasShadow+=apron*(.207*piping+.15*exp(-.011*(band+22.)*(band+22.)));
 float embroider=atan(weaveP.x,-yw-153.)*99.;
 float stitches=.52+.48*sin(embroider)*(1.-smoothstep(1.7,3.4,fwidth(embroider)));
 stitching+=apron*stitchLine*stitches;
 stitching+=front*exp(-.346*(abs(band)-7.5)*(abs(band)-7.5))*(.53+.47*cos(.74*xw));
${pouchSeams}
`
// 面料厚度只转动法线，全部装饰仍挂在同一块可形变布面上。
export const pleatedNormal=/* glsl */`
  vec3 ds=dFdx(-vViewPosition),dt=dFdy(-vViewPosition);
  vec3 ns=cross(dt,normal),nt=cross(normal,ds);
  float det=dot(ds,ns);
  float depthThread=.0051*tailoring-.0024*canvasShadow+.00032*stitching;
  vec3 grad=dFdx(depthThread)*ns+dFdy(depthThread)*nt;
  normal=normalize(max(1.e-9,abs(det))*normal-sign(det)*grad);
`
