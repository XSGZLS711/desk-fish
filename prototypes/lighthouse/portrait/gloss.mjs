// 头发上的反光。屋里每盏灯照过来都算一遍，远近、开关、天气、有没有被挡住，用的都是引擎算好的那份光，所以灯一开、她一转头，亮的地方就跟着换。
// 做法照 Scheuermann《Practical Real-Time Hair Rendering and Shading》（ATI，2004）：头发的反光横在发丝上。表面一层窄而亮，透进去的一层宽、带着发色，两层错开一点。
// https://web.engr.oregonstate.edu/~mjb/cs557/Projects/Papers/HairRendering.pdf

// 发旋在头骨里的位置。头发从这里往四面铺，不管怎么摆、怎么躺，顺着一根发丝走都是离它越来越远。
export const WHORL=[0,2.14,-.735]

const lamps=/* glsl */`
  #include <lights_physical_pars_fragment>
  uniform vec3 whorl;
  // 表面的一层、透进去的一层、逆光时从边上透出来的。
  vec3 glossOver=vec3(0.),glossUnder=vec3(0.),glossEdge=vec3(0.);
  // 反光照哪个朝向算，两层各顺着哪个方向。
  vec3 sleek,overWay,underWay;
  // 这一根发丝：两层各再错开多少，它那一绺、它自己有多深浅。
  vec4 strand;

  float strandHash(float n){return fract(sin(n*127.1)*43758.5453);}
  float strandNoise(float x){float i=floor(x),k=fract(x);return mix(strandHash(i),strandHash(i+1.),k*k*(3.-2.*k))-.5;}
  // 绕着发旋数过去是第几根。远了数不清，就淡掉，不然会闪。
  vec4 strandAt(vec3 at){
    float turn=1.15*atan(at.x,at.z+.18),wide=max(1e-5,fwidth(turn));
    // 脑后正中从头数起，那一条线上量不出宽窄。
    if(wide>1.)wide=.01;
    vec3 k=vec3(strandNoise(9.*turn),strandNoise(31.*turn+7.),strandNoise(97.*turn+3.));
    k.yz*=1.-smoothstep(.25,.8,wide*vec2(31.,97.));
    return vec4(dot(k,vec3(.10,.16,.24)),dot(k,vec3(.13,.08,0.)),k.x,k.y+.7*k.z);
  }
  float strandShine(vec3 way,vec3 middle,float power){
    float along=dot(way,middle);
    return smoothstep(-1.,0.,along)*pow(max(0.,1.-along*along),.5*power);
  }
  void strandLight(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){
    vec3 from=directLight.direction,color=directLight.color,middle=normalize(from+geometryViewDir);
    reflectedLight.directDiffuse+=saturate(dot(geometryNormal,from))*color*BRDF_Lambert(material.diffuseColor);
    // 背着灯的一面没有反光。引擎走到那里就不算这盏灯了，所以要在那以前淡完，而且要从正对着灯就开始淡：
    // 淡得急了，头发往里卷的地方会断成一道带棱角的硬边。
    float lit=1.35*smoothstep(0.,.90,dot(geometryNormal,from));
    // 地板返上来的光是散的，也不算。夕阳直照太亮，压一压，不然像铁皮。
    float faces=lit*smoothstep(.10,.90,dot(sleek,from))*smoothstep(-.80,-.45,dot(from,viewMatrix[1].xyz));
    vec3 beam=color*faces/(1.+1.3*max(color.r,max(color.g,color.b)));
    // 从弱到强要慢慢来。窄了、边一硬，看着就是塑料。
    glossOver+=beam*smoothstep(.08,1.,strandShine(overWay,middle,85.));
    glossUnder+=beam*strandShine(underWay,middle,20.);
    glossEdge+=color*lit*pow(saturate(dot(-from,geometryViewDir)),6.);
  }
  #undef RE_Direct
  #define RE_Direct strandLight
`
const lay=/* glsl */`
  {
    // 头顶和刘海往一颗圆球上靠，亮的地方连得成片。垂下来的长发照每一绺自己的弧。
    float top=smoothstep(.9,1.7,seamLocal.y);
    vec3 ball=(viewMatrix*vec4(roomPoint-mix(nape,headCenter,smoothstep(.30,1.24,seamLocal.y)),0.)).xyz;
    sleek=normalize(mix(normal,ball*inversesqrt(.003+dot(ball,ball)),mix(.2,.8,top)));
    vec3 way=(viewMatrix*vec4(whorl-roomPoint,0.)).xyz;
    way-=sleek*dot(sleek,way);
    way*=inversesqrt(max(1e-20,dot(way,way)));
    strand=strandAt(seamLocal);
    // 垂下来的卷发是弯的，这些竖着的细丝会横穿过去，看着像一道道箍，淡掉一半。
    strand.zw*=mix(.5,1.,top);
    overWay=normalize(way+sleek*(mix(-.06,.16,top)+strand.x));
    underWay=normalize(way+sleek*(mix(.05,0.,top)+strand.y));
  }
  #include <lights_fragment_begin>
`
// 换掉引擎自己给每盏灯算反光的那一步。要用的 roomPoint、seamLocal、headCenter、nape 由 motion/finish.mjs 备好。
export const comb=fragment=>fragment
  .replace('#include <lights_physical_pars_fragment>',lamps)
  .replace('#include <lights_fragment_begin>',lay)
