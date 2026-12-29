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
const {holes}=await import('@desk/test/holes.mjs')
const {fitFace}=await import('../portrait/face.mjs')
const {paint}=await import('../living-light.mjs')
const {bedVisit}=await import('../motion/life/bed.mjs')
const {hairline}=await import('@desk/desktop3d/cheek.mjs')
const {abs,cos,hypot,max,min,sin}=Math,hz=60
const pick=(root,pattern)=>{let found;root.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))found=o});return found}

test('脸上眼角后面和眉心的六个针眼补上了，眼睛照视频开大了一点，发际线那几道本来的边没有动',async()=>{
  const {scene}=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),face=pick(scene,/^09__/),was=holes(face.geometry)
  // 抹平额头时，发际线底下会挤出几道看不见的细缝，不算。
  const pins=list=>list.filter(q=>q.size<.2&&q.y<1.2)
  assert.equal(pins(was).length,6)
  fitFace({root:scene,bones:{Head:scene.getObjectByName('Head')},expression(){}})
  const now=holes(face.geometry)
  assert.deepEqual(pins(now),[])
  const big=list=>list.filter(q=>q.size>.4).map(q=>q.size).sort((a,b)=>a-b),before=big(was),after=big(now)
  assert.equal(after.length,before.length)
  // 最小的和最大的是发际和脖子，中间两个是眼睛。
  const grown=after.map((size,k)=>size-before[k]),eyes=grown.splice(1,2)
  assert.equal(grown.length,2)
  assert.ok(grown.every(d=>abs(d)<.02),'发际或者脖子那道边变了 '+grown)
  assert.ok(eyes.every(d=>d>.04&&d<.14),'眼睛没有照视频开大 '+eyes)
})

// 从头里往外看，两度一格，正中这一格的皮肤比左右、上下两格的平均高出或者低下多少。far 说这个方向上皮肤离头心多远，眼眶里没有皮肤，不算。
function uneven(far,[turn,lift]){
  const step=T.MathUtils.degToRad(2),here=far([turn,lift])
  return max(...[[step,0],[0,step]].map(([a,b])=>{
    const [p,q]=[-1,1].map(n=>far([turn+n*a,lift+n*b]))
    return min(here,p,q)<.5?0:abs(p-2*here+q)
  }))
}

// 鬓角贴着右脸颊的那一条，模型底下没有皮肤，头发一让开就看得见，躺下时鬓角搭到枕头上更是全露出来，见 apps/widget/desktop3d/cheek.mjs。
test('右脸颊上鬓角底下的豁口补上了，从外面哪个方向看都不会看穿；补的这块接着脸圆过去，和脸是同一张皮',async()=>{
  const {scene}=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),ray=new T.Raycaster(),middle=new T.Vector3(0,1,.4),towards=new T.Vector3()
  const solid=pattern=>{const all=[];scene.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))all.push(new T.Mesh(o.geometry,new T.MeshBasicMaterial({side:T.DoubleSide})))});return all}
  // 从腮边到耳朵底下，每隔两度往头里面看，第一眼碰到的东西离头中间多远。看穿过去的，碰到的是另外半边脸，在中间的那一头，是负数。眼眶本来就是空的，不看。
  const views=[]
  for(let turn=24;turn<=44;turn+=2)for(let lift=-26;lift<=-14;lift+=2)if(turn+lift<28)views.push([turn,lift].map(T.MathUtils.degToRad))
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
  // 头发的影子也落在补的皮肤上，画法也和脸是同一份，不然比旁边的脸亮，边上露出一道印子。
  const added=pick(scene,/^右脸颊/)
  assert.ok(added.receiveShadow&&added.castShadow)
  assert.equal(added.material,pick(scene,/^09__/).material)
  const skin=solid(/^09__|^右脸颊/),hair=solid(/^(03|07|15|27)__/),sideways=new T.Vector3(1,0,0),from=new T.Vector3()
  const across=(meshes,y,z)=>{ray.set(from.set(-4,y,z),sideways);return ray.intersectObjects(meshes)[0]?.distance??Infinity}
  // 发际画在皮肤上。躺下时露出来的是耳朵前面这一截，从她右边正侧面看过去，往上往下四毫米都还是皮肤，补的那块参差的边露不出来。
  for(let z=.50;z<.60;z+=.02)for(const over of [-.02,.02])
    assert.ok(across(skin,hairline.base+hairline.slope*z+over,z)<3.6,'发际旁边没有皮肤，z '+z.toFixed(2))
  // 再往上到太阳穴，皮肤只接到头发底下，边都让头发盖着。
  for(let y=.84;y<1.10;y+=.02){
    let z=.5
    while(across(skin,y,z)>3.6)z+=.01
    for(const near of [z,z+.02])assert.ok(across(hair,y,near)<across(skin,y,near),'太阳穴上皮肤的边露在头发外面，高 '+y.toFixed(2))
  }
  const rough=max(...views.map(view=>uneven(v=>outside(skin,v),view)))
  assert.ok(rough<.01,'补的皮肤和旁边接不平 '+rough)
})

// 左边裂着的是一条细缝，两边的皮肤在缝里往外翻，鬓角的尖压在上面。
test('左脸颊上鬓角尖底下的细缝补平了，往那里看第一眼都是朝外的皮肤，补的这块和旁边的脸接得平',async()=>{
  const {scene}=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),ray=new T.Raycaster(),middle=new T.Vector3(0,1,.4),towards=new T.Vector3(),views=[]
  for(let turn=21;turn<=51;turn+=1.5)for(let lift=-26;lift<=-20;lift+=1.5)if(turn+2*lift<5)views.push([turn,lift].map(T.MathUtils.degToRad))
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
  const rough=max(...views.map(view=>uneven(v=>4-(first(/^09__|^左脸颊/,v)?.distance??9),view)))
  assert.ok(rough<.01,'补的皮肤和旁边接不平 '+rough)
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
      // bend 是嘴角翘起、扁下多少，照嘴自己的宽窄算。
      return {time:her.time,half,lift,bend:lift/half,open,round,cat,wave,skew,side,browL,browR,knitL,knitR,lookX:look.value.x,lookY:look.value.y,eyes:look.value.x+gaze.value,toYou,flush:flush.value,pupil:pupil.value,shine:shine.value,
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
    assert.ok(most(during(after,jab+.8,jab+1.15),'bend')<-.35&&most(during(after,jab+1.6,jab+2),'bend')>.45,'第 '+(n+1)+' 回没有先嘟嘴、再笑开')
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
  assert.ok(most(during(sulk,jab+.7,jab+2.2),'round')<.1&&most(during(sulk,jab+.75,jab+1),'bend')<-.35&&most(during(sulk,jab+1.5,jab+2.2),'bend')>.45,'戳她时嘴没有放下手上的事')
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
