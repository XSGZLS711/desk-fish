// 可编辑母版导出的原生网格。仅静态同材质裁片在浏览器合批，眼睛、鳍、衬垫均沿原局部轴形变。
import * as T from 'three'
import {compress,brush} from './fleece.mjs'
import {softCore,backAt} from '../../art/plush.mjs'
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
  const eyes=[],fins=[]
  for(const label of ['Left','Right']){
    const eye=find(label+'Eye'),arc=find(label+'Arc'),fin=find(label+'Fin')
    arc.position.set(0,0,0);arc.userData.keep=true
    batch(eye);batch(fin)
    eyes.push(k=>{eye.scale.y=Math.max(.03,1-k);eye.visible=k<.88;arc.visible=k>=.7})
    fins.push(k=>{const sign=label==='Left'?1:-1;const strength=k*(sign>0?.26:1);fin.rotation.set(-sign*.067*strength,.012*sign*strength,-.089*strength)})
  }
  if(m?.shadow)shade(pouf,m.shadow,0,.002,0,.87,.82)
  const contact=brush(part)
  const sink=compress(['Back','BrushedPile','CrownFold','CrownTucks','Darts'].map(find),cushion)
  batch(pad);batch(tail);batch(body);batch(pouf)
  register(root,'plush');register(pouf,'plush')
  let press=0
  root.userData.backAt=point=>backAt(point,layout,press)
  let flex=0,speed=0,last=0
  function update({time=0,pose}){
    const force=clamp(pose?.touch??0,0,1)
    const elapsed=time-last
    last=time
    if(elapsed<0||elapsed>.25){flex=force;speed=0}
    // 尾叶只随掌心挤压而蓄力，松开后比内芯晚回弹。静置时是安静的布偶。
    for(let t=0;t<elapsed&&elapsed<=.25;){
      const dt=Math.min(1/120,elapsed-t)
      speed+=(203*(force-flex)-15.5*speed)*dt
      flex+=speed*dt;t+=dt
    }
    if(force===0&&Math.abs(flex)+Math.abs(speed)<.0001)flex=speed=0
    press=force
    root.position.y=p.y-.0025*force
    body.scale.y=softCore(force)
    sink(force);contact(pose)
    for(const animate of eyes)animate(smooth(force,.27,.82))
    for(const animate of fins)animate(.52*force+.48*flex)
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
