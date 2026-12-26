// 深靛眉下的窗光分为两层。外侧冷色天光折入虹膜，靠鼻侧的主映像随注视方向轻微偏移。
// look 是眼珠再往旁边、上下偏多少，pupil 和 shine 是瞳仁、反光放大几成。
export const glaze=`
uniform vec2 look;
uniform float pupil;
uniform float shine;
vec3 eye() {
  float side=sign(original.x);
  float low=smoothstep(.16,.93,reading);
  vec2 center=vec2(side*(79.29-2.13*low)+gaze+look.x,542.86+20.71*low-4.3*notice-.84*delight-2.29*laugh+look.y);
  vec2 p=original.xy-center;
  p.x*=side;
  vec2 u=vec2((p.x+.043*p.y)/33.48,p.y/41.23);
  float r=length(u);
  vec3 white=mix(vec3(1.,.942,.912),vec3(.599,.475,.631),smoothstep(149.,198.,701.-original.y));
  float a=atan(u.y,u.x);
  float s=sin(12.*a+.67*side+1.3*cos(9.*r))*sin(7.*a-1.7*side);
  float w=cos(7.*u.y+sin(u.x*8.)+.71*side)*sin(u.x*13.+cos(u.y*8.)+1.3*side);
  float m=sin(26.*u.x+1.2*cos(u.y*23.+side))*sin(u.y*29.+sin(28.*u.x));
  float y=u.y+.034*s+.042*w+.027*m;
  float ice=1.-smoothstep(.80,.99,r+.024*w);
  vec3 ring=mix(vec3(.136,.086,.232),vec3(.171,.283,.632),smoothstep(-.17,.89,u.y));
  vec3 dye=mix(vec3(.109,.064,.184),vec3(.329,.266,.583),smoothstep(-.87,.056,y));
  dye=mix(dye,vec3(.232,.452,.851),smoothstep(.03,.53,y));
  float tide=smoothstep(.157,.92,y+.195*u.x*u.x);
  dye=mix(dye,vec3(.331,.689,.944),tide);
  dye+=vec3(.118,.067,.202)*spot(u-vec2(.57,.042),vec2(.219,.359));
  dye+=vec3(.096,.151,.192)*spot(u-vec2(-.34,.142),vec2(.331,.507));
  dye+=vec3(.29,.167,.113)*spot(u-vec2(-.10,.714),vec2(.551,.218));
  dye+=vec3(.098,.071,.091)*(w*.38+s*.26+m*.49)*(.27+.73*tide);
  vec3 iris=mix(ring,dye,ice);
  // 瞳心向内轻收，下段透暖紫，保留纵向眼型。
  vec2 q=p-vec2(-1.36,1.32);
  q.x+=.056*q.y;
  vec2 size=vec2(9.23,13.74)*(1.+.136*delight+.127*notice-.067*low+.064*laugh)*pupil;
  vec3 core=mix(vec3(.106,.051,.134),vec3(.27,.179,.454),smoothstep(-.33,.28,u.y));
  core+=vec3(.178,.122,.124)*spot(q-vec2(1.32,2.7),vec2(4.9,6.87));
  iris=mix(iris,core,oval(q,size));
  // 反光是窗户照进来的，眼珠转过去时它留在后面一点。
  vec2 reflection=p+vec2(.16*side*gaze+1.04*side,.69*side-.91*low)+.3*vec2(side*look.x,look.y);
  vec2 upper=reflection-vec2(-11.31,-11.9);
  upper=mat2(.908,.418,-.418,.908)*upper;
  upper.x+=.043*(upper.y*upper.y-14.);
  float glint=pow(pow(abs(upper.x)/((6.73-.46*side)*shine),2.54)+pow(abs(upper.y)/((6.24-.41*side)*shine),2.54),1./2.54);
  float cloud=spot(upper,vec2(10.71,9.33));
  iris+=mix(vec3(.178,.225,.281),vec3(.307,.248,.207),.5+.5*side)*cloud;
  iris=mix(iris,vec3(1.173,1.118,1.07),1.-smoothstep(.741,1.148,glint));
  vec2 farLight=reflection-vec2(14.31,-13.62);
  iris+=vec3(.258,.237,.318)*spot(farLight,vec2(9.73,6.13));
  iris=mix(iris,vec3(.89,.874,1.035),oval(farLight,vec2(3.3+.36*side,3.16+.54*side)*(2.*shine-1.)));
  iris+=vec3(.51,.41,.26)*oval(reflection-vec2(18.16,-2.83),vec2(1.18,1.57));
  iris+=vec3(.31,.27,.179)*oval(reflection-vec2(18.39,13.62),vec2(1.41,2.53));
  iris+=vec3(.158,.114,.154)*spot(u-vec2(-.39,.634),vec2(.19,.095));
  return mix(white,iris,oval(u,vec2(1.)));
}
`
