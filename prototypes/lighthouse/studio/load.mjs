// 同一条装配路径供实时版与室内反射采样使用。已装配的区域没有重复的旧实物。
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {attachStudio as attachSoftGoods} from '../motion/studio/index.mjs'
import {createArt} from '../art/index.mjs'
import {palette} from '../art/palette.mjs'
const zones=['bay','tower','coast','desk','plush','bed','neck','eyes','fringe','hair']
export async function room({scene,assets,layout,renderer,register,parts={}}) {
  const loader=new GLTFLoader()
  const report={}
  // 全部有了结果再报错。先坏的一件不能让后到的几件没人回收。
  const jobs=await Promise.allSettled([palette(),...zones.map(async key=>{
    const input=await assets(key)
    if(!input)throw Error('缺少原生模型 '+key)
    const {scene:group,parser}=await loader.parseAsync(input,'')
    let meshes=0,nodes=0
    const names=new Set()
    group.traverse(o=>{
      if(o.name)names.add(o.name)
      if(o.isMesh){
        meshes++
        for(const k of ['map','normalMap','roughnessMap','metalnessMap'])if(o.material[k])o.material[k].anisotropy=4
      }
      nodes++
    })
    const missing=(parser.json.nodes??[]).filter(n=>n.mesh!=null&&!names.has(n.name)).map(n=>n.name)
    if(missing.length)throw Error('实物名称不符 '+key+' '+missing.slice(0,5).join(', '))
    report[key]={nodes,meshes,bytes:input.byteLength}
    parts[key]=group
  })])
  const broken=jobs.find(job=>job.status==='rejected')
  if(broken)throw broken.reason
  const m=jobs[0].value
  for(const k of zones)if(parts[k]&&!['neck','eyes','fringe','hair'].includes(k))scene.add(parts[k])
  scene.updateMatrixWorld(true)
  const ctx={scene,layout,parts,m,renderer,register}
  const soft=attachSoftGoods(ctx)
  const plush=soft.plush
  if(!plush)throw Error('未注册布偶')
  const art=await createArt({...ctx,plush})
  return {parts,report,plush,laptop:art.laptop,update(frame){art.update(frame);soft.update(frame)}}
}
