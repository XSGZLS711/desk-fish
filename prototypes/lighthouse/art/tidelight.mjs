// 云在有厚度的高空层里，海面以真实位移、近处短波、远处视角积分组成。
// 所有反射与岛岸位置都在世界坐标中计算。后期与室内共用线性光照。
export const tideVertex=`
  uniform float time;
  uniform vec3 weather;
  varying vec3 vPos;
  varying vec2 vUv;
  varying vec2 tilt;
  void swell(inout vec3 p,vec2 x,vec2 dir,float frequency,float phase,float amp){
    float f=frequency*dot(x,dir)-time*sqrt(9.81*frequency)+phase;
    p.y+=amp*sin(f);
    p.xz-=.47*dir*amp*cos(f);
    tilt+=dir*(amp*frequency*cos(f));
  }
  void main(){
    vUv=uv;
    vPos=(modelMatrix*vec4(position,1.)).xyz;
    tilt=vec2(0.);
    #ifdef SEA
      vec2 x=vPos.xz;
      float r=length(x);
      float k=(.87+weather.z*.36)*(1.-smoothstep(19.,47.,r));
      float d=1.-smoothstep(10.,19.,r);
      swell(vPos,x,vec2(.233,.972),1.13,.715,.045*k);
      swell(vPos,x,vec2(-.423,.906),1.94,1.74,.026*k);
      swell(vPos,x,vec2(-.15,.989),3.74,3.29,.018*k*d);
      swell(vPos,x,vec2(.63,.777),5.17,4.17,.009*k*d);
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
  }`
export const tideLight=`
  uniform sampler2D atlas,cloudField;
  uniform vec3 weather;
  uniform float time,waterY;
  varying vec3 vPos;
  varying vec2 vUv,tilt;
  const vec3 sun=vec3(.170961,.048,-.9841);
  const vec3 moon=vec3(.170577,.086,-.981606);
  float sat(float x){return clamp(x,0.,1.);}
  float square(float x){return x*x;}
  float field(vec2 st){return texture2D(atlas,(st+.5)/256.).r;}
  float density(vec3 p){
    vec3 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    vec2 q=i.xy+vec2(37.,17.)*i.z+f.xy;
    vec2 rg=texture2D(cloudField,(q+.5)/256.).rg;
    return mix(rg.r,rg.g,f.z);
  }
  float bank(vec3 p){
    return .516*density(p)+.27*density(p*2.31+32.15)+.147*density(p*5.57)+.067*density(p*13.9);
  }
  vec3 horizon(vec3 ray){
    float cosine=max(0.,dot(ray.xz,sun.xz));
    float gold=cosine*cosine;
    return weather.x*mix(vec3(.392,.206,.297),vec3(1.493,.522,.188),gold*gold)
      +weather.z*vec3(.368,.482,.623)+weather.y*vec3(.048,.077,.181);
  }
  vec3 scatter(vec3 ray){
    // 低空的薄雾比天顶更暖，顺光增加窄角度前向散射。
    float zenith=max(.0,ray.y);
    float near=length(ray-sun);
    vec3 pale=horizon(ray);
    vec3 high=vec3(.111,.092,.327)*weather.x+vec3(.007,.012,.057)*weather.y+vec3(.043,.102,.187)*weather.z;
    vec3 day=mix(pale,high,1.-exp(-zenith*11.87));
    day+=vec3(.193,.014,.041)*weather.x*exp(-square((zenith-.094)*15.7));
    day+=vec3(.76,.403,.091)*weather.x*exp(-near*10.56)+vec3(.094,.112,.147)*weather.y*exp(-length(ray-moon)*10.7);
    return day;
  }
  #ifndef SEA
  vec3 air(vec3 ray){
    float near=length(ray-sun),lunar=length(ray-moon);
    float altitude=max(ray.y,0.);
    if(ray.y<.0005)return horizon(ray);
    vec3 clear=scatter(ray);
    vec3 sky=clear;
    float rain=weather.z;
    // 低空云系有厚度，视线与上下两层曲面的交点决定采样区间。
    // 球壳在此尺度上用抛物线近似。近水平视线也贯穿云团侧面，避免投影成等距横条。
    const float k=.084;
    float slope=altitude*1.37;
    float nearD=1.82/(slope+sqrt(slope*slope+1.82*k));
    float farD=4.93/(slope+sqrt(slope*slope+4.93*k));
    vec3 start=vec3(.023*cameraPosition.x,0.,.023*cameraPosition.z)+vec3(19.6,.176,17.84);
    vec3 wind=vec3(.0187,.0021,-.0083)*time*(1.+rain*.75);
    float front=1.,light=0.,body=0.,volume=0.;
    vec3 drift=start-wind;
    vec3 sunward=normalize(sun+vec3(0.,.264,0.));
    float highVeil=bank(drift*.328+ray*vec3(7.32,12.15,7.32));
    float weatherGate=.051*(highVeil-.5);
    for(int i=0;i<11;i++){
      float r=(float(i)+.5)/11.;
      float d=mix(nearD,farD,r);
      float h=slope*d+.5*k*d*d;
      vec3 p=drift+vec3(ray.x*d*1.235,h*1.06,ray.z*d*1.235);
      float envelope=smoothstep(.91,1.318,h)*(1.-smoothstep(1.81,2.472,h));
      vec3 focus=p*vec3(1.096,1.34,1.089);
      focus+=.286*vec3(density(p*.81),density(p*.91+3.),density(p*1.26));
      float f=bank(focus)+.23*(density(p*.69)-.5)+weatherGate;
      float cutoff=.531-.143*rain+.147*(1.-envelope);
      float cover=smoothstep(cutoff-.063,cutoff+.111,f);
      float alpha=cover*envelope*(.619+.266*rain);
      float side=.723*density(focus+sunward*.48)+.277*density(focus+sunward*1.35);
      float edge=sat(.51+2.387*(f-side)+.63*(r-.54)-.31*cover);
      float incident=mix(edge,.47+.39*edge,rain*.27);
      light+=front*alpha*incident;
      volume+=front*alpha*r;
      body+=front*alpha;
      front*=1.-alpha;
    }
    sky=mix(sky,sky*vec3(1.029,.927,1.137),smoothstep(.419,.723,highVeil));
    vec3 shadow=weather.x*vec3(.161,.069,.168)+weather.y*vec3(.008,.009,.035)+rain*vec3(.081,.121,.194);
    vec3 lit=weather.x*vec3(1.79,.673,.392)+weather.y*vec3(.071,.105,.227)+rain*vec3(.389,.467,.531);
    float sparkle=exp(-near*5.4);
    lit*=.539+.94*sparkle+.316*rain+.67*weather.y;
    vec3 cloud=shadow*body+(lit-shadow)*light+volume*.177*lit;
    cloud+=lit*(body*front*.69*sparkle);
    float mist=smoothstep(.001,.086,altitude)*(.923+.071*rain);
    mist*=1.-.746*weather.x*exp(-near*near*555.)-.81*weather.y*exp(-lunar*lunar*643.);
    sky=mix(sky,front*sky+cloud,mist);
    sky+=weather.x*vec3(3.74,2.89,1.34)*(1.-smoothstep(.0138,.0151,near));
    sky+=weather.x*vec3(.241,.18,.061)*exp(-near*31.);
    float crescent=smoothstep(.015,.016,length(ray-moon+vec3(.005,-.005,0.)))*(1.-smoothstep(.017,.0182,lunar));
    vec2 cell=vec2(atan(ray.x,-ray.z),altitude)*105.93;
    float hash=field(floor(cell));
    float star=(1.-smoothstep(.02,.146,length(fract(cell)-.5)))*step(.949,hash);
    sky+=weather.y*(vec3(2.62,2.39,1.78)*crescent+vec3(.295,.312,.337)*exp(-lunar*37.)+star*front*smoothstep(.011,.087,altitude)*(.83+.31*cos(hash*381.+time)));
    return mix(horizon(ray),sky,smoothstep(.0005,.017,altitude));
  }
  #endif
    float radius(float a){
    return 5.44+.57*sin(3.*a+.69)+.49*cos(4.*a-.53)+.246*sin(7.*a-1.23)+.192*cos(11.*a-.19)+.055*sin(26.*a);
  }
  float reflectedLamp(vec2 point,vec2 lamp,vec2 view,float width,float ripple){
    vec2 r=point-lamp;
    float ahead=-dot(view,r),across=dot(vec2(-view.y,view.x),r);
    return exp(-square((across+ripple*.65)/(width+max(0.,ahead)*.042)))*smoothstep(-.14,.214,ahead)*exp(-.245*max(0.,ahead));
  }
  vec3 sea(vec3 ray,vec2 p){
    float dist=length(p-cameraPosition.xz);
    float open=length(p);
    float t=time;
    float rain=weather.z;
    // 不同方向的自由短波，随视距过滤，避免透视压缩后闪烁。
    mat2 spin=mat2(.87,.493,-.493,.87);
    vec2 slope=texture2D(atlas,p*.117+vec2(.005,-.019)*t).ba-.5;
    vec2 small=texture2D(atlas,spin*p*.283+vec2(-.012,-.045)*t).ba-.5;
    vec2 fleck=texture2D(atlas,p*.719+vec2(.024,.051)*t).ba-.5;
    float falloff=1.-smoothstep(11.,47.,dist);
    float farSea=smoothstep(18.,54.,dist);
    // 远浪仍在米制平面上采样。沿视线收窄，按像素覆盖的海面实际面积做低通。
    vec2 farSlope=texture2D(atlas,p*.037+vec2(.006,-.022)*t).ba-.5;
    vec2 farChop=texture2D(atlas,spin*p*.063+vec2(-.007,.016)*t).ba-.5;
    float longRipple=farSlope.y*1.14+.626*farChop.y;
    float longChop=farChop.x+farSlope.x*.7;
    float raw=.52*field(p*.91+vec2(.09,-.35)*t)+.48*field(p*1.73+vec2(.12,.441)*t);
    vec2 rough=(.484+.173*rain)*slope+(.292+.147*rain)*small+.241*fleck*(.67+rain);
    float coast=open-radius(atan(p.x,p.y));
    float swell=sin(coast*6.35+t*2.76+.85*sin(p.x*4.5)+.49*sin(p.y*5.1));
    vec2 wet=normalize(p+vec2(.0001))*.047*swell*(1.-smoothstep(.1,.951,coast));
    vec2 grad=rough*(.614+.386*falloff)+tilt*.79+wet+vec2(longChop*.273,longRipple*.324)*farSea;
    vec3 normal=normalize(vec3(-grad.x,1.,-grad.y));
    vec3 refl=reflect(ray,normal);
    float look=sat(-ray.y);
    float grazing=1.-sat(dot(-ray,normal));
    float schlick=.047+.953*pow(grazing,4.);
    vec3 skyRay=vec3(refl.x,abs(refl.y)+.008,refl.z);
    vec3 reflected=scatter(skyRay);
    reflected*=.49+.26*raw+.16*fleck.x;
    vec3 deep=weather.x*vec3(.031,.095,.206)+weather.y*vec3(.007,.024,.061)+rain*vec3(.034,.091,.167);
    vec3 shallow=weather.x*vec3(.065,.31,.32)+weather.y*vec3(.016,.066,.104)+rain*vec3(.104,.268,.316);
    float shoal=1.-smoothstep(-.02,2.31,coast+.24*raw);
    float pebbles=field(p*2.692+grad*.471)*field(p*1.377+grad*.613);
    vec3 body=mix(deep,shallow,shoal);
    body=mix(body,shallow*vec3(.351,.52,.67),smoothstep(.204,.36,pebbles)*shoal*.79);
    body*=.71+.44*raw+.18*slope.y+.11*small.y;
    vec3 water=mix(body,reflected,.157+.57*schlick);
    vec3 distant=weather.x*vec3(.123,.161,.351)+weather.y*vec3(.008,.026,.059)+rain*vec3(.049,.124,.211);
    water=mix(water,distant*max(.41,1.+longRipple*.86+longChop*.54),farSea*.898);
    // 日、月在同一方位，以视线与局部入射光的半角计反光。
    vec3 source=normalize(mix(sun,moon,weather.y));
    vec3 halfDir=normalize(source-ray);
    float alignment=dot(normal,halfDir);
    float bright=pow(max(0.,alignment),314.);
    float shimmer=pow(max(0.,alignment),42.);
    vec3 beam=weather.x*vec3(1.39,.69,.269)+weather.y*vec3(.437,.606,.88)+rain*vec3(.086,.113,.148);
    float gloss=exp(-square(length(ray.xz-source.xz)*5.6));
    float sparkle=smoothstep(-.07,.29,longRipple+.47*longChop);
    water+=beam*(bright*2.03+shimmer*.26+gloss*.073)*(1.-farSea*.692);
    water+=beam*farSea*gloss*gloss*(.037+.524*sparkle)*(.31+max(0.,1.-11.4*length(ray.xz-source.xz)));
    // 港湾的暗影和灯线固定在灯的世界坐标，船影随涌浪破碎。
    vec2 v=ray.xz/max(.001,length(ray.xz));
    vec2 xy=(p-vec2(.25,-10.25))/4.18;
    float strand=small.x*2.+slope.y+fleck.y;
    float lamps=reflectedLamp(xy,vec2(.62,-9.6),v,.113,strand*.29);
    lamps+=.52*reflectedLamp(xy,vec2(1.233,-7.41),v,.079,strand*.21);
    lamps+=.47*reflectedLamp(xy,vec2(3.17,-8.15),v,.072,strand*.21);
    lamps+=.49*reflectedLamp(xy,vec2(4.55,-9.1),v,.076,strand*.19);
    lamps+=.38*reflectedLamp(xy,vec2(-.476,-7.9),v,.38,strand*.56);
    float pier=length((xy-vec2(-.71,-9.61))*vec2(.32,1.07));
    float boat=length((xy-vec2(1.233,-7.41))*vec2(1.86,4.6));
    float shade=1.-smoothstep(.37,.91,min(boat,pier)+strand*.176);
    water*=1.-.52*shade;
    water+=vec3(1.,.431,.107)*lamps*(.038+smoothstep(-.1,.48,strand)*1.31)*(.451+.54*weather.y);
    // 同一条岬角轮廓上的碎浪、溯流和泡沫孔。既有较长的回流带，也有离散小白沫。
    float a=field(p*6.82+vec2(.18,.71)*t);
    float b=field(p*21.16+vec2(.48,-1.29)*t);
    float cells=.56*a+.44*b;
    float edge=coast+.19*swell+.55*(raw-.5)+.213*(cells-.5);
    float runup=1.-smoothstep(.034,.481,abs(edge-.104)+.262*(cells-.4));
    float spill=1.-smoothstep(.0,.19,abs(edge-.556-.137*sin(t*1.62+raw*4.35)));
    float foam=(runup+.47*spill+.192*exp(-max(0.,edge)*1.41))*smoothstep(.268,.744,cells+.146*swell+.21*longRipple);
    vec3 bubbles=weather.x*vec3(.765,.711,.64)+weather.y*vec3(.108,.169,.245)+rain*vec3(.523,.62,.695);
    water=mix(water,bubbles,sat(foam*.866));
    water+=bubbles*(.046+.096*rain)*smoothstep(.231,.473,slope.y+small.x);
    vec3 haze=horizon(ray);
    water=mix(water,haze,.167*smoothstep(24.,129.,dist));
    return mix(water,haze,.593*(1.-smoothstep(.0,.026,look)));
  }
  void main(){
    vec3 ray=normalize(vPos-cameraPosition);
    vec3 c;
    #ifdef PORTHOLE
      float h=(vUv.y-.427)/1.75;
      float a=(vUv.x-.5)/.565;
      ray=normalize(vec3(sin(a),h,-cos(a)));
      if(h>.0)c=air(ray);
      else c=sea(ray,cameraPosition.xz+ray.xz*((waterY-cameraPosition.y)/min(-.011,h)));
    #elif defined(SEA)
      c=sea(ray,vPos.xz);
    #else
      if(ray.y>=0.)c=air(ray);
      else c=sea(ray,cameraPosition.xz+ray.xz*((waterY-cameraPosition.y)/min(-.003,ray.y)));
    #endif
    gl_FragColor=vec4(max(c,vec3(.0)),1.);
    #include <colorspace_fragment>
  }`
// 暖侧光、远处薄雾与迎风面颜色共同决定海港的空气透视。和室内材质独立，避免重复计算墙角阴影。
export function coastMist(items,weather){
  for(const material of items){
    material.envMapIntensity=.16
    material.defines={...(material.defines||{}),...(material.userData.vegetation?{ESTUARY_LEAF:1}:{})}
    material.onBeforeCompile=shader=>{
      shader.uniforms.coastWeather=weather
      shader.vertexShader='varying vec3 estuaryPoint;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`
        #include <worldpos_vertex>
        estuaryPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      `)
      shader.fragmentShader='varying vec3 estuaryPoint;uniform vec3 coastWeather;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 p=estuaryPoint;
        vec3 direction=inverseTransformDirection(normal,viewMatrix);
        float dawn=coastWeather.x,night=coastWeather.y,rainfall=coastWeather.z;
        float fog=.128+.247*smoothstep(26.75,61.1,-p.z)+.177*rainfall;
        vec3 air=dawn*vec3(.41,.229,.237)+night*vec3(.031,.04,.135)+rainfall*vec3(.225,.305,.39);
        float reflected=.37+.63*max(0.,dot(direction,vec3(.47,.57,-.57)));
        vec3 painted=outgoingLight*(.75*dawn+.46*night+.71*rainfall);
        painted+=vec3(.092,.049,.047)*reflected*dawn;
        #ifdef ESTUARY_LEAF
          painted*=vec3(.79,1.12,.80);
          painted+=vec3(.014,.019,.013)*dawn;
        #endif
        painted=mix(painted,air,fog);
        painted*=.71+.29*smoothstep(-3.276,-2.819,p.y);
        outgoingLight=painted;
        #include <opaque_fragment>
      `)
    }
  }
}
