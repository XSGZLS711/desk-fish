// 不复用录制器的形变结果。独立加载生产入口，以相同的 60 Hz 动作时钟生成每帧，逐项核对 03 使用的全部权重。
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {groups,parse,tipDelta,round} from './bench.mjs'
import {T} from '../../../motion/model-test.mjs'
import {layout} from '../../../layout.mjs'
import {planWalk,floorY} from '../../../navigation.mjs'
const {createMotion}=await import('../../../motion/index.mjs')
const source=JSON.parse(readFileSync(join(process.argv[2],'fringe.json'),'utf8'))
const scene=new T.Scene(),parts={}
for(const name of ['fringe','eyes','neck'])parts[name]=(await parse(name)).scene
const model=await parse('actor')
const actor=createMotion({model,scene,parts,layout:{...layout,start:layout.spots.window},planWalk,floorY,fringeInertia:true})
const hair=actor.root.getObjectByName('额发 · 梳理')
const sk=hair.skeleton,h=sk.bones.findIndex(o=>o.name==='Head')
const basis=()=>sk.bones[h].matrixWorld.clone().multiply(sk.boneInverses[h])
const a={basis,hair,original:hair.geometry}
const tabs=groups(parts.fringe)
const stats={}
let compared=0,midFrameErrorMM=0,atMiddle=null,peakStepMM=0,atPeak=null,previous=null
for(let i=0;i<=1896;i++){
  const t=i/60
  const gesture=t<21.4+.42?{name:'window',variant:'rain',at:0,until:21.4,hold:true}:null
  const pose=actor.update({time:t,dt:1/60,gesture})
  const phase=pose.phase??'idle'
  const weights=hair.morphTargetInfluences
  if(i%2===0){
    assert.deepEqual(weights,source.frames[i/2])
    compared++
  }
  const group=stats[phase]??={maxMM:0,first:t,last:t}
  group.last=t
  for(const [tag,o] of Object.entries(tabs)){
    if(!o.spec)continue
    const actual=tipDelta(a,o.tip)
    if(tag==="PartedSilk"){
      if(previous&&previous.distanceTo(actual)>peakStepMM){peakStepMM=previous.distanceTo(actual);atPeak={t,phase,tag}}
      previous=actual
    }
    if(actual.length()>group.maxMM)Object.assign(group,{maxMM:round(actual.length()),tag,frame:i,t:round(t)})
    if(i%2){
      const take=source.frames[(i-1)/2],next=source.frames[(i+1)/2]
      const saved=weights.slice()
      for(let j=0;j<4;j++)weights[j]=.5*(take[j]+next[j])
      const interp=tipDelta(a,o.tip)
      if(midFrameErrorMM<actual.distanceTo(interp)){midFrameErrorMM=actual.distanceTo(interp);atMiddle={t,phase,tag}}
      weights.splice(0,4,...saved)
    }
  }
}
assert.equal(compared,949)
assert(!!stats.return)
actor.dispose()
console.log(JSON.stringify({compared,midFrameErrorMM,atMiddle,peakStepMM,atPeak,stats},null,2))
