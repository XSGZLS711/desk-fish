// 头发的弹簧骨。搭一副只有头、身子和三列发骨的架子来算，不读模型，没有私有素材也能跑。
// 坐在飘窗上怎么让开靠垫在 nook.test.mjs 里查，躺在床上怎么摆在 lying.test.mjs 里查，真实的头发、身子和家具在 evidence/hair.test.mjs 里查。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const T=await import('three')
const {layout}=await import('../layout.mjs'),{springs}=await import('../portrait/hair/springs.mjs')
const {VRMSpringBoneManager:Manager}=await import('@desk/spike3d/vendor/three-vrm-springbone.module.js')
const V=(...a)=>new T.Vector3(...a)
const columns=[-24,0,24],rows=7,length=.46
const places={Hips:[0,-1.45,.44],Spine:[0,-.6,.46],Head:[0,.31,.555],UpperArmL:[.62,-.02,.49],UpperArmR:[-.62,-.02,.49],ForearmL:[1.38,-.29,.57],ForearmR:[-1.38,-.29,.57]}

function enter({x=0,y=.475,z=0,yaw=0}={}) {
  const root=new T.Object3D(),bones={}
  root.scale.setScalar(.2)
  for(const [name,at] of Object.entries(places)){const b=bones[name]=new T.Bone();b.name=name;b.position.set(...at);root.add(b)}
  // 身子的球和胶囊按脸侧那块网格的绑定姿势摆，这里给一块空的。
  const temple=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshBasicMaterial())
  temple.name='03__中分与左鬓角'
  root.add(temple);root.updateMatrixWorld(true)
  temple.bind(new T.Skeleton(Object.values(bones)),new T.Matrix4())
  // 每列从后脑出来，先往外斜一点，再垂直往下。
  const chain=[bones.Head],tips=[]
  for(const q of columns) {
    const a=T.MathUtils.degToRad(q),out=V(Math.sin(a),0,-Math.cos(a))
    let parent=bones.Head
    for(let k=0;k<rows;k++) {
      const b=new T.Bone()
      b.position.copy(k?out.clone().multiplyScalar(.12/k).setY(-length):out.clone().multiplyScalar(1.45).add(V(0,.9,-.355)))
      parent.add(b);chain.push(b);parent=b
    }
    tips.push(out.clone().multiplyScalar(.12/rows).setY(-length).toArray())
  }
  root.updateMatrixWorld(true)
  const skeleton=new T.Skeleton(chain),home=chain.slice(1).map(b=>b.getWorldPosition(V()))
  for(const p of home)p.applyMatrix4(bones.Head.matrixWorld.clone().invert())
  const {follow}=springs({root,bones},skeleton,{columns,rows,tips},layout)
  const now=()=>chain.slice(1).map(b=>b.getWorldPosition(V()))
  return {root,now,
    // 离捏好的位置最远多少米，头怎么转就跟着怎么转。
    off:()=>Math.max(...now().map((p,i)=>p.distanceTo(home[i].clone().applyMatrix4(bones.Head.matrixWorld)))),
    step(time,pose={}) {
      root.position.set(pose.x??x,pose.y??y,pose.z??z);root.rotation.y=pose.yaw??yaw
      root.updateMatrixWorld(true)
      follow(time,pose.seat,!!pose.seat)
    }}
}

test('站直时重力和弹力正好抵消，头发停在捏好的样子上',()=>{
  for(const yaw of [0,2.1]) {
    const her=enter({yaw})
    for(let i=0;i<180;i++)her.step(i/60)
    assert.ok(her.off()<.0004,'差了 '+(her.off()*1000).toFixed(2)+' mm')
  }
})
// 半秒转过九十度，再站住。
const turn=t=>Math.PI/2*T.MathUtils.smoothstep(t,.5,1)
test('转身时发尾拖在后面，停下以后回到原样，各种帧率差不多',()=>{
  const runs=[30,60,120].map(hz=>{
    const her=enter(),rows=[]
    let most=0
    for(let i=0;i<=5*hz;i++) {
      her.step(i/hz,{yaw:turn(i/hz)})
      most=Math.max(most,her.off())
      if(i%(hz/10)===0)rows.push(her.now())
    }
    return {rows,most,end:her.off()}
  })
  console.log('转身时最多拖后 cm',runs.map(r=>(r.most*100).toFixed(1)).join(' '),'停稳后差 mm',runs.map(r=>(r.end*1000).toFixed(1)).join(' '))
  for(const {rows,most,end} of runs) {
    assert.ok(most>.03&&most<.2,'转身时头发要拖在后面，又不能甩出去')
    assert.ok(end<.004,'没有回到原样')
    rows.forEach((row,i)=>row.forEach((p,k)=>assert.ok(p.distanceTo(runs[1].rows[i][k])<.03,'第 '+i/10+' 秒和六十帧差得多')))
  }
})
test('转过半圈，朝向从正数跳到负数时，头发和平常转身一样',()=>{
  const [plain,across]=[0,Math.PI-.4].map(from=>{
    const her=enter(),rows=[]
    for(let i=0;i<=90;i++) {
      const yaw=from+.8*T.MathUtils.smoothstep(i/60,.2,.8)
      her.step(i/60,{yaw:yaw>Math.PI?yaw-2*Math.PI:yaw})
      rows.push(her.now().map(p=>her.root.worldToLocal(p)))
    }
    return rows
  })
  plain.forEach((row,i)=>row.forEach((p,k)=>assert.ok(p.distanceTo(across[i][k])<1e-6,'第 '+i+' 帧')))
})
test('挡头发的身子跟着她走，她在哪就在哪',()=>{
  const her=enter(),shapes=[],p=V(),q=V()
  her.root.traverse(o=>{if(o.colliderMatrix&&o.parent.isBone)shapes.push(o)})
  assert.equal(shapes.length,8)
  for(let i=0;i<=120;i++) {
    her.step(i/60,{x:.012*i,z:.006*i,yaw:.02*i})
    for(const o of shapes)assert.ok(p.copy(o.shape.offset).applyMatrix4(o.parent.matrixWorld).distanceTo(q.setFromMatrixPosition(o.colliderMatrix))<1e-6,o.parent.name)
  }
})
// 走到后脑正好落在枕头上、靠垫前的地方，待上十秒，再走回屋子中间。这时看得见的是另一副头发，由它让开家具。
for(const [site,spot] of [['bed',{x:2.03,y:.1,z:-.21}],['window',{x:-.627,y:.58,z:-2.02,yaw:1.08}]])test('坐到 '+site+' 上以后，家具不推平时这一副，由它自己垂着；起来又回到原样',()=>{
  const {smoothstep,lerp}=T.MathUtils,yaw=spot.yaw,her=enter({yaw}),free=enter({yaw,y:spot.y})
  let before,step=0,apart=0
  for(let i=0;i<=20*60;i++) {
    const t=i/60,there=smoothstep(t,.5,2.5)*(1-smoothstep(t,12.5,15)),lying=site==='bed'?smoothstep(t,2,3.5)*(1-smoothstep(t,12,13)):0
    const seat=t<15.5&&{support:{site},recline:lying}
    her.step(t,{x:spot.x*there,y:lerp(.475,spot.y,there),z:spot.z*there,seat})
    // 屋子中间没有家具，在那里原地待着的是另一个。
    free.step(t,{seat})
    const now=her.now()
    if(t>7&&t<12)apart=Math.max(apart,...free.now().map((p,k)=>p.sub(free.root.position).add(her.root.position).distanceTo(now[k])))
    if(before)step=Math.max(step,...now.map((p,k)=>p.distanceTo(before[k])))
    before=now
  }
  console.log(site,'和没有家具时差 mm',(apart*1000).toFixed(2),'一帧最多动 mm',(step*1000).toFixed(0),'起来以后差 mm',(her.off()*1000).toFixed(1))
  assert.ok(apart<.0005,'还被家具顶着')
  assert.ok(step<.05,'头发弹了一下')
  assert.ok(her.off()<.004,'没有回到原样')
})
test('往前走时发尾往后飘，走得匀就飘得稳',()=>{
  const her=enter(),behind=()=>her.root.position.z-her.now()[2*rows-1].z,seen=[]
  her.step(0)
  const still=behind()
  for(let i=1;i<=420;i++) {
    her.step(i/60,{z:.45*i/60})
    if(i>300)seen.push(behind()-still)
  }
  console.log('走着时发尾往后 mm',(seen.at(-1)*1000).toFixed(1),'晃 mm',((Math.max(...seen)-Math.min(...seen))*1000).toFixed(2))
  assert.ok(Math.min(...seen)>.01,'没有往后飘')
  assert.ok(Math.max(...seen)-Math.min(...seen)<.001,'走匀了还在甩')
})
test('蹲低时发尾落在地板上，不穿下去；时钟跳一段就地落好',()=>{
  const her=enter()
  for(let i=0;i<=240;i++)her.step(i/60,{y:.475-.3*T.MathUtils.smoothstep(i/60,.3,1.2)})
  const lowest=Math.min(...her.now().map(p=>p.y))
  console.log('发尾离地 mm',(lowest*1000).toFixed(0))
  assert.ok(lowest>0&&lowest<.08)
  her.step(60)
  const before=her.now()
  her.step(60+1/60)
  assert.ok(Math.max(...her.now().map((p,i)=>p.distanceTo(before[i])))<.001)
  assert.ok(her.off()<.0004)
})
test('电脑睡了一小时再打开，头发就地落好，不把这一小时一步步补算',()=>{
  const her=enter(),{update}=Manager.prototype
  her.step(0)
  let steps=0
  Manager.prototype.update=function(dt){steps++;return update.call(this,dt)}
  try{her.step(3600)}finally{Manager.prototype.update=update}
  assert.ok(steps>0&&steps<400,'算了 '+steps+' 步')
})
