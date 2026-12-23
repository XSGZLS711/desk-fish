// 背后半扎的画法。整片的面打底，细纹顺着发丝，每束鼓起的那道棱略亮，反光和刘海一样哑，不横着连成亮带。
// 顶点上带着画头发要用的数，由建模脚本算好：
//   _hair  从发根到发梢的进度，离束边多远（负数），鼓起多少，每束自己的编号
//   _comb  横着数过去第几根发丝，近处和远处被挡住多少，层次（2 是发面，小数部分是往里多深，4 是衬底）
//   _flow  发丝的走向
import * as T from 'three'
const rgb=hex=>{
  const {r,g,b}=new T.Color(hex)
  return `vec3(${[r,g,b].map(v=>v.toFixed(5)).join(',')})`
}
const root=rgb('#29224f'),middle=rgb('#352e66'),tip=rgb('#6fa6f0')
const shade=rgb('#1f1b43'),shadeTip=rgb('#4676c4'),lining=rgb('#282850'),crease=rgb('#17163a')
const sheen=rgb('#4a4290'),sheenTip=rgb('#96bcf4'),gloss=rgb('#8b84cf'),glossTip=rgb('#a6ccfb')
const glow=rgb('#403f80'),rim=rgb('#7787ea')
export const varyings='varying vec4 vHair,vComb;varying vec3 vFlow,strand;\n'
export const attributes='attribute vec4 _hair,_comb,_flow;\n'
export const vertex=/* glsl */`
  vHair=_hair;vComb=_comb;strand=position;
  vec3 combFlow=_flow.xyz;
  #ifdef USE_SKINNING
    combFlow=(skinMatrix*vec4(combFlow,0.)).xyz;
  #endif
  vFlow=normalize(mat3(modelViewMatrix)*combFlow);
`
// 平摊着的头发会被压扁，法线跟着压过的面走，不能只随骨头转。
export const flattened=/* glsl */`
  vec3 combed=objectNormal;
  #include <skinnormal_vertex>
  #ifdef USE_SKINNING
    mat3 bent=mat3(skinMatrix);
    objectNormal=mat3(cross(bent[1],bent[2]),cross(bent[2],bent[0]),cross(bent[0],bent[1]))*combed;
  #endif
`
export const paint=/* glsl */`
  // 每束、每根发丝深一点浅一点是掷出来的。掷法用整数算，每张显卡都一样。常见的 fract(sin(n)*43758.5)
  // 各家算出来不同，Mac 上的深浅会和定稿的图对不上。混合用的是 hash-prospector 的 lowbias32（公有领域），
  // 起始数是挑过的，大束的深浅最接近定稿。
  float hairHash(float n){
    uint k=uint(int(n))+9667051u;
    k^=k>>16u;k*=0x7feb352du;k^=k>>15u;k*=0x846ca68bu;k^=k>>16u;
    return float(k>>8u)/16777216.;
  }
  float hairNoise(float x){float i=floor(x),k=fract(x);k=k*k*(3.-2.*k);return mix(hairHash(i),hairHash(i+1.),k);}
  // 细到不足一个像素时淡掉。
  float hairFade(float px,float freq){return 1.-smoothstep(.22,.70,px*freq);}
  // 这里的颜色就是要在画面上看到的。房间最后还要做一遍 ACES 色调映射，先反算回去。
  vec3 hairUntone(vec3 c){
    c=clamp(c,vec3(.0004),vec3(.93));
    vec3 y=mat3(.643038,.059269,.005962, .311187,.931436,.063929, .045775,.009295,.930118)*c;
    y=clamp(y,vec3(.0002),vec3(.98));
    vec3 A=1.-.983729*y,B=.0245786-.4329510*y,C=-(.000090537+.238081*y);
    vec3 v=(-B+sqrt(max(vec3(0.),B*B-4.*A*C)))/(2.*A);
    return mat3(1.764741,-.147028,-.036337, -.675778,1.160252,-.162436, -.088963,-.013224,1.198773)*v*(.6/.94);
  }
  vec3 hairPaint(vec3 N,vec3 V,vec3 upV,float lit){
    float t=vHair.x,edge=-vHair.y,crest=vHair.z,id=vHair.w,s=vComb.x,near=vComb.y,far=vComb.z,y=strand.y;
    // 编号从顶点插值过来会带一点误差，取整以后再拿去算随机数，否则会冒出噪点。
    float lock=floor(id*997.+.5),deep=clamp((vComb.w-2.)/.4,0.,1.),under=step(3.5,vComb.w);
    float crown=smoothstep(.55,1.2,y),down=1.-smoothstep(-1.62,.34,y);
    vec3 F=normalize(vFlow-N*dot(vFlow,N)+1e-5),B=cross(N,F);
    float px=max(1e-5,fwidth(s));
    float n1=hairNoise(s*7.+id*17.)-.5,n2=(hairNoise(s*24.+id*31.)-.5)*hairFade(px,24.),n3=(hairNoise(s*76.+id*47.)-.5)*hairFade(px,76.);
    // 刘海上的那种细丝纹，密度按画面上的粗细对齐。
    float u=s*2.3+id*17.,pu=px*2.3;
    float brush=.038*sin(28.*u+.64*sin(7.*u))*(1.-smoothstep(.03,.13,pu))
      +.048*sin(85.*u+.89*sin(23.*u))*(1.-smoothstep(.011,.052,pu))
      +.037*sin(173.*u+.8*cos(57.*u))*(1.-smoothstep(.005,.024,pu));
    brush*=.45+1.1*hairNoise(s*5.3+id*23.)+.25*sin(9.*t+7.*n1);
    vec3 Nf=normalize(N+B*(.26*n2+.22*n3));
    vec3 base=mix(mix(${root},${middle},smoothstep(.0,.32,t)),${tip},down);
    base*=1.+.136*n1+.085*n2+.051*n3+1.25*brush+.2*(hairHash(lock*2.)-.5);
    vec3 dark=mix(${shade},${shadeTip},down);
    // 鼓起处亮，往沟里慢慢沉下去。
    float open=mix(1.,smoothstep(.0,.78,crest),.86-.129*crown)*(1.-.60*near)*(1.-.34*far);
    float key=clamp(.5+.5*dot(Nf,normalize(V*.70+upV*.72)),0.,1.);
    float tone=clamp(open*mix(.62,1.,key)*mix(.6,1.05,lit),0.,1.);
    vec3 color=mix(mix(dark,base,smoothstep(.04,.86,tone)),dark*.82,deep*.62);
    float dotSize=max(1e-5,.5*(length(dFdx(strand))+length(dFdy(strand))));
    float line=(1.-smoothstep(.002,.010+dotSize,edge))*(1.-crown*.75);
    color=mix(color,${crease}*(1.+1.4*down),line*.46*clamp(.02/dotSize,.3,1.));
    // 光泽随弯势走，很宽很淡。细纹让边沿略微参差。
    vec3 H=normalize(V*.92106+normalize(upV-V*dot(upV,V)+1e-5)*.38942);
    float roll=1.-clamp(dot(N,V),0.,1.),a=dot(F,H)+.20*roll*roll+.051*n1+.057*n2+.036*n3,b=a+.11;
    float facing=smoothstep(.04,.60,dot(Nf,V)),bare=(1.-.85*deep)*(1.-.75*near);
    float body=facing*mix(1.,smoothstep(.12,.80,crest),1.-.65*crown)*bare*(1.-line)*(.42+.58*lit);
    color+=mix(${sheen},${sheenTip}*.72,down)*exp(-b*b/.2592)*.38*body;
    color=mix(color,mix(${gloss},${glossTip},down)*(.80+.24*lit),clamp(exp(-a*a/.0578)*body*.2*(.92+.7*n1+.5*n2),0.,1.));
    // 和刘海一样，每束鼓起的那道棱顺着发丝略亮，有的束亮些有的暗些。
    float spine=smoothstep(.25,.98,crest)*(.10+.90*hairHash(lock*2.+1.))*smoothstep(-.02,.22,t)*(1.-smoothstep(.50,.92,t));
    color+=mix(${sheen},${sheenTip}*.55,down)*spine*.6*facing*(.55+.45*key)*bare*(1.+1.5*brush)*(.5+.5*lit);
    // 头顶拢起来的那一片，另有一大片柔光托出圆弧。
    float dome=crown*pow(clamp(dot(Nf,normalize(V+upV*.95)),0.,1.),9.)*(1.-deep);
    color+=mix(${sheen},${gloss},.30)*dome*.26*(.4+.6*lit)*(.9+1.1*n2+.7*n1);
    color+=${glow}*pow(roll,3.)*.14*(1.-far);
    vec3 inside=mix(${lining},${shadeTip},down)*.70*(1.+.18*(hairNoise(abs(s)*22.)-.5))*(.8+.3*lit);
    return hairUntone(mix(color,inside,under));
  }
`
// 受光只分明暗，颜色照画。
export const finish=/* glsl */`
  vec3 received=totalDiffuse/max(vec3(.02),diffuseColor.rgb);
  float lit=clamp(dot(received,vec3(.3,.45,.25))*1.05,0.,1.25);
  vec3 upV=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
  outgoingLight=hairPaint(normalize(normal),normalize(geometryViewDir),upV,min(lit,1.))*(.98+.06*lit);
`
// 房间的光只带来一点冷暖，边光一律偏冷，窄缝不发亮。用到的量由 living-light.mjs 先算好。
export const light=/* glsl */`
  vec3 ambience=reflected+brassLamp*.35;
  float mean=dot(ambience,vec3(.33));
  outgoingLight*=mix(vec3(1.),ambience/max(.02,mean),.10)*(1.+.08*mean);
  outgoingLight+=${rim}*pow(sideRoll,2.2)*smoothstep(.25,.9,vHair.z)*(1.-vComb.z)*.28*(.30+.70*toBay)*(.4+.6*through);
`
