// 她怎么上床、上飘窗：先脱鞋，空鞋留在地上，起身再穿回去。床垫和枕头是软的，躺稳了身子贴着床单。
// 用真实的骨架、衣服和家具，从走到边上一直量到站起来。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {dressBed}=await import('../motion/studio/linens.mjs')
const {surface}=await import('../motion/life/readproof/mesh.mjs')
const {gaps}=await import('./probe.mjs')
const {bedVisit}=await import('../motion/life/bed.mjs')
const {whole}=await import('../motion/life/rest.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60,things={tablet:'desk',phone:'pocket'},sides=['L','R'],mm=x=>(1000*x).toFixed(1)

async function enter(site,leave){
  const spot=layout.spots[site],model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),skins=[],gesture={name:site,at:0,hold:true,variant:'read'}
  const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start:spot},floorY,planWalk,painting:false})
  let frame=0
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  return {actor,at:name=>actor.root.getObjectByName(name).getWorldPosition(V()),
    pick:pattern=>skins.filter(o=>pattern.test(o.name)),
    step(){
      const time=frame++/hz,going=time>=leave
      if(going)gesture.until??=time
      const state=actor.update({time,things,target:going?null:spot,gesture:time>leave+.42?null:gesture})
      actor.root.updateMatrixWorld(true)
      return {time,state}
    }}
}

for(const [site,label,leave] of [['window','飘窗',9],['bed','床',12]])test('上'+label+'前先脱鞋，空鞋留在地上不动，起身再穿回去',async()=>{
  const her=await enter(site,leave),shoes=sides.map((_,k)=>her.pick(k?/^28__|^皮鞋_/:/^29__/)),socks=sides.map((_,k)=>her.pick(k?/^20·袜脚/:/^32·袜脚/)[0])
  const leather=her.pick(/^(28|29)__/),left=[null,null],before=[null,null],off=[0,0],on=[0,0],far=[0,0]
  let fastest=0,slid=0,sole=0,lifted=null
  for(let i=0;i<=(leave+13)*hz;i++){
    const {time,state}=her.step()
    for(const mesh of [...leather,...shoes.flat()])assert.ok(mesh.visible,time.toFixed(2)+' 秒鞋不见了')
    sides.forEach((side,k)=>{
      const shoe=her.at('Shoe'+side),gap=shoe.distanceTo(her.at('Foot'+side)),worn=gap<1e-4
      // 脚从鞋里出来，看得见的是穿着白袜子的脚，穿回去就收起来。
      if(gap>.001)assert.ok(socks[k].visible,time.toFixed(2)+' 秒脚不见了')
      if(on[k]&&time>on[k]+.1)assert.ok(!socks[k].visible,time.toFixed(2)+' 秒鞋穿好了袜脚还在')
      if(!worn&&!off[k])off[k]=time
      if(worn&&off[k]&&!on[k])on[k]=time
      // 鞋从脚上下来、又套回脚上，都不会跳。
      if(before[k]&&!state.moving&&(gap>1e-4||on[k]===time))fastest=Math.max(fastest,shoe.distanceTo(before[k])*hz)
      before[k]=shoe
      if(gap>.15){
        left[k]??=shoe
        slid=Math.max(slid,shoe.distanceTo(left[k]))
      }
      far[k]=Math.max(far[k],gap)
    })
    // 两只脚都上去以后，鞋还端端正正踩在地上。
    if(!lifted&&far.every(x=>x>.25)){
      lifted=time
      for(const mesh of leather){
        let low=Infinity
        const p=V()
        mesh.skeleton.update()
        for(let j=0;j<mesh.geometry.attributes.position.count;j++){mesh.getVertexPosition(j,p).applyMatrix4(mesh.matrixWorld);low=Math.min(low,p.y-floorY(p.x,p.z))}
        sole=Math.max(sole,Math.abs(low))
      }
    }
  }
  console.log(label,'几秒脱下左右鞋',off.map(x=>x.toFixed(1)).join('/'),'几秒穿回',on.map(x=>x.toFixed(1)).join('/'),'脚离鞋最远 mm',far.map(mm).join('/'),'鞋自己挪动 mm',mm(slid),'鞋底离地 mm',mm(sole),'鞋最快 m/s',fastest.toFixed(2))
  assert.ok(off.every(x=>x>0)&&on.every((x,k)=>x>leave&&x>off[k]),'没有脱下来又穿回去')
  assert.ok(lifted&&far.every(x=>x>.25),'脚没有离开鞋')
  assert.ok(slid<.001,'鞋自己在地上滑')
  assert.ok(sole<.004,'鞋没有踩在地上')
  assert.ok(fastest<1,'鞋跳了一下')
})

test('床垫、枕头是软的：坐下去陷进去再颠一下，头慢慢枕进枕头，起身后都鼓回来；躺稳了身子贴着床单',async()=>{
  const {scene:bed}=await glb(new URL('../studio/models/bed.glb',import.meta.url)),asleep=whole(bedVisit),leave=asleep+1.7,[x,,z]=layout.contact.bed.pillow
  bed.updateMatrixWorld(true)
  const dress=dressBed({parts:{bed},layout,register(){}}),her=await enter('bed',leave),part=name=>bed.getObjectByName('bed_'+name)
  dress({pose:null})
  // 布面上离 (x,z) 最近的那个点此刻多高。
  const probe=(name,x,z)=>{
    const m=part(name),p=m.geometry.attributes.position,v=V()
    let best=0,near=Infinity
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld)
      const d=Math.hypot(v.x-x,v.z-z)-.2*v.y
      if(d<near){near=d;best=i}
    }
    return ()=>v.fromBufferAttribute(p,best).applyMatrix4(m.matrixWorld).y
  }
  // 头陷得最深的是后脑勺底下，在枕头中间偏床头一点。
  const spots={床沿:probe('FittedSheet',1.50,z+.49),枕头:probe('PillowFace',x-.04,z-.11)},free=Object.fromEntries(Object.entries(spots).map(([k,y])=>[k,y()]))
  const deep={床沿:[],枕头:[]},apart={}
  for(let i=0;i<=(leave+12)*hz;i++){
    const {time,state}=her.step()
    dress({pose:state})
    for(const k in spots)deep[k].push(free[k]-spots[k]())
    if(Math.abs(time-asleep-1.2)<.5/hz){
      // 躺稳了：每处身子朝下最低的那些点，离正下方的床单多远。
      const cloth=['FittedSheet','PillowFace'].map(k=>surface(part(k),k))
      const zone=(name,pattern,bone,near)=>{
        const all=gaps(her.pick(pattern),her.at(bone),near,cloth)
        assert.ok(all.length>12,name+'只量到 '+all.length+' 处')
        apart[name]=[all[0],all[Math.floor(all.length*.2)]]
      }
      zone('肩',/^(25|33|34|19|21)__/,'ClavicleL',.12);zone('肩右',/^(25|33|34|19|21)__/,'ClavicleR',.12)
      zone('胯',/^1[02]__/,'Hips',.10);zone('左脚跟',/^32·袜脚/,'FootL',.09);zone('右脚跟',/^20·袜脚/,'FootR',.09)
    }
  }
  const quick=list=>Math.max(...list.map((x,i)=>i?Math.abs(x-list[i-1]):0)),top=(k,a,b)=>Math.max(...deep[k].slice(a*hz,b*hz)),last=k=>Math.max(...deep[k].slice(-hz).map(Math.abs))
  const settled=deep.床沿[Math.round(5.1*hz)],first=deep.枕头.findIndex(x=>x>.005),full=deep.枕头.findIndex(x=>x>.95*top('枕头',0,leave))
  console.log('坐下时床沿最深、坐稳后 mm',mm(top('床沿',3,5)),mm(settled),'枕头最深 mm',mm(top('枕头',0,leave)),'几秒陷到底',((full-first)/hz).toFixed(2),'一帧最多动 mm',mm(quick(deep.床沿)),mm(quick(deep.枕头)),
    '身子离床单最近、两成处 mm',Object.entries(apart).map(([k,g])=>k+' '+g.map(mm).join('/')).join(' '))
  assert.ok(top('床沿',3,5)>.045,'坐下去床沿没有陷')
  assert.ok(top('床沿',3,5)>settled+.002,'坐下去没有颠一下')
  assert.ok(top('枕头',0,leave)>.12,'头没有陷进枕头')
  assert.ok((full-first)/hz>.3,'枕头一下子凹下去')
  assert.ok(quick(deep.床沿)<.015&&quick(deep.枕头)<.015,'布面跳了一下')
  assert.ok(last('床沿')<.001&&last('枕头')<.001,'人走了坑还在')
  for(const [name,[low,most]] of Object.entries(apart)){
    assert.ok(low>-.012,name+'陷进床单里了')
    assert.ok(low<.012&&most<.03,name+'悬在床单上面')
  }
})

test('坐下、拱起膝盖、往后靠的时候衣服不破：腰带待在腰上，肩带跟着胸口；两边袖窿补上了，抬起胳膊也看不进衣服里头',async()=>{
  const most={}
  let her
  for(const [site,until] of [['window',9],['bed',whole(bedVisit)+1]]){
    her=await enter(site,Infinity)
    const [apron]=her.pick(/^06__/),at=apron.geometry.attributes.position,upper=[],p=V(),q=V()
    for(let i=0;i<at.count;i+=3)if(at.getY(i)>-.62&&at.getZ(i)>.45)upper.push(i)
    most[site]=0
    for(let i=0;i<=until*hz;i++){
      her.step()
      if(i%6)continue
      apron.skeleton.update()
      // 腰带往上没有别的来碰它，就该待在骨架把它带到的地方。裙摆怎么垂、怎么托在膝盖上，都不该动到它。
      for(const k of upper)most[site]=Math.max(most[site],.2*apron.getVertexPosition(k,p).distanceTo(T.SkinnedMesh.prototype.getVertexPosition.call(apron,k,q)))
    }
  }
  console.log('腰带、肩带被裙摆带着多挪 mm',Object.values(most).map(mm).join('/'))
  assert.ok(Object.values(most).every(d=>d<.001),'腰带或肩带跟着裙摆跑了')
  const ray=new T.Raycaster()
  for(const [side,pattern] of [[1,/^33__/],[-1,/^34__/]]){
    const cloth=new T.Mesh(her.pick(pattern)[0].geometry,new T.MeshBasicMaterial({side:T.DoubleSide}))
    for(let k=0;k<36;k++){
      const a=k*Math.PI/6,r=.1*Math.floor(k/12)
      ray.set(V(side,-.02+r*Math.sin(a),.46+r*Math.cos(a)),V(-side,0,0))
      assert.ok(Math.abs(ray.intersectObject(cloth)[0]?.point.x)>.5,'袖窿有洞')
    }
  }
})
