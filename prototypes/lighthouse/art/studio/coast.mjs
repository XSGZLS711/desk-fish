// 上游 GLB 内的塔和岸坡以实际网格接入。运行时仅驱动灯、系艇、光束和海天气象。
import * as T from 'three'
import {staticSet,part} from './index.mjs'
import {coastalLight} from '../coastal-light.mjs'
import {coastMist} from '../tidelight.mjs'
import {sprite} from '../kit.mjs'
const v=(...a)=>new T.Vector3(...a)
function pilot(root,m,register,node,weather){
  const island=node('Island')
  const exterior=node('Exterior')
  for(let i=0;i<9;i++){
    const rail=node('Railing'+i)
    rail.name='外廊护栏'+i
    staticSet(rail,{shade:false})
    register(rail,'wall',{azimuth:-.102+1.615*(i+.5)/9})
  }
  const tender=node('Dinghy')
  staticSet(tender,{shade:false})
  const lines=['MoorA','MoorB'].map((key,j)=>{
    const line=node(key)
    line.userData.keep=true
    const eye=v(-.155,.232,j===0?-.829:.829)
    const rest=eye.clone().add(tender.position),delta=v()
    const buf=line.geometry.attributes.position,start=buf.array.slice()
    const f=new Float32Array(buf.count)
    for(let i=0;i<buf.count;i++)f[i]=T.MathUtils.clamp((buf.getX(i)+line.position.x-.558)/.503,0,1)**2
    return ()=>{
      delta.copy(eye).applyQuaternion(tender.quaternion).add(tender.position).sub(rest)
      for(let i=0;i<buf.count;i++)buf.setXYZ(i,start[3*i]+f[i]*delta.x,start[3*i+1]+f[i]*delta.y,start[3*i+2]+f[i]*delta.z)
      buf.needsUpdate=true
    }
  })
  const rotor=node('Rotor')
  rotor.userData.keep=true
  const shafts=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,uniforms:{level:{value:0}},
    vertexShader:`varying float beam;varying vec3 normalV,viewV;
      void main(){beam=uv.x;normalV=normalMatrix*normal;
        vec4 view=modelViewMatrix*vec4(position,1.);viewV=-view.xyz;gl_Position=projectionMatrix*view;}`,
    fragmentShader:`varying float beam;varying vec3 normalV,viewV;uniform float level;
      void main(){
        float path=abs(dot(normalize(normalV),normalize(viewV)));
        float fall=smoothstep(.04,.94,path);
        float axial=(1.-beam)*(1.-beam);
        float lengthFade=smoothstep(.06,.53,length(viewV));
        gl_FragColor=vec4(1.,.719,.369,level*axial*fall*lengthFade*.087);
      }`
  })
  rotor.traverse(o=>{if(o.isMesh)o.material=shafts})
  const glow=sprite(exterior,m.glow,0,3.841,0,3.85,3.83,0xffc455,.51)
  for(const k of ['PorchA','PorchB'])sprite(node(k),m.glow,0,-.074,.294,.57,.62,0xffb342,.61)
  const bulbs=new Map()
  for(const g of [island,exterior]){
    g.traverse(o=>{
      const name=o.material?.name
      if(!['coast_Cabin','coast_Beacon','coast_Warm'].includes(name))return
      if(!bulbs.has(name))bulbs.set(name,new T.MeshBasicMaterial({color:0xffffff,name}))
      o.material=bulbs.get(name)
    })
    staticSet(g,{glass:true,shade:false})
    coastalLight(g,weather)
  }
  register(exterior,'exterior')
  exterior.visible=false
  return (w,t)=>{
    tender.rotation.z=.054*Math.sin(1.69*t)
    tender.rotation.x=.013*Math.sin(2.8*t-.26)
    tender.position.y=-3.197+.018*Math.sin(t*1.736)
    for(const step of lines)step()
    if(exterior.visible)rotor.rotation.y=t*.481
    const f=.106+.89*w.night+.39*w.rain
    shafts.uniforms.level.value=f
    glow.material.opacity=.237+.41*f
    bulbs.get('coast_Beacon').color.setRGB(2.741+f*1.6,1.685+f,.631+.37*f)
    bulbs.get('coast_Cabin').color.setRGB(.742+f,.327+.4*f,.112+.067*f)
    bulbs.get('coast_Warm').color.setRGB(1.053+f,.546+.43*f,.152+.093*f)
  }
}
export function fromBlender(root,m,register,uniforms){
  const node=k=>part(root,'coast_'+k)
  const updateIsland=pilot(root,m,register,node,uniforms.weather)
  const far=node('Harbor')
  const ridge=[0,1].map(i=>{
    const o=node('Ridge'+i)
    o.material=new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide})
    return o.material
  })
  const portLight=new T.MeshBasicMaterial({color:0xffcf86})
  const palettes=new Map()
  const lights=[]
  far.traverse(o=>{
    if(!o.isMesh||!o.material.isMeshStandardMaterial)return
    const name=o.material.name
    if(name==='coast_PortLight'){
      o.material=portLight
      if(o.name.startsWith('coast_Shutter')&&lights.length<11&&o.position.x>0){
        lights.push(sprite(o.parent,m.glow,o.position.x,o.position.y,o.position.z+.019,.344,.352,0xff9d43,.63))
      }
      return
    }
    o.material.userData.vegetation=['coast_Grove','coast_BayLeaf','coast_Palm'].includes(name)
    palettes.set(name,o.material)
  })
  coastMist(palettes.values(),uniforms.weather)
  const pulse=sprite(node('RedTower'),m.glow,0,.59,.11,.91,.91,0xff7929,.63)
  const lanterns=[]
  const boats=[0,1,2].map(i=>{
    const boat=node('Boat'+i)
    lanterns.push(sprite(boat,m.glow,0,.548,.024,.32,.32,0xffb744,.81),sprite(boat,m.glow,.079,.109,.069,.43,.43,0xffb64b,.68))
    return staticSet(boat,{shade:false})
  })
  staticSet(far,{shade:false})
  root.traverse(o=>{
    o.castShadow=o.receiveShadow=false
    o.userData.passThrough=true
    if(o.material?.transparent)o.material.depthWrite=false
  })
  return ({weather:w,time:t})=>{
    updateIsland(w,t)
    ridge[0].color.setRGB(.335*w.sunset+.044*w.night+.233*w.rain,.202*w.sunset+.048*w.night+.306*w.rain,.312*w.sunset+.106*w.night+.383*w.rain)
    ridge[1].color.copy(ridge[0].color).multiplyScalar(.747)
    const shade=.92*w.sunset+.39*w.night+.76*w.rain
    palettes.get('coast_Plaster').color.setHex(0xb6aaa8).multiplyScalar(shade)
    palettes.get('coast_Cream').color.setHex(0xcabbad).multiplyScalar(shade)
    for(const l of lights)l.material.opacity=.59+.28*w.night
    for(const l of lanterns)l.material.opacity=.76+.17*w.night
    pulse.material.opacity=.42+.53*Math.pow(.5+.5*Math.cos(t*2.7),4)
    for(let i=0;i<boats.length;i++){
      boats[i].position.y=.05+.02*Math.sin(1.8*t+i*2)
      boats[i].rotation.z=.045*Math.sin(t*1.36+i)
    }
    portLight.color.setRGB(2.04+.26*w.night,.913+.11*w.night,.27)
  }
}
