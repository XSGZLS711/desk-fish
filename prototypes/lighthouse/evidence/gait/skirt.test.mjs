// 步子迈大以后，膝盖和小腿不能从裙子里钻出来。用真实网格走几圈，从身体中轴往外看，腿要一直在最外层裙面以里。
import test from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const root=process.env.SAMPLE_ROOT?pathToFileURL(process.env.SAMPLE_ROOT+'/'):new URL('../../',import.meta.url)
const load=path=>import(new URL(path,root))
const {model,T}=await load('motion/model-test.mjs')
const {layout}=await load('layout.mjs'),{createMotion}=await load('motion/index.mjs')
const V=(...a)=>new T.Vector3(...a)
// 离绒鲸远一些，坐垫会把裙摆压开。
const start={x:-6,z:0,yaw:0},far={x:-6,z:30}
const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start},planWalk:(a,b)=>[a,b],floorY:()=>0,seating:false,painting:false})
const skins=pattern=>{
  const found=[]
  actor.root.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))found.push(o)})
  return found
}
const skirts=skins(/^(02|05)__/),legs=skins(/^(10|12)__/),apron=skins(/^06__/)
assert.ok(skirts.length>=2&&legs.length>=2&&apron.length)
// 按绕身体的方位分 90 份、按高度每厘米分一层，只和同一格里的裙面三角形比。
const around=90,layers=36,cell=.01
const sector=a=>Math.floor((a+Math.PI)/(2*Math.PI)*around)
function points(mesh,hips,yaw) {
  const c=Math.cos(yaw),s=Math.sin(yaw),p=mesh.geometry.attributes.position
  mesh.skeleton.update()
  return Array.from({length:p.count},(_,i)=>{
    const v=mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld).sub(hips)
    return V(v.x*c-v.z*s,v.y,v.x*s+v.z*c)
  })
}
// 腿上哪一点离最外层裙面最近，单位米，正数就是伸到裙子外面了。外面没有裙面盖着的小腿不算。
// 换成裙面和围裙，量的就是裙子有没有从围裙里顶出来。
function poke(yaw,outer=skirts,inner=legs) {
  actor.root.updateMatrixWorld(true)
  const hips=actor.root.getObjectByName('Hips').getWorldPosition(V()),bins=new Map()
  for(const mesh of outer) {
    const all=points(mesh,hips,yaw),index=mesh.geometry.index
    for(let i=0;i<index.count;i+=3) {
      const face=[0,1,2].map(k=>all[index.getX(i+k)])
      let turn=face.map(p=>Math.atan2(p.x,p.z))
      if(Math.max(...turn)-Math.min(...turn)>Math.PI)turn=turn.map(a=>a<0?a+2*Math.PI:a)
      const heights=face.map(p=>-p.y/cell),from=sector(Math.min(...turn)),to=sector(Math.max(...turn))
      if(to-from>around/3)continue
      for(let a=from;a<=to;a++)for(let h=Math.max(0,Math.floor(Math.min(...heights)));h<=Math.min(layers-1,Math.floor(Math.max(...heights)));h++) {
        const key=(a%around)*layers+h
        bins.has(key)?bins.get(key).push(face):bins.set(key,[face])
      }
    }
  }
  let most=-Infinity
  for(const mesh of inner)for(const p of points(mesh,hips,yaw)) {
    const h=Math.floor(-p.y/cell),a=Math.atan2(p.x,p.z),radius=Math.hypot(p.x,p.z),s=Math.sin(a),c=Math.cos(a)
    if(h<0||h>=layers)continue
    let shell=0
    for(const [A,B,C] of bins.get((sector(a)%around)*layers+h)??[]) {
      const side=q=>q.x*c-q.z*s,[fa,fb,fc]=[A,B,C].map(side),[ga,gb,gc]=[A,B,C].map(q=>q.y-p.y)
      const d=(fb-fa)*(gc-ga)-(fc-fa)*(gb-ga)
      if(Math.abs(d)<1e-14)continue
      const u=(ga*(fc-fa)-fa*(gc-ga))/d,w=(fa*(gb-ga)-ga*(fb-fa))/d
      if(u<0||w<0||u+w>1)continue
      const q=A.clone().addScaledVector(B.clone().sub(A),u).addScaledVector(C.clone().sub(A),w)
      shell=Math.max(shell,q.x*s+q.z*c)
    }
    if(shell)most=Math.max(most,radius-shell)
  }
  return most
}
for(const style of ['daily','happy','curious','hurry','sleepy','amble','run'])test('走姿 '+style+' 的腿一直在裙子里',()=>{
  let most=-Infinity
  for(let i=0;i<3.6*60;i++) {
    const time=i/60,{yaw}=actor.update({time,style,target:time<.3?null:far})
    if(time>=2.4&&i%3===0)most=Math.max(most,poke(yaw))
  }
  console.log(style,'腿离裙面最近 mm',(-most*1000).toFixed(1))
  assert.ok(most<0,'腿从裙子里钻出来了')
})
test('招手时点步、收脚，腿不钻出裙子，裙子也不顶穿围裙',()=>{
  let leg=-Infinity,cloth=-Infinity
  const wave={name:'wave',at:.5}
  for(let i=0;i<4*60;i++) {
    const time=i/60,{yaw}=actor.update({time,style:'daily',target:null,gesture:time<.5||time>=3.75?null:wave})
    if(time<.5||i%3)continue
    leg=Math.max(leg,poke(yaw))
    cloth=Math.max(cloth,poke(yaw,apron,skirts))
  }
  console.log('招手','腿离裙面最近 mm',(-leg*1000).toFixed(1),'裙面高出围裙 mm',(cloth*1000).toFixed(1))
  assert.ok(leg<0,'腿从裙子里钻出来了')
  // 站着不动时围裙花边上就有两毫米。
  assert.ok(cloth<.005,'裙子从围裙里顶出来了')
})
