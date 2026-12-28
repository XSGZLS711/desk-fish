// 头发上的反光。屋里每盏灯照过来都算一遍，远近、开关、天气、有没有被挡住，用的都是引擎算好的那份光，所以灯一开、她一转头，亮的地方就跟着换。
// 发丝往哪边走、反光怎么横在上面，和桌面挂件是同一份，见 desktop3d/strands.mjs，要先用它的 thread 接好。
const lamps=/* glsl */`
  #include <lights_physical_pars_fragment>
  // 表面的一层、透进去的一层、逆光时从边上透出来的。
  vec3 glossOver=vec3(0.),glossUnder=vec3(0.),glossEdge=vec3(0.);
  // 这一处的发丝有多深。反光照哪个朝向算，两层各顺着哪个方向。
  vec3 hair,sleek,overWay,underWay;
  // 从头的正中看过来的方向，是不是贴着头的那一层。
  vec3 arc;
  float dome;

  void strandLight(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){
    vec3 from=directLight.direction,color=directLight.color,middle=normalize(from+geometryViewDir);
    reflectedLight.directDiffuse+=saturate(dot(geometryNormal,from))*color*BRDF_Lambert(material.diffuseColor);
    // 背着灯的一面没有反光。引擎走到那里就不算这盏灯了，所以要在那以前淡完，而且要从正对着灯就开始淡：
    // 淡得急了，头发往里卷的地方会断成一道带棱角的硬边。
    float lit=1.35*smoothstep(0.,.90,dot(geometryNormal,from));
    // 地板返上来的光是散的，也不算。夕阳直照太亮，压一压，不然像铁皮。
    float faces=lit*smoothstep(.10,.90,dot(sleek,from))*smoothstep(-.80,-.45,dot(from,viewMatrix[1].xyz));
    // 头顶只亮在正对着灯的那一片，两头淡掉，不然像箍了一条带子。
    faces*=mix(1.,smoothstep(.60,.97,dot(arc,middle)),dome);
    vec3 beam=color*faces/(1.+1.3*max(color.r,max(color.g,color.b)));
    glossOver+=1.2*beam*strandGleam(overWay,middle);
    glossUnder+=beam*strandShine(underWay,middle,10.);
    glossEdge+=color*lit*pow(saturate(dot(-from,geometryViewDir)),6.);
  }
  #undef RE_Direct
  #define RE_Direct strandLight
`
const lay=/* glsl */`
  {
    hair=combedHere();
    // 头顶和刘海往一颗圆球上靠，亮的地方连得成片。垂下来的长发照每一绺自己的弧。
    float top=smoothstep(.9,1.7,seamLocal.y),tilt=strandTilt(hair);
    arc=(viewMatrix*vec4(roomPoint-mix(nape,headCenter,smoothstep(.30,1.24,seamLocal.y)),0.)).xyz;
    arc*=inversesqrt(.0001+dot(arc,arc));
    vec3 way=normalize(strandWay.xyz);
    dome=top*strandClose(seamLocal,dot(way,arc));
    sleek=normalize(mix(normal,arc,mix(.2,.8,top)));
    way=normalize(way-dome*dot(way,arc)*arc);
    vec3 facing=normalize(mix(normal,arc,dome));
    overWay=normalize(way+(.17*tilt-.02)*facing);
    underWay=normalize(way+.05*tilt*facing);
    // 灯照上来，一半看整个头怎么鼓。每一绺都亮暗分明，就像一根根塑料管。
    normal=normalize(mix(normal,arc,.55*smoothstep(-1.2,.8,seamLocal.y)));
  }
  #include <lights_fragment_begin>
`
// 换掉引擎自己给每盏灯算反光的那一步。要用的 roomPoint、seamLocal、headCenter、nape 由 motion/finish.mjs 备好。
export const gloss=fragment=>fragment
  .replace('#include <lights_physical_pars_fragment>',lamps)
  .replace('#include <lights_fragment_begin>',lay)
