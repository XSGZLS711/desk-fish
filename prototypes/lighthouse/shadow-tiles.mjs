// 阴影贴图缩成小格，太阳的八个点见方一格，画灯的软边窄，四个点一格。每格记下附近最近和最远的遮挡。
// 画屋子时先看小格：比附近的遮挡都近就是全亮，比它们都远就是全暗，结果已经定了，不用再取二十五次贴图。
// 另记会动的东西新盖上去的影子有多近，画面的底图靠它知道哪些地方要重画。
import * as T from 'three'
import {sheet} from './quad.mjs'
const shrink=`
#include <packing>
uniform sampler2D now,still;
uniform int side;
void main(){
  ivec2 from=ivec2(gl_FragCoord.xy)*side;
  float near=2.,far=-1.,fresh=2.;
  for(int j=0;j<side;j++)for(int i=0;i<side;i++){
    vec4 a=texelFetch(now,from+ivec2(i,j),0);
    float d=unpackRGBAToDepth(a);
    near=min(near,d);far=max(far,d);
    if(a!=texelFetch(still,from+ivec2(i,j),0))fresh=min(fresh,d);
  }
  gl_FragColor=vec4(near,far,fresh,1.);
}`
// 找遮挡只伸出六个点，看四周一格就够，记在 xy。影子的软边最多伸出十五个点，要看两格，最远的记在 z，新盖上去的记在 w。
const widen=`
uniform highp sampler2D tiles;
void main(){
  ivec2 here=ivec2(gl_FragCoord.xy),last=textureSize(tiles,0)-1;
  vec4 all=vec4(2.,-1.,-1.,2.);
  for(int j=-2;j<3;j++)for(int i=-2;i<3;i++){
    vec3 t=texelFetch(tiles,clamp(here+ivec2(i,j),ivec2(0),last),0).rgb;
    if(max(abs(i),abs(j))<2)all.xy=vec2(min(all.x,t.x),max(all.y,t.y));
    all.zw=vec2(max(all.z,t.y),min(all.w,t.z));
  }
  gl_FragColor=all;
}`
// 着色器里用的两张小格：sunTiles 是太阳的，lampTiles 是画灯的。
export function shadowTiles(renderer) {
  if(!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))return null
  const uniforms={sunTiles:{value:null},lampTiles:{value:null}},sets=new Map()
  const now={value:null},still={value:null},side={value:0},tiles={value:null}
  const first=sheet(renderer,shrink,{now,still,side}),second=sheet(renderer,widen,{tiles})
  const make=(w,h)=>new T.WebGLRenderTarget(w,h,{type:T.FloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false})
  const measure=(map,base,rough,to)=>{now.value=map.texture;still.value=base.texture;tiles.value=rough.texture;first(rough);second(to)}
  // 每次重画完一盏灯的阴影就叫一次。base 是只有不动的东西的那张底图，renewed 是底图这次也重画了。
  function update(light,base,renewed) {
    const {map}=light.shadow,back=renderer.getRenderTarget(),n=light.isSpotLight?4:8
    if(!sets.has(light)){
      const [rough,all,bare]=Array.from({length:3},()=>make(map.width/n,map.height/n))
      sets.set(light,{rough,all,bare,slot:uniforms[light.isSpotLight?'lampTiles':'sunTiles']})
    }
    const {rough,all,bare,slot}=sets.get(light)
    side.value=n
    if(renewed)measure(base,base,rough,bare)
    measure(map,base,rough,all)
    slot.value=all.texture
    renderer.setRenderTarget(back)
  }
  // run 里换成底图自己的小格，和借来的阴影底图配套。
  function bare(run) {
    for(const s of sets.values())s.slot.value=s.bare.texture
    try{run()}finally{for(const s of sets.values())s.slot.value=s.all.texture}
  }
  return {uniforms,update,bare}
}
