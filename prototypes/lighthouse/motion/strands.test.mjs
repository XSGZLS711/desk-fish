// 坐下、躺下以后换上的那副长发，一缕一条线。搭一颗头、二十四缕头发、一张带枕头的床和一个带靠垫的飘窗来算，不读模型，没有私有素材也能跑。
// 真实的头发和被褥在 evidence/hair.test.mjs 里查。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const T=await import('three')
const {createStrands}=await import('../portrait/hair/strands/index.mjs')
const {EDGE,PANE,around:skirt}=await import('../portrait/hair/strands/surfaces.mjs')
const {hypot,sin,cos,max,min,abs,round,exp,sign}=Math
const {smoothstep,lerp}=T.MathUtils
const V=(...a)=>new T.Vector3(...a)
const rows=14,chains=24,length=.78

// 床面平的，中间一只鼓起来的枕头。坐垫也是平的，靠垫立在她身后。
const bedTop=(x,z)=>.33+.08*exp(-(((x-2)/.28)**2)-(((z+.62)/.2)**2))
const cushion=y=>y<.52?-.86:-9
const SEAT=.2
function points(name,attributes,userData){
  const g=new T.BufferGeometry()
  for(const [k,a] of Object.entries(attributes))g.setAttribute(k,a)
  return Object.assign(new T.Points(g),{name,userData})
}
const floats=(values,size)=>new T.BufferAttribute(Float32Array.from(values),size)
const grid=(columns,rows,f)=>Array.from({length:columns*rows},(_,i)=>f(i%columns,(i/columns)|0)).flat()
function furniture(){
  const bed={x:1.4,z:-1.04,step:.02,columns:62},nook={columns:86,pad:{x:-1.28,z:-2.7,step:.016},back:{z:-2.42,y:.16,step:.012}}
  const high=grid(62,85,(i,j)=>Array(4).fill(round(65535*bedTop(bed.x+i*bed.step,bed.z+j*bed.step))))
  return {bed:points('床面',{_high:new T.BufferAttribute(Uint16Array.from(high),4,true)},bed),
    nook:points('窗面',{_faces:floats(grid(86,86,(i,j)=>[SEAT,cushion(nook.back.y+j*nook.back.step)]),2)},nook)}
}

// 站直、坐直、躺平时头在哪。头发模型是照站直时做的。
const place=(at,turn,yaw=0)=>new T.Matrix4().makeRotationFromEuler(new T.Euler(turn,yaw,0,'YXZ')).setPosition(at)
const upright=place(V(0,1,0),0),flat=place(V(2,.55,-.5),-Math.PI/2)
// 从后脑一圈垂下来，左右各十二缕。
const around=c=>(c%2?1:-1)*(.12+.13*(c>>1))
const hanging=(c,k)=>V(.1*sin(around(c)),1.05-length*k/(rows-1),-.1*cos(around(c)))
// 躺下以后从枕头往两边铺开，落在布面上。
function lying(c,k){
  const root=hanging(c,0).applyMatrix4(upright.clone().invert()).applyMatrix4(flat),far=length*k/(rows-1),q=.9*(c>>1)/12
  const x=root.x+sign(around(c))*far*cos(q)*.62,z=root.z+far*(sin(q)-.35)*.8
  return V(x,max(lerp(root.y,.33,min(1,k/4)),bedTop(x,z)+.012),z)
}
function enter(){
  const head=new T.Bone(),skeleton=new T.Skeleton([head],[upright.clone().invert()]),each=f=>Array.from({length:chains*rows},(_,j)=>f((j/rows)|0,j%rows)).flat()
  const laid=(c,k)=>[...lying(c,k).toArray(),min(1,k/3)]
  const across=(c,k)=>{const d=lying(c,min(k+1,rows-1)).sub(lying(c,max(0,k-1)));return [...V(0,1,0).cross(d).normalize().toArray(),0]}
  const joints=points('骨节',{position:floats(each((c,k)=>hanging(c,k).toArray()),3),_side:floats(each(c=>[cos(around(c)),0,sin(around(c)),.02]),4),
    ...Object.fromEntries(['_bone','_bones'].map(name=>[name,new T.BufferAttribute(new Uint8Array(4*chains*rows),4)])),
    ...Object.fromEntries(['_share','_shares'].map(name=>[name,floats(each(()=>[1,0,0,0]),4)])),
    ...Object.fromEntries([0,1,2].flatMap(q=>[['_at'+q,floats(each(laid),4)],['_side'+q,floats(each(across),4)]]))},
  {rows,ways:Array.from({length:chains},(_,c)=>({side:sign(around(c)),over:false,quilt:false})),
    heads:Array(3).fill(flat.clone().multiply(upright.clone().invert()).toArray()),covers:Array(3).fill({weight:1,clock:8.33,out:0,view:0,pass:0,t:0,breath:0})})
  // 发面只留每一处正好落在线上的那一点，量它就是量线。
  const spread=new T.BufferGeometry()
  spread.setAttribute('position',joints.geometry.attributes.position)
  spread.setAttribute('_still',floats(each((c,k)=>[0,0,0,k/16]),4))
  spread.setAttribute('_stilln',floats(each(c=>[0,0,1,c/127]),4))
  for(const q of [0,1,2])spread.setAttribute('_flat'+q,floats(each(()=>[0,0,0,0]),4))
  const kinds=['spread','ears','inner','crown'],parent=new T.Group()
  const {follow}=createStrands({joints,skeleton,parent,...furniture(),
    meshes:Object.fromEntries(kinds.map(kind=>[kind,{name:kind,geometry:kind==='spread'?spread:new T.BufferGeometry()}])),
    materials:Object.fromEntries(kinds.map(kind=>[kind,new T.MeshStandardMaterial()]))})
  const worn=parent.children[0]
  return {worn,
    // 骨头带着的、没有东西挡着时该在的地方。
    free:()=>each((c,k)=>[hanging(c,k).applyMatrix4(upright.clone().invert()).applyMatrix4(head.matrixWorld)]),
    now:()=>each((c,k)=>[worn.getVertexPosition(c*rows+k,V())]),
    step(time,at,seat){head.matrixWorld.copy(at);return follow(time,seat)}}
}
const farthest=(a,b)=>max(...a.map((p,i)=>p.distanceTo(b[i])))

// 坐在床边，往后靠着躺下，躺十秒，再坐起来。
const sitting=place(V(1.86,1.02,-.05),0),ends=[sitting,flat].map(m=>{const at=V(),turn=new T.Quaternion();m.decompose(at,turn,V());return {at,turn}})
function night(t){
  const recline=smoothstep(t,1,2.6)*(1-smoothstep(t,12.6,14.2)),[a,b]=ends
  const at=new T.Matrix4().compose(a.at.clone().lerp(b.at,recline),a.turn.clone().slerp(b.turn,recline),V(1,1,1))
  return [at,{recline,out:t>12.6?1:0,awake:smoothstep(t,12,12.6),support:{site:'bed',x:1.9,z:-.05,yaw:-1.5,load:1}}]
}

test('平时、坐在画桌前不穿这一副；坐到床边换上时，每一点都在骨头带着的地方',()=>{
  const her=enter(),high=place(V(1.9,1.6,-.05),0)
  assert.equal(her.step(0,high),false)
  assert.equal(her.worn.visible,false)
  assert.equal(her.step(1/60,high,{support:{site:'desk'}}),false)
  assert.equal(her.step(2/60,high,{support:{site:'bed',x:1.9,z:-.05,yaw:-1.5}}),true)
  assert.equal(her.worn.visible,true)
  assert.ok(farthest(her.now(),her.free())<1e-6)
  assert.equal(her.step(3/60,high),false)
  assert.equal(her.worn.visible,false)
})
test('躺下、起身时不陷进床里，也不一下子跳过去；躺稳就停在铺好的样子上，待多久都不动',()=>{
  const her=enter(),laid=Array.from({length:chains*rows},(_,j)=>lying((j/rows)|0,j%rows))
  let before,fast=0,deep=0,still=0
  for(let i=0;i<=17*60;i++){
    const t=i/60
    her.step(t,...night(t))
    const now=her.now()
    for(const p of now)if(p.x>EDGE)deep=max(deep,bedTop(p.x,p.z)-p.y)
    if(before)fast=max(fast,60*farthest(now,before))
    if(t>4&&t<12)still=max(still,farthest(now,laid))
    before=now
  }
  console.log('最快 m/s',fast.toFixed(2),'陷进床里 mm',(deep*1000).toFixed(2),'躺稳后离铺好的样子 mm',(still*1000).toFixed(3))
  assert.ok(deep<.001,'陷进床里了')
  assert.ok(fast<4,'头发跳了一下')
  assert.ok(still<.0005,'没有停在铺好的样子上')
})
test('站起来时头发还搭在床上就先不换，等离开床沿、和平时那一副合上了再换回去',()=>{
  const her=enter()
  let before,fast=0,apart=0,off=0
  for(let i=0;i<=5*60;i++){
    // 坐着一秒，说起来就起来，再慢慢走开。
    const t=i/60,at=place(V(1.86-1.1*smoothstep(t,1.5,3.5),1.02,-.05),0),worn=her.step(t,at,t<1?night(0)[1]:undefined)
    if(!worn){off=t;break}
    const now=her.now()
    apart=farthest(now,her.free())
    if(t>.9&&t<1.4)assert.ok(apart>.05,'这时头发应当还搭在床上')
    if(before)fast=max(fast,60*farthest(now,before))
    before=now
  }
  console.log('换回去是在',off.toFixed(2),'秒，差 mm',(apart*1000).toFixed(1),'最快 m/s',fast.toFixed(2))
  assert.ok(off>1.5&&off<4.5)
  assert.ok(apart<.005,'换回去时看得出跳了一下')
  assert.ok(fast<3)
})
test('各种帧率下，躺下、起身的样子差不多',()=>{
  const runs=[60,30,120].map(hz=>{
    const her=enter(),list=[]
    for(let i=0;i<=16*hz;i++){her.step(i/hz,...night(i/hz));if(i%(hz/10)===0)list.push(her.now())}
    return list
  })
  for(const run of runs.slice(1)){
    const gaps=run.flatMap((row,i)=>row.map((p,j)=>p.distanceTo(runs[0][i][j]))),mean=gaps.reduce((a,b)=>a+b)/gaps.length
    console.log('和 60 帧比，平均差 mm',(mean*1000).toFixed(1),'最多',(max(...gaps)*1000).toFixed(0))
    assert.ok(mean<.004&&max(...gaps)<.12)
  }
})
test('睡着时合上电脑，过一阵打开还是躺稳的样子，不从别处落下来',()=>{
  const her=enter()
  her.step(0,...night(0))
  her.step(3600,...night(6))
  const first=her.now()
  her.step(3600+1/60,...night(6))
  assert.ok(farthest(first,Array.from({length:chains*rows},(_,j)=>lying((j/rows)|0,j%rows)))<1e-4)
  assert.ok(farthest(first,her.now())<1e-6)
})
test('坐在飘窗上，头发从靠垫、窗子和坐垫前面垂下来，靠近、离开都不跳',()=>{
  const her=enter()
  let before,fast=0,deep=0
  // 从屋里往靠垫上靠过去，坐稳，再离开。
  for(let i=0;i<=8*60;i++){
    const t=i/60,back=smoothstep(t,1,2.5)*(1-smoothstep(t,5.5,7))
    assert.ok(her.step(t,place(V(-.35-.3*back,.92,-1.5-.42*back),0,1.08),{support:{site:'window'}}))
    const now=her.now()
    for(const p of now)deep=max(deep,SEAT-p.y,cushion(p.y)-p.x,hypot(p.x,p.z)-PANE)
    if(before)fast=max(fast,60*farthest(now,before))
    before=now
  }
  console.log('最快 m/s',fast.toFixed(2),'陷进去 mm',(deep*1000).toFixed(2))
  assert.ok(deep<.001)
  assert.ok(fast<2)
})
test('墙角立着的抱枕，头发从它朝床尾的那面绕过去，从旁边滑过来也不会一下子跳到前面',()=>{
  // 抱枕从上往下看是个椭圆，尺寸从家具模型量来。
  const inside=(x,z)=>hypot((x-2.40)/.10,(z+.58)/.137)<1
  let jump=0
  for(let z=-.9;z<-.2;z+=.01){
    let before
    for(let x=2;x<2.55;x+=.002){
      const p=[x,.4,z]
      skirt(p,0)
      assert.ok(!inside(p[0],p[2]),'还在抱枕里 '+p)
      assert.ok(p[0]===x&&p[2]>=z,'要往床尾那边让')
      if(before!==undefined)jump=max(jump,p[2]-before)
      before=p[2]
      const high=[x,.7,z]
      skirt(high,0)
      assert.deepEqual(high,[x,.7,z],'比抱枕高的不用让')
    }
  }
  console.log('往前挪两毫米，最多让开 mm',(jump*1000).toFixed(1))
  assert.ok(jump<.01)
})
