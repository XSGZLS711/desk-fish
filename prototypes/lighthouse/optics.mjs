// 全部画面来自同一场景。先存线性光和真实深度，再由附近表面的距离、朝向估算间接光遮蔽。
// 半分辨率计算遮蔽与亮源，显示时按深度重新采样，避免把桌沿的影子拖到窗外。
import * as T from 'three'
import {depthFirst} from '@desk/desktop3d/depth-first.mjs'
import {palette} from '@desk/desktop3d/paint.mjs'
import {SMAAPass} from '@desk/spike3d/vendor/SMAAPass.js'
// 她身上的颜色照挂件那套画好就不再改，不过房间的色调曲线，只在贴近的地方收一点影子。画她的材质把透明度写成这几个数，
// 这里就认得出来，也分得清是哪一样，见 living-light.mjs。
export const marks={cloth:'.3',skin:'.15',line:'.05'}
const vertex=`
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`
const common=`
varying vec2 coord;
uniform vec2 texel;
uniform sampler2D image;
uniform highp sampler2D depthImage;
uniform vec4 lens;
float depthAt(vec2 uv){return lens.x/(lens.y-texture2D(depthImage,uv).r);}
vec3 positionAt(vec2 uv){
  // 半尺寸片元中心在偶数宽度下恰落到全尺寸深度纹素的边界。
  // 显式对准同一个纹素中心，法线的差分和实际读取位置保持一致。
  vec2 center=(floor(uv/texel+.002)+.5)*texel;
  return vec3((center*2.-1.)*lens.zw,-1.)*depthAt(center);
}
float luminance(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`
const sample=`
void main(){
  vec3 p=positionAt(coord);
  vec3 glow=vec3(0.);
  for(int j=0;j<4;++j){
    vec2 q=vec2(mod(float(j),2.),float(j/2))-.5;
    vec3 c=texture2D(image,coord+q*texel*1.8).rgb;
    glow+=min(vec3(2.6),c)*smoothstep(.87,2.72,luminance(c));
  }
  glow*=.25;
  if(-p.z>9.0){gl_FragColor=vec4(glow,1.);return;}
  vec2 u=vec2(texel.x,0.);
  vec2 v=vec2(0.,texel.y);
  vec3 xl=p-positionAt(coord-u),xr=positionAt(coord+u)-p;
  vec3 yb=p-positionAt(coord-v),yt=positionAt(coord+v)-p;
  vec3 normal=normalize(cross(abs(xl.z)<abs(xr.z)?xl:xr,abs(yb.z)<abs(yt.z)?yb:yt));
  float turn=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 dir=vec2(cos(turn),sin(turn));
  float occlusion=0.;
  float footprint=2.*texel.y*lens.w*(-p.z);
  float radius=clamp(footprint*64.,.061,.221);
  vec2 radScreen=radius*texel/footprint;
  for(int i=0;i<16;i++){
    // 螺旋布点。近距离把采样集中到接触处，远景覆盖一条桌腿或缝隙。
    float t=(float(i)+.5)/16.;
    float f=.033+.94*t*t;
    vec2 uv=coord+dir*max(f*radScreen,1.6*texel);
    vec3 delta=positionAt(uv)-p;
    float d=length(delta);
    float nDot=max(0.,(dot(delta,normal)-max(.00042,.38*footprint))/max(d,.0001)-.057);
    occlusion+=nDot*(1.-smoothstep(.34,1.,d/radius));
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
  }
  float ao=exp(-occlusion*.281);
  gl_FragColor=vec4(glow,clamp(ao,.36,1.));
}
`
const output=palette+`
#include <tonemapping_pars_fragment>
uniform sampler2D nearby;
uniform sampler2D halo;
void main(){
  float z=depthAt(coord), gain=0., total=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 f=vec2(float(i),float(j));
    vec2 st=coord+f*texel*2.1;
    float weight=(1.-smoothstep(.001,.014,abs(depthAt(st)-z)/max(z,.2)))/(1.+.48*dot(f,f));
    gain+=weight*texture2D(nearby,st).a;
    total+=weight;
  }
  vec4 seen=texture2D(image,coord);
  vec3 color=seen.rgb,light=texture2D(halo,coord).rgb;
  float ao=gain/max(.001,total);
  // 飘在她前面的半透明的东西会把记号冲淡，冲淡几成就按房间的算几成。
  float hers=clamp((1.-seen.a)/.7,0.,1.);
  // 布上的影子偏紫，手脚上的偏暖。脸、眼睛和线条不收，不然合上眼时眼皮的褶子会像皱纹。
  vec3 tuck=seen.a<.1?vec3(0.):seen.a<.22?vec3(.55,.92,.90):vec3(.90,.98,.68);
  vec3 her=min(vec3(1.),underWhite(color*pow(vec3(ao),tuck)+light*.13));
  float spec=smoothstep(.45,1.7,luminance(color));
  color*=mix(vec3(.97,1.,1.03)*ao+vec3(.03,0.,-.03),vec3(1.),.14+.47*spec);
  color+=light*.13;
  // 画完还要磨边，不直接上屏，引擎就不替它过色调曲线、转成屏幕的颜色，这里自己来。
  gl_FragColor=sRGBTransferOETF(vec4(mix(ACESFilmicToneMapping(color),her,hers),1.));
}`
const blur=`
uniform sampler2D glow;
uniform vec2 axis;
void main(){
  vec3 c=texture2D(glow,coord).rgb*.20;
  for(int i=1;i<=4;i++){
    float w=i==1?.168:(i==2?.125:(i==3?.073:.034));
    vec2 d=axis*(float(i)*3.1-.8);
    c+=w*(texture2D(glow,coord+d).rgb+texture2D(glow,coord-d).rgb);
  }
  gl_FragColor=vec4(c,1.);
}`
export function optics(renderer,scene,camera) {
  if(!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))return ()=>{
    renderer.render(scene,camera)
    // 直接画到画布上，她身上的记号会当真透出网页的底色，补成不透明的。
    const gl=renderer.getContext()
    gl.colorMask(false,false,false,true)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.colorMask(true,true,true,true)
  }
  const make=(depthBuffer=false)=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer,generateMipmaps:false})
  const main=make(true),near=make(),h=make(),v=make(),done=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
  main.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
  const quad=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const plane=new T.PlaneGeometry(2,2)
  const texel=new T.Vector2(),lens=new T.Vector4(),size=new T.Vector2()
  const uni={texel:{value:texel},lens:{value:lens},image:{value:main.texture},depthImage:{value:main.depthTexture}}
  function pass(fragment,extra={}){
    const m=new T.ShaderMaterial({depthWrite:false,depthTest:false,vertexShader:vertex,fragmentShader:common+fragment,uniforms:{...uni,...extra}})
    const mesh=new T.Mesh(plane,m)
    mesh.frustumCulled=false
    return target=>{renderer.setRenderTarget(target);renderer.render(mesh,quad)}
  }
  const ambient=pass(sample)
  const ax=new T.Vector2(),ay=new T.Vector2()
  const horizontal=pass(blur,{glow:{value:near.texture},axis:{value:ax}})
  const vertical=pass(blur,{glow:{value:h.texture},axis:{value:ay}})
  const finish=pass(output,{nearby:{value:near.texture},halo:{value:v.texture}})
  // 发梢、窗棂的边是锯齿，最后照着画好的一张找出来磨平。让显卡每个像素多看几处也行，可她头发上的三角面太碎，Mac 上一张要多花四十毫秒。
  // 这是三维引擎自带的 SMAA。它自带的 FXAA 更省，但会把嘴这样细的线磨花。
  const smooth=new SMAAPass(1,1)
  smooth.renderToScreen=true
  // 中间第一张它存成半精度小数，每个点八个字节。里面只有两个是或不是，两个字节就够，画出来一个点不差，显卡少搬一大半。
  // 第二张记四边各掺几成，不能跟着改：存粗了，横竖两边哪边掺得多会判反，边上就变了样。
  Object.assign(smooth.edgesRT.texture,{format:T.RGFormat,type:T.UnsignedByteType})
  // 差多少才算边。她的头发颜色深，绺和绺之间差得少，照默认的 0.1 找不全。
  smooth.materialEdges.defines.SMAA_THRESHOLD='0.05'
  const draw=depthFirst(renderer,scene,camera)
  renderer.info.autoReset=false
  let ready=false
  renderer.domElement.addEventListener('webglcontextrestored',()=>{ready=false})
  return ()=>{
    const {x:w,y:hgt}=renderer.getDrawingBufferSize(size)
    if(main.width!==w||main.height!==hgt){
      for(const whole of [main,done,smooth])whole.setSize(w,hgt)
      near.setSize(Math.ceil(w/2),Math.ceil(hgt/2))
      h.setSize(Math.ceil(w/5),Math.ceil(hgt/5));v.setSize(h.width,h.height)
      texel.set(1/w,1/hgt);ax.set(1.7/w,0);ay.set(0,1.7/hgt)
    }
    const {near:n,far:f,aspect}=camera
    const tan=Math.tan(camera.fov*Math.PI/360)
    lens.set(f*n/(f-n),f/(f-n),tan*aspect,tan)
    renderer.info.reset()
    renderer.setRenderTarget(main)
    // 同一渲染目标下预编译一次，包括开场由近墙遮住的材质。
    if(!ready){renderer.compile(scene,camera);draw.compile();ready=true}
    draw()
    ambient(near);horizontal(h);vertical(v);finish(done);smooth.render(renderer,null,done)
  }
}
