// 小尺寸书页和远处窗棂需要不同的半影。先测遮挡体到接收面的距离，
// 再用太阳的视张角计算软化半径。只替换这个独立页面三维引擎的平行光 PCF 路径。
import * as T from 'three'
const disc=`
  // 挨得再近，影子的边也化开这么多格，一格三毫米。她脸上要软得多，见 motion/finish.mjs。
  #ifndef SOFTEST
  #define SOFTEST 1.18
  #endif
  vec2 scale=1./shadowMapSize;
  float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 rotation=vec2(cos(angle),sin(angle));
  const mat2 spiral=mat2(-.73737,.67549,-.67549,-.73737);
  if(shadowMapSize.x<800.){
    float hit=0.;
    for(int i=0;i<12;i++){
      vec2 q=shadowCoord.xy+rotation*scale*shadowRadius*sqrt((.5+float(i))/12.);
      hit+=texture2DCompare(shadowMap,q,shadowCoord.z);
      rotation=spiral*rotation;
    }
    return hit/12.;
  }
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
  vec2 width=scale*clamp(vec2(SOFTEST)+shadowRadius*separation*vec2(1.,1.28),vec2(1.),vec2(12.,15.));
  float power=0.;
  for(int i=0;i<18;i++){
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
