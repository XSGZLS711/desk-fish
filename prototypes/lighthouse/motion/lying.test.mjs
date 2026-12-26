// 躺下、睡着、翻身、起身时整头头发照存下来的格子弯，见 portrait/hair/lying.mjs。这里让一颗头照存下来的路走，带着格子上的几层点，不读模型，没有私有素材也能跑。
// 真实的头发、枕头、被子和她的身子在 evidence/hair.test.mjs 里查。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const T=await import('three')
const {GRID,between,count,read,spot}=await import('../portrait/hair/lying/cage.mjs')
const {fps,middle,reels}=await import('../portrait/hair/lying/reels.mjs')
const {headAt,lasts,lying}=await import('../portrait/hair/lying.mjs')
const {bedView,bedVisit}=await import('./life/bed.mjs'),{whole}=await import('./life/rest.mjs'),{passes,turns}=await import('./life/asleep.mjs')
const {max,min}=Math,{across}=GRID
const V=(...a)=>new T.Vector3(...a)

/** 头照存下来的路走。头一格以前照刚开始那一下的快慢往回推。 */
function path(name,t){
  const [,,from]=reels[name],back=min(0,(t-from)*fps),head=headAt(name,max(t,from))
  if(back){const next=headAt(name,from+1/fps).elements;head.elements.forEach((x,k,all)=>{all[k]=x+(next[k]-x)*back})}
  return head
}
// 头顶上几圈，再加格子上隔一个结点取一处，里外三层。
const crown=[0,.3,.7].flatMap(up=>Array.from({length:12},(_,i)=>V(.9*Math.sin(i*Math.PI/6),GRID.top+up,GRID.axis-.9*Math.cos(i*Math.PI/6))))
const layers=[-.15,0,.15].flatMap(out=>Array.from({length:(count+1)/2},(_,i)=>{const k=2*i;return V(...spot(k%across,(k/across)|0,middle[k]+out))}))
const still=[...crown,...layers]
function enter(){
  const Head=new T.Bone(),skeleton=new T.Skeleton([Head],[new T.Matrix4()])
  Head.matrixAutoUpdate=false
  const mesh=points=>{
    const g=new T.BufferGeometry().setFromPoints(points),n=points.length
    g.setAttribute('skinIndex',new T.BufferAttribute(new Uint8Array(4*n),4))
    g.setAttribute('skinWeight',new T.BufferAttribute(Float32Array.from({length:4*n},(_,i)=>i%4?0:1),4))
    const m=new T.SkinnedMesh(g,new T.MeshStandardMaterial())
    m.customDepthMaterial=new T.MeshDepthMaterial()
    m.bind(skeleton,new T.Matrix4())
    return m
  }
  const hair=mesh(still),bow=mesh(crown),lay=lying({bones:{Head}},hair,bow)
  return {
    step(time,seat,head){Head.matrixWorld.copy(head);return lay(time,seat)},
    now:()=>still.map((_,i)=>hair.getVertexPosition(i,V())),
    // 整个跟着头走时该在哪。
    stiff:()=>still.map(p=>p.clone().applyMatrix4(Head.matrixWorld))
  }
}
const farthest=(a,b)=>max(...a.map((p,i)=>p.distanceTo(b[i])))
const bed={site:'bed'}
/** 躺下、看平板、睡着翻身、起身时座位说的几件事，和 life/bed.mjs 给的一样。 */
const seatOf=({name,t})=>name==='leave'?{cover:{pass:0,view:0},support:bed,moment:12,rising:t}:turns.includes(name)?{cover:{pass:turns.indexOf(name)+1,t,view:0},support:bed,moment:99}:{cover:{pass:0,view:+(name==='view')},support:bed,moment:t}
/** 照 plan 一段一段放：[哪一趟, 从第几秒, 放几秒]。换趟时头半秒里从刚才的地方走到新的一趟。 */
function play(her,plan,hz,visit){
  let time=0,last
  for(const [name,from,long] of plan){
    const old=last
    for(let i=0;i<long*hz;i++,time+=1/hz){
      const t=from+i/hz,head=path(name,t),u=old?T.MathUtils.smoothstep(i/hz,0,.5):1
      if(u<1)head.elements.forEach((x,k)=>{head.elements[k]=old.elements[k]+(x-old.elements[k])*u})
      const held=her.step(time,seatOf({name,t}),head)
      visit(time,{name,t,held})
      last=head
    }
  }
}

test('格子：每一点十六份加起来是一；整片一起挪、整片往外推，每一点都照样挪',()=>{
  const at=new Int32Array(16),share=new Float64Array(16),moves=new Float32Array(9*count),to=[0,0,0]
  for(let k=0;k<count;k++)moves.set([.3,-.2,.1,0,0,0,0,0,0],9*k)
  for(const p of still){
    between(p.x,p.y,p.z,at,share)
    assert.ok(Math.abs(share.reduce((a,b)=>a+b)-1)<1e-9&&share.every(x=>x>=0)&&at.every(k=>k>=0&&k<count))
    read(p.x,p.y,p.z,middle,moves,to)
    assert.ok(Math.hypot(to[0]-.3,to[1]+.2,to[2]-.1)<1e-6)
  }
  // 往里、往外各拉开一格挪多少分开记，中间那一层不动。
  for(let k=0;k<count;k++)moves.set([0,0,0,0,1,0,0,0,2],9*k)
  const flat=new Float32Array(count).fill(1.2)
  for(const [out,want] of [[-.1,[0,-.1,0]],[0,[0,0,0]],[.1,[0,0,.2]]]){
    read(...spot(9.4,8.3,1.2+out),flat,moves,to)
    assert.ok(Math.hypot(to[0]-want[0],to[1]-want[1],to[2]-want[2])<1e-6,out+' '+to)
  }
  // 只挪一个结点，两格以外的都不动。
  moves.fill(0).set([1,0,0],9*(10+across*9))
  read(...spot(10,9,1.2),flat,moves,to);assert.ok(to[0]>.4)
  for(const [i,j] of [[7.9,9],[12.1,9],[10,6.9],[10,11.1]]){read(...spot(i,j,1.2),flat,moves,to);assert.equal(to[0],0)}
})
test('存着的几趟和现在的动作对得上，够放到躺稳、翻完、站起来',()=>{
  assert.deepEqual(Object.keys(reels).sort(),['enter','view','leave',...turns].sort())
  for(const name of turns)assert.ok(lasts(name)>=passes[name].long,name)
  assert.ok(lasts('enter')>=whole(bedVisit)&&lasts('view')>=whole(bedView))
  // 倒着走到两脚站稳，相当于正常起床的第几秒。
  assert.ok(lasts('leave')>=bedVisit.upright(bedVisit.landings.at(-1)))
  assert.ok(lasts('leave')>=bedView.upright(bedView.landings.at(-1)))
})
test('每一趟从头到尾，头顶都正好跟着头走',()=>{
  const her=enter()
  for(const [name,[,n,from]] of Object.entries(reels)){
    let off=0,moved=0
    for(let i=0;i<2*n-2;i++){
      const t=from+i/2/fps
      // 每次把时间往回拨，当场就接，看的就是存着的那一格。
      her.step(-i,seatOf({name,t}),headAt(name,t))
      const now=her.now(),stiff=her.stiff()
      off=max(off,farthest(now.slice(0,crown.length),stiff));moved=max(moved,farthest(now,stiff))
    }
    console.log(name,'头顶离开头 mm',(off*1000).toFixed(2),'别处最多挪开 mm',(moved*1000).toFixed(0))
    assert.ok(off<.001,name+' 头顶的头发离开了头')
    assert.ok(moved>.1,name+' 头发没有弯')
  }
})
// 相邻两帧里走得最远的一点走了多少，和上一帧比又忽然快了多少，都换成一秒走多少米。
function pace(plan,hz=60){
  const her=enter();let before,step,fast=0,jerk=0,when,states=[]
  play(her,plan,hz,(time,{name,t,held})=>{
    const now=her.now(),went=before&&now.map((p,i)=>p.distanceTo(before[i])*hz)
    if(went){
      const v=max(...went),j=step?max(...went.map((x,i)=>Math.abs(x-step[i]))):0
      fast=max(fast,v);if(j>jerk){jerk=j;when=name+' '+t.toFixed(2)}
    }
    before=now;step=went;states.push([name,t,held])
  })
  return {her,fast,jerk,when,states,now:before}
}
const night=[['enter',.2,16.5],...turns.map(name=>[name,0,passes[name].long+1]),['leave',0,lasts('leave')+1]]
test('坐下、躺下、翻四次身、起床，头发一路连着，站起来以后还给弹簧骨',()=>{
  const {her,fast,jerk,when,states}=pace(night)
  console.log('最快 m/s',fast.toFixed(2),'一帧里最多快了 m/s',jerk.toFixed(2),'在',when)
  // 刚开始放和放完以前都不归这里管，中间一直归这里管。
  const held=states.map(([,,held])=>held),first=held.indexOf(true),last=held.lastIndexOf(true)
  assert.ok(first>0&&!held.slice(0,first).some(Boolean)&&held.slice(first,last+1).every(Boolean)&&!held.at(-1))
  assert.ok(farthest(her.now(),her.stiff())<1e-6)
  assert.ok(fast<3&&jerk<.8,'头发跳了一下')
})
for(const [name,plan] of Object.entries({
  刚坐下:[['enter',.2,4],['leave',bedVisit.upright(4.2),3]],
  拢头发:[['enter',.2,9],['leave',bedVisit.upright(9.2),8]],
  往后靠:[['enter',.2,11],['leave',bedVisit.upright(11.2),8]],
  翻身:[['enter',12,4],['curl',0,2],['leave',0,4]],
  看平板:[['view',.2,14],['leave',0,4]]
}))test(name+'时叫她起来，头发接得上',()=>{
  const {fast,jerk,when}=pace(plan)
  console.log(name,'最快 m/s',fast.toFixed(2),'一帧里最多快了 m/s',jerk.toFixed(2),'在',when)
  assert.ok(fast<3&&jerk<1.2,'头发跳了一下')
})
test('时钟倒回去、跳过一大段，当场就换成那一刻的样子',()=>{
  const her=enter(),fresh=enter()
  play(her,[['enter',.2,12]],30,()=>{})
  for(const [time,seat] of [[-5,{name:'enter',t:7}],[-4.98,{name:'enter',t:7.02}],[-20,{name:'flop',t:2}]]){
    her.step(time,seatOf(seat),headAt(seat.name,seat.t))
  }
  fresh.step(0,seatOf({name:'flop',t:2}),headAt('flop',2))
  assert.ok(farthest(her.now(),fresh.now())<1e-6)
})
test('没上床、坐在别处、还没坐下就叫她走的，一点不改',()=>{
  const her=enter(),head=headAt('enter',5)
  for(const [i,seat] of [undefined,{},{cover:{pass:0},support:{site:'window'},moment:6},{support:bed,moment:6},{cover:{pass:0},support:bed,moment:.5},{cover:{pass:0},support:bed,moment:2,rising:lasts('leave')}].entries()){
    assert.equal(her.step(i,seat,head),false)
    assert.ok(farthest(her.now(),her.stiff())<1e-6)
  }
})
