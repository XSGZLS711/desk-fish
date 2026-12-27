// 房间里那张脸用真的模型量：网格上几个针眼大的破洞补上了没有，屋里的光和挂件的眉眼接在同一份着色程序上对不对得上。
// 再让她真的招手、掏手机、坐到飘窗上看书、上床睡觉再叫醒，看做到哪一下脸上变成什么样、有没有忽然跳一下。
// 眉毛、嘴、眼皮本身怎么画，在 apps/widget/test/desktop3d-face.test.mjs 里查。着色程序只核对接得上，真正编译要开窗口。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {aside}=await import('@desk/desktop3d/gaze.mjs')
const {fitFace}=await import('../portrait/face.mjs')
const {paint}=await import('../living-light.mjs')
const {bedVisit}=await import('../motion/life/bed.mjs')
const {hairline}=await import('../portrait/cheek.mjs')
const {abs,cos,hypot,max,min,sin}=Math,hz=60
const pick=(root,pattern)=>{let found;root.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))found=o});return found}

// 网格上的洞：只有一个三角挨着的边首尾相连，围成一圈。返回每一圈的中心和大小，单位和模型一样。
function holes({attributes:{position:p},index:{array:I}}) {
  const seen=new Map(),spot=[],same=[],sides=new Map(),next=new Map(),done=new Set(),out=[]
  for(let i=0;i<p.count;i++) {
    const at=[p.getX(i),p.getY(i),p.getZ(i)],key=at.map(v=>v.toFixed(5)).join()
    if(!seen.has(key)){seen.set(key,spot.length);spot.push(at)}
    same.push(seen.get(key))
  }
  for(let t=0;t<I.length;t+=3) {
    const [a,b,c]=[0,1,2].map(k=>same[I[t+k]])
    if(a!==b&&b!==c&&c!==a)for(const [u,v] of [[a,b],[b,c],[c,a]]){const key=min(u,v)+'/'+max(u,v);sides.set(key,(sides.get(key)??0)+1)}
  }
  for(const [key,n] of sides)if(n===1) {
    const [a,b]=key.split('/').map(Number)
    for(const [u,v] of [[a,b],[b,a]])next.set(u,[...next.get(u)??[],v])
  }
  for(const from of next.keys()) {
    if(done.has(from))continue
    const todo=[from],rim=[]
    done.add(from)
    while(todo.length){const a=todo.pop();rim.push(spot[a]);for(const b of next.get(a))if(!done.has(b)){done.add(b);todo.push(b)}}
    const [low,high]=[min,max].map(f=>[0,1,2].map(k=>f(...rim.map(q=>q[k]))))
    out.push({size:hypot(...high.map((v,k)=>v-low[k])),x:(low[0]+high[0])/2,y:(low[1]+high[1])/2})
  }
  return out
}
test('脸上眼角后面和眉心的六个针眼补上了，眼睛和发际线那几道本来的边没有动',async()=>{
  const {scene}=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),face=pick(scene,/^09__/),was=holes(face.geometry)
  // 抹平额头时，发际线底下会挤出几道看不见的细缝，不算。
  const pins=list=>list.filter(q=>q.size<.2&&q.y<1.2)
  assert.equal(pins(was).length,6)
  fitFace({root:scene,bones:{Head:scene.getObjectByName('Head')},expression(){}})
  const now=holes(face.geometry)
  assert.deepEqual(pins(now),[])
  const big=list=>list.filter(q=>q.size>.4).map(q=>q.size.toFixed(2)).sort()
  assert.deepEqual(big(now),big(was))
})

// 鬓角贴着右脸颊的那一条，模型底下没有皮肤，站着时头发挡住，躺下时鬓角搭到枕头上才露出来，见 portrait/cheek.mjs。
test('右脸颊上鬓角底下的豁口补上了，从外面哪个方向看都不会看穿；站着时补的这块全藏在头发里',async()=>{
  const {scene}=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),ray=new T.Raycaster(),middle=new T.Vector3(0,1,.4),towards=new T.Vector3()
  const solid=pattern=>{const all=[];scene.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))all.push(new T.Mesh(o.geometry,new T.MeshBasicMaterial({side:T.DoubleSide})))});return all}
  // 从腮边到耳朵底下，每隔两度往头里面看，第一眼碰到的东西离头中间多远。看穿过去的，碰到的是另外半边脸，在中间的那一头，是负数。眼眶本来就是空的，不看。
  const views=[]
  for(let turn=24;turn<=44;turn+=2)for(let lift=-26;lift<=-14;lift+=2)if(turn+lift<30)views.push([turn,lift].map(T.MathUtils.degToRad))
  const outside=(meshes,[turn,lift])=>{
    towards.set(-cos(lift)*cos(turn),sin(lift),cos(lift)*sin(turn))
    ray.set(towards.clone().multiplyScalar(4).add(middle),towards.clone().negate())
    return 4-(ray.intersectObjects(meshes)[0]?.distance??9)
  }
  const holes=()=>views.filter(view=>outside(solid(/^09__|^右脸颊/),view)<.5).length,was=holes()
  fitFace({root:scene,bones:{Head:scene.getObjectByName('Head')},expression(){}})
  console.log('往右脸颊看了',views.length,'个方向，原来看得穿的',was,'补上以后',holes())
  assert.ok(was>20)
  assert.equal(holes(),0)
  // 头发的影子也落在补的皮肤上，不然比旁边的脸亮，边上露出一道印子。
  const added=pick(scene,/^右脸颊/)
  assert.ok(added.receiveShadow&&added.castShadow)
  // 发际画在皮肤上。从她右边正侧面看过去，往上往下四毫米都还是皮肤，补的那块参差的边露不出来。
  const skin=solid(/^09__|^右脸颊/),sideways=new T.Vector3(1,0,0)
  for(let z=.62;z<.86;z+=.02)for(const over of [-.02,.02]){
    ray.set(new T.Vector3(-4,hairline.base+hairline.slope*z+over,z),sideways)
    assert.ok(ray.intersectObjects(skin)[0]?.distance<3.6,'发际旁边没有皮肤，z '+z.toFixed(2))
  }
  const hair=solid(/^(03|07|15|27)__/),patch=solid(/^右脸颊/),bare=solid(/^09__/)
  for(const view of views)if(outside(patch,view)>outside(bare,view)+.01)assert.ok(outside(hair,view)>outside(patch,view),'站着时补的皮肤露在头发外面')
})

// 左边裂着的是一条细缝，两边的皮肤在缝里往外翻，鬓角的尖压在上面。
test('左脸颊上鬓角尖底下的细缝补平了，往那里看第一眼都是朝外的皮肤，补的这块和旁边的脸一样高',async()=>{
  const {scene}=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),ray=new T.Raycaster(),middle=new T.Vector3(0,1,.4),towards=new T.Vector3(),views=[]
  for(let turn=21;turn<=51;turn+=1.5)for(let lift=-26;lift<=-20;lift+=1.5)if(turn+2*lift<6)views.push([turn,lift].map(T.MathUtils.degToRad))
  const first=(pattern,[turn,lift])=>{
    const meshes=[]
    scene.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))meshes.push(new T.Mesh(o.geometry,new T.MeshBasicMaterial({side:T.DoubleSide})))})
    towards.set(cos(lift)*cos(turn),sin(lift),cos(lift)*sin(turn))
    ray.set(towards.clone().multiplyScalar(4).add(middle),towards.clone().negate())
    return ray.intersectObjects(meshes)[0]
  }
  const smooth=view=>first(/^09__|^左脸颊/,view)?.face.normal.dot(towards)>.5,was=views.filter(smooth).length
  fitFace({root:scene,bones:{Head:scene.getObjectByName('Head')},expression(){}})
  console.log('往左脸颊看了',views.length,'个方向，原来碰到朝外的皮肤的',was,'补上以后',views.filter(smooth).length)
  assert.ok(was<.6*views.length)
  assert.ok(views.every(smooth))
  // 底下还有皮肤的地方，补的这块最多高出两毫米。
  for(const view of views) {
    const [patch,skin]=[/^左脸颊/,/^09__/].map(pattern=>first(pattern,view)?.distance??0)
    if(patch&&skin&&skin<4)assert.ok(skin-patch<.01,'补的皮肤鼓起来一块')
  }
})

// 站在屋里的她。每走一帧，返回这一帧脸上画的各样，shutL、shutR 是左右眼皮合了几成。
async function enter({start=layout.start,camera={x:.9,y:.75,z:2.6}}={}) {
  const scene=new T.Scene(),handset=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
  const actor=createMotion({scene,model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts:{},layout:{...layout,start},floorY,planWalk,painting:false,
    social:(rig,pack)=>createSocial({rig,phone:handset.clone(),pack})})
  const compile=(pattern,{uniforms,vertexShader,fragmentShader})=>{
    const shader={uniforms:{...uniforms},vertexShader,fragmentShader}
    pick(actor.root,pattern).material.onBeforeCompile(shader)
    return shader
  }
  const skin=compile(/^09__/,T.ShaderLib.physical),iris=compile(/^36__/,T.ShaderLib.basic),order={target:null,gesture:null,poke:null,things:{tablet:'desk',phone:'pocket'}}
  const {brows}=actor.root.getObjectByName('眉毛').material.uniforms,lids=['左','右'].map(side=>pick(actor.root,new RegExp('^上眼睑.*'+side)))
  let frame=0
  const her={scene,actor,skin,iris,order,time:0,state:null,
    step(){
      her.time=++frame/hz
      her.state=actor.update({time:her.time,cameraPosition:camera,...order})
      const {lipSize,lipShape,flush,delight}=skin.uniforms,{look,gaze,pupil,shine}=iris.uniforms
      const [half,lift,open,round]=lipSize.value.toArray(),[cat,wave,skew,side]=lipShape.value.toArray(),[browL,browR,knitL,knitR]=brows.value.toArray()
      const [shutL,shutR]=lids.map(o=>o.morphTargetInfluences[o.morphTargetDictionary['闭眼']])
      // 镜头在她脸的哪一边，眼珠该往旁边挪多少才对着它。
      const head=actor.root.getObjectByName('Head'),{x,z}=head.getWorldPosition(new T.Vector3()),ahead=new T.Vector3(0,0,1).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()))
      const turn=Math.atan2(camera.x-x,camera.z-z)-Math.atan2(ahead.x,ahead.z),toYou=aside(Math.atan2(sin(turn),cos(turn)))
      return {time:her.time,half,lift,open,round,cat,wave,skew,side,browL,browR,knitL,knitR,lookX:look.value.x,lookY:look.value.y,eyes:look.value.x+gaze.value,toYou,flush:flush.value,pupil:pupil.value,shine:shine.value,
        joy:delight.value,shutL,shutR}
    },
    run(seconds){return Array.from({length:Math.round(seconds*hz)},her.step)},
  }
  return her
}
const during=(frames,from,to)=>frames.filter(f=>f.time>=from&&f.time<=to)
const most=(frames,key)=>max(...frames.map(f=>f[key]))
// 画嘴的方格、额头和眼眶放得下多少，就到多少为止。和挂件是同一个限度。
function fits(f,said) {
  assert.ok(f.half>=6&&f.half+abs(f.side)<60&&abs(f.lift)+abs(f.skew)+f.open<60,`${said} 嘴 ${f.half.toFixed(0)} ${f.lift.toFixed(0)} ${f.open.toFixed(0)}`)
  assert.ok([f.browL,f.browR].every(v=>v>-25&&v<45)&&max(abs(f.knitL),abs(f.knitR))<1.6,`${said} 眉毛 ${f.browL.toFixed(0)} ${f.browR.toFixed(0)}`)
  assert.ok(f.pupil>.7&&f.pupil<1.3&&f.shine>.7&&f.shine<1.6&&f.flush>=0&&f.flush<=1,said)
}
// 一帧最多变多少。眼皮六十分之一秒合上三成多，已经是眨眼的快慢。
const steps={half:4,lift:5,open:9,round:.45,cat:2,wave:.6,skew:2,side:2,browL:4,browR:4,knitL:.4,knitR:.4,lookX:16,lookY:10,joy:.34,shutL:.42,shutR:.42,flush:.03,pupil:.05,shine:.06}
function smooth(frames,said) {
  frames.forEach((f,i)=>{
    fits(f,said+' 第 '+f.time.toFixed(2)+' 秒')
    if(i)for(const key in steps)assert.ok(abs(f[key]-frames[i-1][key])<=steps[key],`${said} 第 ${f.time.toFixed(2)} 秒 ${key} 从 ${frames[i-1][key].toFixed(2)} 跳到 ${f[key].toFixed(2)}`)
  })
}

test('挂件的眉眼和屋里的光接在同一份着色程序上：用到的量都给了，每个只声明一次，括号配得上',async()=>{
  const {skin,iris}=await enter()
  for(const [{uniforms,fragmentShader,vertexShader},uses,known] of [[skin,['lipSize','flush','delight','fringe'],T.ShaderLib.physical],[iris,['look','pupil','shine'],T.ShaderLib.basic]]) {
    const declared=[...fragmentShader.matchAll(/^\s*uniform (?:float|vec[234]|sampler2D) (\w+);/gm)].map(([,name])=>name).filter(name=>!(name in known.uniforms))
    assert.equal(new Set(declared).size,declared.length)
    for(const name of declared)assert.ok(uniforms[name]?.value!==undefined,name)
    for(const name of uses)assert.ok(declared.includes(name)&&fragmentShader.split(name).length>2,name+' 没有用上')
    for(const text of [fragmentShader,vertexShader])for(const [a,b] of ['()','{}'])assert.equal(text.split(a).length,text.split(b).length)
  }
  // 进了屋，影子照屋里的光算，挂件自己那份固定的窗光没有混进来，不会算两遍。
  const times=(text,name)=>text.split(name).length-1,lit={...skin}
  paint(lit,'face')
  for(const name of ['faceLight(','faceInk('])assert.deepEqual([skin,lit].map(({fragmentShader})=>times(fragmentShader,name)),[1,2],name+' 该是写一次、用一次')
})

test('脸上的影子跟着灯走：左边的灯亮就从左边来，换成右边的就慢慢挪过去；在窗前来回走、转身，也不会一下跳到另一边',async()=>{
  const her=await enter(),{lamp}=her.skin.uniforms,head=her.actor.root.getObjectByName('Head'),turn=new T.Quaternion(),was=new T.Vector3()
  // 灯在她的哪一边：x 往她的左手边，z 往她正前方。
  const side=()=>lamp.value.clone().applyQuaternion(head.getWorldQuaternion(turn).invert())
  const beside=x=>{
    const light=new T.PointLight(0xffffff,2,4,1.8)
    light.position.copy(head.localToWorld(new T.Vector3(x,.8,4)))
    her.scene.add(light)
    light.updateMatrixWorld()
    return light
  }
  let fastest=0
  const run=seconds=>{for(let n=0;n<seconds*hz;n++){was.copy(lamp.value);her.step();fastest=max(fastest,lamp.value.angleTo(was))}}
  her.run(1)
  const left=beside(4),right=beside(-4)
  right.visible=false
  run(1)
  assert.ok(side().x>.5&&side().z>.3,'左边的灯没有照过来')
  left.visible=false;right.visible=true
  run(1)
  assert.ok(side().x<-.5,'没有换到右边')
  right.visible=false
  // 窗外的太阳，和屋里顶上的一点光。
  const sun=new T.DirectionalLight(0xffffff,4.2),sky=new T.HemisphereLight(0xffffff,0xffffff,.66)
  sun.position.set(-3,3,-4)
  her.scene.add(sun,sky,sun.target)
  her.scene.updateMatrixWorld(true)
  for(const [x,z] of [[-.95,-.35],[.75,.55],[-.85,1.35],[.5,.45]]){her.order.target={x,z};run(4)}
  assert.ok(fastest<T.MathUtils.degToRad(15),`一帧转了 ${T.MathUtils.radToDeg(fastest).toFixed(1)} 度`)
  console.log('换灯、走动时光的方向一帧最多转',T.MathUtils.radToDeg(fastest).toFixed(1),'度')
})

test('招手时看着你笑，笑得眼睛弯起来；掏出手机收到回复先一愣再笑；整段没有一样忽然跳一下',async()=>{
  const her=await enter(),still=her.run(2)
  her.order.gesture={name:'wave',at:her.time}
  const hello=her.time,wave=her.run(3.4)
  her.order.gesture=null
  const laugh=during(wave,hello+1.35,hello+1.75)
  assert.ok(most(laugh,'joy')>.9&&laugh.some(f=>f.shutL>.97&&f.shutR>.97)&&most(laugh,'open')>18,'没有笑弯眼')
  assert.ok(most(wave,'open')>2*most(still,'open')&&most(wave,'browL')>most(still,'browL')+3)
  // 头转过来多少都一样，眼珠对着镜头。
  const met=during(wave,hello+.5,hello+2.6)
  assert.ok(met.every(f=>abs(f.eyes-f.toYou)<3.5)&&met.some(f=>abs(f.eyes-f.lookX-f.toYou)>4),'没有看着你')
  const pause=her.run(.6)
  her.order.things.phone='hand'
  her.order.gesture={name:'device',at:her.time,job:{site:'device',activity:'reply',command:{activity:'reply',id:1}}}
  const begin=her.time
  let frames=[]
  while(!(her.state.told?.action?.activity==='reply'&&her.state.told.action.t>4.6)&&her.time<begin+12)frames.push(her.step())
  assert.ok(her.state.told?.action?.t>4.6,'没有拿出手机来看')
  const zero=her.time-her.state.told.action.t
  assert.ok(most(during(frames,zero+2.5,zero+3.6),'open')>20&&most(during(frames,zero+3,zero+3.6),'joy')>.8,'收到回复没有笑出来')
  assert.ok(most(during(frames,zero+1,zero+2.1),'open')<8,'还没收到就先笑了')
  // 正看着手机时戳她一下：先一惊，再压着眉头瞪你。
  her.order.poke={at:her.time}
  const jab=her.time,sulk=her.run(2.4)
  assert.ok(most(during(sulk,jab,jab+.4),'round')>.5&&most(during(sulk,jab+.5,jab+1.1),'knitL')>.4)
  smooth([...still,...wave,...pause,...frames,...sulk],'站着')
})

test('戳她一下：缩一缩，瞪圆了眼张着嘴，再嘟嘴瞪你。隔几秒戳一回，瞪着的时候从来不眨眼',async()=>{
  const her=await enter(),frames=her.run(1)
  for(let n=0;n<6;n++){
    her.order.poke={at:her.time}
    const jab=her.time,after=her.run(3.1),gasp=during(after,jab+.32,jab+.42),glare=during(after,jab+.32,jab+1.2)
    frames.push(...after)
    assert.ok(gasp.every(f=>f.round>.65&&f.open>14),'第 '+(n+1)+' 回没有张圆了嘴')
    assert.ok(glare.every(f=>f.shutL<.2&&f.shutR<.2),'第 '+(n+1)+' 回瞪着瞪着眨眼了')
    assert.ok(most(during(after,jab+.8,jab+1.15),'lift')<-5&&most(during(after,jab+1.6,jab+2),'lift')>7)
  }
  smooth(frames,'戳了几回')
})

test('坐在飘窗上看书：抬头听见动静嘴圆起来，再朝屋里的你笑。这时戳她，嘴跟着这一下走。半路叫她起来，表情也是慢慢换的',async()=>{
  const her=await enter({start:layout.spots.window}),frames=[]
  her.order.gesture={name:'window',at:0,hold:true}
  while(!(her.state?.phase==='read')&&her.time<12)frames.push(her.step())
  assert.equal(her.state.phase,'read','没有坐下来看书')
  const zero=her.time
  frames.push(...her.run(14))
  const look=during(frames,zero,zero+13)
  assert.ok(look.some(f=>f.round>.55&&f.open>8)&&look.some(f=>f.round<.1&&f.lift>9))
  assert.ok(new Set(look.map(f=>f.browL.toFixed(0))).size>6,'眉毛几乎没动')
  // 第二轮又听见动静，正圆着嘴时戳她一下：嘴归这一下管，先瘪起来，再笑开，不停在半圆的样子。
  frames.push(...her.run(1.6))
  assert.ok(frames.at(-1).round>.55)
  her.order.poke={at:her.time}
  const jab=her.time,sulk=her.run(2.2)
  frames.push(...sulk)
  assert.ok(most(during(sulk,jab+.7,jab+2.2),'round')<.1&&most(during(sulk,jab+.75,jab+1),'lift')<-4&&most(during(sulk,jab+1.5,jab+2.2),'lift')>8,'戳她时嘴没有放下手上的事')
  her.order.gesture.until=her.time
  her.order.target={x:0,z:.3}
  frames.push(...her.run(5))
  smooth(frames,'飘窗')
})

test('上床打哈欠时眼睛闭紧，睡着了抿着嘴笑，眼珠不动。叫醒她，先睁一只眼看看，再两只都睁开。整段没有一样忽然跳一下',async()=>{
  const her=await enter({start:layout.spots.bed}),frames=[]
  her.order.gesture={name:'bed',at:0,hold:true}
  while(her.state?.phase!=='sleep'&&her.time<20)frames.push(her.step())
  assert.equal(her.state.phase,'sleep','没有躺下睡着')
  assert.ok(frames.filter(f=>f.open>26).every(f=>f.shutL>.98&&f.shutR>.98)&&most(frames,'open')>26,'打哈欠时眼睛没有闭紧')
  // 躺稳了还睁着眼，把被子拉到胸口才闭上。
  frames.push(...her.run(3.8))
  const asleep=her.run(5)
  assert.ok(asleep.every(f=>f.shutL>.98&&f.shutR>.98&&abs(f.lookX)<.1&&abs(f.lookY)<.1)&&most(asleep,'cat')>4)
  her.order.gesture.until=her.time
  her.order.target={x:0,z:.2}
  const woken=her.time,wake=her.run(9),{leave}=bedVisit
  assert.ok(during(wake,woken+.44*leave,woken+.57*leave).every(f=>f.shutL>.95&&f.shutR<.75),'没有先睁一只眼')
  assert.ok(during(wake,woken+1.3,woken+2).some(f=>f.shutL<.15&&f.shutR<.15),'另一只眼没有跟着睁开')
  smooth([...frames,...asleep,...wake],'床上')
})
