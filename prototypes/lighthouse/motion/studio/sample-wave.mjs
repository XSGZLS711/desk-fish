// 在旧角色的 47 个原骨上取生活版招手姿态。保存关节位姿，不烘焙蒙皮网格。
import {writeFileSync} from 'node:fs'
import {model,T} from '../model-test.mjs'
import {layout} from '../../layout.mjs'
import {planWalk,floorY} from '../../navigation.mjs'
const {createMotion}=await import('../index.mjs')
const a=createMotion({scene:new T.Scene(),model,layout,planWalk,floorY,painting:false})
const frame=60
const cameraPosition=new T.Vector3(-.795,.873,2.436)
for(let i=0;i<=frame;i++)a.update({time:i/60,dt:1/60,gesture:{name:'wave',at:0},cameraPosition})
const r=a.root
r.updateMatrixWorld(true)
const mat=m=>m.clone().transpose().toArray()
const sk=r.getObjectByName('09__脸和颈部').skeleton
const local=r.matrixWorld.clone().invert(),origin=sk.boneInverses[sk.bones.findIndex(b=>b.name==='Head')].clone().invert()
// 地毯上静置的母版下压 0.56mm，仍与真实步幅一致，不改实时步态。
const mount=new T.Matrix4().makeTranslation(0,-.00056,0)
const out={time:frame/60,root:mat(mount.clone().multiply(r.matrixWorld)),delta:{},world:{}}
for(const [i,b] of sk.bones.entries()){
 out.delta[b.name]=mat(local.clone().multiply(b.matrixWorld).multiply(sk.boneInverses[i]))
 out.world[b.name]=b.getWorldPosition(new T.Vector3()).applyMatrix4(mount).toArray()
}
const neck=r.getObjectByName('Nape')
const spine=sk.boneInverses[sk.bones.findIndex(b=>b.name==='Spine')].clone().invert()
spine.setPosition(new T.Vector3().setFromMatrixPosition(origin).add(new T.Vector3(0,-.217,0)))
out.delta.Nape=mat(local.clone().multiply(neck.matrixWorld).multiply(spine.invert()))
out.world.Nape=neck.getWorldPosition(new T.Vector3()).applyMatrix4(mount).toArray()
writeFileSync(new URL('greeting.json',import.meta.url),JSON.stringify(out,(k,v)=>typeof v==='number'?Number(v.toFixed(8)):v,0)+'\n')
console.log('招手定帧',Object.keys(out.delta).length,'骨位',out.world.Head,out.world.HandR)
