// 圆屋的入射、织物和镜面反射分开计算。透窗主光沿海面日月的方位，照度取自上半扇窗。
import * as T from 'three'
import {linkSurfaces} from './surface.mjs'
import {penumbra} from './penumbra.mjs'
import {facing} from './facing.mjs'
import {stillShadows} from './still-shadow.mjs'
import {shadowTiles} from './shadow-tiles.mjs'
const palettes=[
  [0xffb463,0xb8c4f2,0xffcfad,0x8a5860,0xffdfbc,0xffc292],
  [0x91bfff,0x98aeed,0xd5959f,0x182649,0xdddfff,0xa1caff],
  [0xbfe5ff,0xc2dbff,0xffcea6,0x647990,0xf3eaff,0xdbefff],
].map(row=>row.map(c=>new T.Color(c)))
export function lighting(scene,renderer) {
  penumbra()
  facing()
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=.94
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const tiles=shadowTiles(renderer),shadows=stillShadows(renderer,tiles)
  const sun=new T.DirectionalLight()
  sun.name='海窗的直射光'
  sun.position.set(6*Math.sin(.172),1.91,-6*Math.cos(.172))
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{near:.2,far:11,left:-2.95,right:2.95,top:3.24,bottom:-1.0})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00013
  sun.shadow.normalBias=.0019
  sun.shadow.radius=2.81
  const sky=new T.HemisphereLight()
  const key=new T.DirectionalLight()
  key.position.set(-1.91,1.64,2.42)
  const bay=new T.DirectionalLight()
  bay.position.set(.92,.54,-3.53)
  const bounce=new T.DirectionalLight(0xffd5b3)
  bounce.position.set(.45,-3,1.26)
  const desk=new T.SpotLight(0xffe3bd,1,2.55,.936,.89,1.51)
  desk.position.set(-1.984,1.225,-.64)
  desk.target.position.set(-2.317,.33,.148)
  desk.castShadow=true
  desk.shadow.mapSize.set(640,640)
  desk.shadow.autoUpdate=false
  desk.shadow.needsUpdate=true
  desk.shadow.camera.near=.12
  desk.shadow.bias=-.00021
  desk.shadow.normalBias=.0018
  desk.shadow.radius=2.18
  scene.add(desk.target)
  scene.add(sky,sun,key,bay,bounce,desk)
  scene.background=new T.Color()
  let reflections=[],atmosphere
  function update({sunset:s,night:n,rain:r}) {
    atmosphere?.update({sunset:s,night:n,rain:r})
    function shade(i,color) {
      const [a,b,c]=[palettes[0][i],palettes[1][i],palettes[2][i]]
      color.copy(a).multiplyScalar(s)
      color.r+=b.r*n+c.r*r
      color.g+=b.g*n+c.g*r
      color.b+=b.b*n+c.b*r
    }
    shade(0,sun.color);shade(1,sky.color);shade(2,sky.groundColor)
    shade(3,scene.background);shade(4,key.color);shade(5,bay.color)
    sun.intensity=4.19*s+1.19*n+.12*r
    sky.intensity=.66*s+.54*n+.87*r
    key.intensity=.84*s+.59*n+.69*r
    bay.intensity=.74*s+.61*n+1.22*r
    desk.intensity=.84*s+1.14*n+.91*r
    bounce.color.setRGB(.87*s+.44*n+.61*r,.62*s+.57*n+.71*r,.68*s+1.02*n+.87*r)
    bounce.intensity=.69*s+.648*n+.738*r
    const intensity=.70*s+.63*n+.71*r
    for(const [m,k] of reflections)m.envMapIntensity=intensity*k
  }
  // 仅整理材质响应。六面预滤波反射由独立烘焙入口生成。
  function prepare(){
    // 家具与墙段可以在镜头前剖开，房间的灯光仍留在原位。
    // 保持点光源总数稳定，避免首次切墙时为整屋材质重新编译着色器。
    const fixtures=[]
    scene.traverse(node=>{if(node.isPointLight&&node.parent!==scene)fixtures.push(node)})
    for(const light of fixtures)scene.attach(light)
    atmosphere??=linkSurfaces(scene,tiles?.uniforms)
    desk.shadow.needsUpdate=true
    const weather={sunset:1,night:0,rain:0}
    if(!reflections.length){
      const known=new Set()
      scene.traverse(node=>{
        const m=node.material
        if(!m?.isMeshStandardMaterial||known.has(m))return
        known.add(m)
        // 临近掠射角时，地板的木蜡层保留宽高光，避免出现白色光条。
        if(m.isMeshPhysicalMaterial && m.clearcoat===.195) {m.clearcoat=.124;m.clearcoatRoughness=.52;m.roughness=.614}
        reflections.push([m,m.envMapIntensity*(node.isSkinnedMesh?.24:m.metalness>.52?2.35:.64)])
      })
    }
    update(weather)
  }
  let deskActive=true
  function shadow(p) {
    shadows?.attach()
    const active=p.x<-.61 && Math.abs(p.z)<1.62
    if(active||deskActive)desk.shadow.needsUpdate=true
    deskActive=active
  }
  // 画面的底图要用影子的底图、影子的小格和坐卧的压痕。
  return {update,prepare,shadow,still:()=>({shadows,tiles,contact:atmosphere.contact})}
}
