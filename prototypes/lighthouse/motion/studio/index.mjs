// 可编辑母版导出的原生网格。仅静态同材质裁片在浏览器合批，眼睛、鳍、衬垫均沿原局部轴形变。
import * as T from 'three'
import {compress,brush} from './fleece.mjs'
import {squashed,backAt} from '../../art/plush.mjs'
import {batch, shade} from '../../art/kit.mjs'
import {dressBed} from './linens.mjs'
const clamp=T.MathUtils.clamp,smooth=T.MathUtils.smoothstep
function creature(part,layout,register,m){
  const find=name=>part.getObjectByName('plush_'+name)
  const body=find('Stuffing'),root=find('Companion'),pouf=find('Pouf'),tail=find('Tail')
  const pad=find('Pad'),p=layout.plush
  const cushion=find('TuftedTop'),vertices=cushion.geometry.attributes.position
  const colors=new T.BufferAttribute(new Float32Array(3*vertices.count),3)
  cushion.material=cushion.material.clone()
  cushion.material.vertexColors=true
  cushion.geometry.setAttribute('color',colors)
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i)+.047,z=vertices.getZ(i)+.021
    const footprint=x*x/.0189+z*z/.0147
    const shade=1-.67*Math.exp(-footprint)-.27*Math.exp(-footprint*1.82)

    colors.setXYZ(i,shade,shade**1.12,shade**1.14)
  }
  const eyes=[]
  for(const label of ['Left','Right']){
    const eye=find(label+'Eye'),arc=find(label+'Arc'),fin=find(label+'Mitten')
    arc.position.set(0,0,0);arc.userData.keep=true
    batch(eye);fin.userData.keep=true
    eyes.push(k=>{eye.scale.y=Math.max(.03,1-k);eye.visible=k<.88;arc.visible=k>=.7})
  }
  if(m?.shadow)shade(pouf,m.shadow,0,.002,0,.87,.82)
  const contact=brush(part)
  const sink=compress(['Back','BrushedPile','Breast'].map(find),cushion)
  batch(pad);batch(tail);batch(body);batch(pouf)
  register(root,'plush');register(pouf,'plush')
  let press=0
  root.userData.backAt=point=>backAt(point,layout,press)
  let flex=0,speed=0,last=0
  // 松手以后往后一仰、再晃回来。轴是平的，和她站的地方到墩子的连线垂直。
  const {spots:{plush:from}}=layout,away=new T.Vector3(p.z-from.z,0,from.x-p.x).normalize(),upright=root.quaternion.clone(),rock=new T.Quaternion()
  function update({time=0,pose}){
    const force=clamp(pose?.touch??0,0,1)
    const elapsed=time-last
    last=time
    if(elapsed<0||elapsed>.25){flex=force;speed=0}
    // 芯子和尾叶随掌心挤压而蓄力，松开后晃几下才停。静置时是安静的布偶。
    for(let t=0;t<elapsed&&elapsed<=.25;){
      const dt=Math.min(1/120,elapsed-t)
      speed+=(203*(force-flex)-8.4*speed)*dt
      flex+=speed*dt;t+=dt
    }
    if(force===0&&Math.abs(flex)+Math.abs(speed)<.0001)flex=speed=0
    press=force
    // 手按着的时候面跟着手走。手快抬起来了，芯子才照自己的弹性回来。
    const lag=flex-force,loose=lag*(1-smooth(force,0,lag>0?.3:.04)),much=force+loose,{down,tall,wide}=squashed(much)
    root.position.y=p.y-down
    root.quaternion.copy(rock.setFromAxisAngle(away,.15*loose)).multiply(upright)
    body.scale.set(wide,tall,wide)
    sink(Math.max(0,much),flex);contact(pose)
    for(const animate of eyes)animate(smooth(force,.27,.82))
    tail.rotation.set(.13*flex,.108*flex,-.242*flex)
    root.updateMatrixWorld()
  }
  update({})
  return {plush:root,update}
}
export function attachStudio(ctx){
  const {parts,layout,register,m}=ctx
  for(const key of ['bed','plush']){
    parts[key]?.traverse(o=>{
      if(!o.isMesh)return
      o.receiveShadow=true;o.castShadow=true
      if(/_(Arc|Smile|Dimple|Spark)$/.test(o.name))o.castShadow=false
      if(o.material.name==='plush_Spark'){
        o.material.emissive.copy(o.material.color)
        o.material.emissiveIntensity=.51
      }
    })
  }
  const toy=parts.plush&&creature(parts.plush,layout,register,m)
  const sleep=parts.bed&&dressBed(ctx)
  return {plush:toy?.plush,update(frame){toy?.update(frame);sleep?.(frame)}}
}
