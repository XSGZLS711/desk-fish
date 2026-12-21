// 实时海天与玻璃雨痕。全部承载面来自 Blender，贴图随本地时钟、天气和相机变化。
import * as T from 'three'
import {TAU,draw,pass,random} from './kit.mjs'
import {ocean} from './ocean.mjs'
import {fromBlender} from './studio/coast.mjs'
import {part} from './studio/index.mjs'
const vert=`
  varying vec3 vPos;
  varying vec2 vUv;
  void main(){
    vPos=(modelMatrix*vec4(position,1.)).xyz;
    vUv=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
  }`
const rainFrag=`
  uniform vec3 weather;
  uniform float time;
  varying vec2 vUv;
  uniform sampler2D drops;
  uniform float meeting;
  // 相邻两颗水珠从不同高度出发，晃动的痕迹由同一条曲线还原。
  float runner(vec2 uv,float x,float phase,float pace,float r,out float highlight) {
    float q=fract(phase+time*pace);
    float y=1.13-q*1.37+.013*sin(q*34.);
    float side=x+.004*sin(uv.y*8.+phase*35.)+.0018*sin(uv.y*23.-phase);
    vec2 p=vec2((uv.x-side)*1.89,uv.y-y)/r;
    float body=1.-smoothstep(.84,1.,length(p*vec2(1.,.81)));
    float tail=(1.-smoothstep(.06,.31,abs(p.x)))*smoothstep(.1,1.,p.y)*(1.-smoothstep(.037,.205,uv.y-y));
    float sheen=1.-smoothstep(.12,.43,length(p-vec2(.16,-.69)));
    float rim=1.-smoothstep(.06,.21,abs(length(p*vec2(1.,.82))-.9));
    highlight=max(max(sheen,rim*.82),tail*.81);
    return max(body*.96,tail*.58);
  }
  void main(){
    vec2 uv=vUv*vec2(2.45,1.);
    vec4 a=texture2D(drops,uv);
    vec4 b=texture2D(drops,uv*vec2(.76,.36)+vec2(.27,time*.057));
    float k=max(a.a,b.a*.36);
    vec3 c=mix(vec3(.07,.15,.28),vec3(.88,.95,1.),max(a.b,b.b));
    float f=0.,g=0.;
    float p=runner(vUv,.602,.23,.085,.0082,f);
    float q=runner(vUv,.651,.43,.126,.0063,g);
    float pearl=max(p,q);
    c=mix(c,mix(vec3(.037,.106,.237),vec3(.94,.98,1.),max(f,g)),pearl);
    // 两滴水沿各自的弧线加速滑到同一点，之后共享轮廓；前几秒的水痕只在滴后出现。
    if(meeting>=0.&&meeting<4.1){
      float t=meeting;
      float alpha=smoothstep(0.,.34,t)*(1.-smoothstep(3.68,4.1,t));
      float fall=clamp(t/2.05,0.,1.);
      float slide=max(0.,t-2.05)/1.9;
      float after=smoothstep(1.86,2.17,t);
      float bottom=.454-.285*slide*slide;
      float drop=0.,trail=0.,high=0.;
      for(int i=0;i<2;++i){
        float side=i==0?-1.:1.;
        float y0=i==0?.59:.671;
        float yy=bottom+(y0-.454)*(1.-(i==0?pow(fall,1.56):pow(fall,2.23)));
        float path=clamp((vUv.y-.454)/(y0-.454),0.,1.);
        float xx=.53125+side*(.027*path+.002*sin(path*4.6))+.002*sin(42.*(vUv.y-.454))+.027*path;
        float r=mix(i==0?.0071:.0084,.0107,after);
        vec2 st=(vUv-vec2(xx,yy))*vec2(1.89,1.)/r;
        float taper=1.+.43*max(0.,st.y)-.13*min(0.,st.y);
        float len=length(st*vec2(taper,.789));
        float skin=1.-smoothstep(.84,1.05,len);
        trail=max(trail,(1.-smoothstep(.012,.185,abs(st.x)))*smoothstep(.28,1.1,st.y)*(1.-smoothstep(y0-.018,y0,vUv.y)));
        float edge=(1.-smoothstep(.053,.241,abs(len-.913)))*(.47+.53*smoothstep(.0,.69,abs(st.y)));
        float caustic=1.-smoothstep(.11,.47,length(st-vec2(.12,-.58)));
        float spark=1.-smoothstep(.08,.23,length(st-vec2(-.32,.36)));
        high=max(high,max(max(caustic,spark),edge*.79));
        drop=max(drop,skin);
      }
      float visible=max(drop,max(high,trail*.69))*alpha;
      vec3 tint=mix(vec3(.034,.104,.226),vec3(.98,1.,1.),max(high,trail*.83));
      c=mix(c,tint,visible);
      pearl=max(pearl,visible*.961);
    }
    gl_FragColor=vec4(c,min(1.,.032+max(k*.83,pearl))*(weather.z+weather.y*.145));
    #include <colorspace_fragment>
  }`
export function harbor({parts,m,register}){
  const sky=part(parts.coast,'coast_SkyDome')
  const water=part(parts.coast,'coast_WaterSurface')
  const uniforms=ocean(m,sky,water)
  const update=fromBlender(parts.coast,m,register,uniforms)
  const pane=pass(part(parts.bay,'bay_RainPane'))
  const uv=pane.geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setY(i,1-uv.getY(i))
  uv.needsUpdate=true
  const rain=rainfall(pane,register,uniforms)
  return frame=>{rain(frame);update(frame)}
}
export function rainfall(rain,register,uniforms){
  const drops=draw(1024,1024,(c,w,h)=>{
    for(let i=0;i<4450;i++){
      const x=random()*w,y=random()*h,r=.51+random()**5*2.42
      c.save();c.translate(x,y);c.scale(r,r*(1.18+random()*.61))
      const gradient=c.createLinearGradient(0,-1,0,1)
      gradient.addColorStop(0,'#243651ab');gradient.addColorStop(.6,'#80a4db24');gradient.addColorStop(.88,'#eefaffb9')
      c.fillStyle=gradient;c.beginPath();c.arc(0,0,1,0,TAU);c.fill()
      c.fillStyle='white';c.beginPath();c.arc(.31,-.44,.24,0,TAU);c.fill()
      if(i%29===0){c.lineWidth=.34;c.strokeStyle='#f8ffff61';c.beginPath();c.moveTo(0,-.32);c.quadraticCurveTo(-.74,-3,2,-22);c.stroke()}
      c.restore()
    }
  })
  drops.wrapS=drops.wrapT=T.RepeatWrapping
  const meeting={value:-1}
  const glassMat=new T.ShaderMaterial({uniforms:{...uniforms,drops:{value:drops},meeting},vertexShader:vert,fragmentShader:rainFrag,transparent:true,depthWrite:false,side:T.DoubleSide})
  rain.material=glassMat
  register(rain,'window')
  let rainStart=null
  return ({weather:w,time:t,windowRain=false})=>{
    if(windowRain)rainStart??=t
    else rainStart=null
    meeting.value=rainStart===null?-1:t-rainStart
    uniforms.weather.value.set(w.sunset,w.night,w.rain)
    uniforms.time.value=t
    rain.visible=w.sunset<.999
  }
}
