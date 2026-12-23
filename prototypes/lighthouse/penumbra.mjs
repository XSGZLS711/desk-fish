// 小尺寸书页和远处窗棂需要不同的半影。先测遮挡体到接收面的距离，
// 再用太阳的视张角计算软化半径。只替换这个独立页面三维引擎的平行光 PCF 路径。
import * as T from 'three'
const disc=`
  bool dark=false;
  #ifdef SHADOW_TILES
  // 先看小格里附近最近和最远的遮挡。差一点点的不省，照常取，免得两边算出来的小数不一样。
  vec4 reach=shadowMapSize.x<800.?texture2D(lampTiles,shadowCoord.xy):texture2D(sunTiles,shadowCoord.xy);
  if(shadowCoord.z<reach.x-.000002)return 1.;
  vec2 gaps=(shadowCoord.z-reach.xy)*10.8;
  // 遮挡离得近，软边也窄，一格就罩得住。
  dark=shadowCoord.z>(1.18+shadowRadius*gaps.x*1.28<7.?reach.y:reach.z)+.0001;
  #endif
  vec2 scale=1./shadowMapSize;
  float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 rotation=vec2(cos(angle),sin(angle));
  const mat2 spiral=mat2(-.73737,.67549,-.67549,-.73737);
  if(shadowMapSize.x<800.){
    if(dark)return 0.;
    float hit=0.;
    for(int i=0;i<12;i++){
      vec2 q=shadowCoord.xy+rotation*scale*shadowRadius*sqrt((.5+float(i))/12.);
      hit+=texture2DCompare(shadowMap,q,shadowCoord.z);
      rotation=spiral*rotation;
    }
    return hit/12.;
  }
  #ifdef SHADOW_TILES
  // 全暗的地方只差遮挡有多远：离得近是零，离得远透一点光。远近都定了，连找遮挡的七次也不用取。
  if(dark&&gaps.x<.3199)return 0.;
  if(dark&&gaps.y>1.7201)return .125;
  #endif
  float total=0.,blockers=0.;
  for(int i=0;i<7;i++){
    vec2 offset=rotation*float(i)*.97*scale;
    float other=unpackRGBAToDepth(texture2D(shadowMap,shadowCoord.xy+offset));
    float gap=(shadowCoord.z-other)*10.8;
    float occupied=smoothstep(.001,.023,gap);
    total+=max(gap,.0)*occupied;
    blockers+=occupied;
    rotation=spiral*rotation;
  }
  float separation=total/max(.7,blockers);
  vec2 width=scale*clamp(vec2(1.18)+shadowRadius*separation*vec2(1.,1.28),vec2(1.),vec2(12.,15.));
  float power=0.;
  if(!dark)for(int i=0;i<18;i++){
    float r=sqrt((float(i)+.5)/18.);
    vec2 offset=rotation*r*width;
    power+=texture2DCompare(shadowMap,shadowCoord.xy+offset,shadowCoord.z-.00009*r);
    rotation=spiral*rotation;
  }
  shadow=mix(power/18.,1.,.125*smoothstep(.32,1.72,separation));
`
export function penumbra() {
  const code=T.ShaderChunk.shadowmap_pars_fragment
  const from='#if defined( SHADOWMAP_TYPE_PCF )',to='#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'
  const at=code.indexOf(from,code.indexOf('float getShadow('))
  const end=code.indexOf(to,at)
  if(at>=0 && end>at) T.ShaderChunk.shadowmap_pars_fragment=code.slice(0,at+from.length)+'\n'+disc+'\n'+code.slice(end)
}
