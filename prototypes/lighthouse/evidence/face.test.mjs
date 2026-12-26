// 房间里那张脸用真的模型量：原来雕在额头上的眉毛抹平了没有、有没有破洞，新画的眉毛贴不贴额头，眼珠会不会钻到眼皮底下，左右眼能不能各眨各的。
// 再让她真的招手、掏手机、坐到飘窗上看书、上床睡觉再叫醒，看做到哪一下脸上变成什么样、有没有忽然跳一下。着色程序只核对接得上，真正编译要开窗口。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {arch}=await import('@desk/desktop3d/unbrow.mjs')
const {aside}=await import('@desk/desktop3d/gaze.mjs')
const {dropBrows,smoothForehead}=await import('../portrait/face/forehead.mjs')
const {abs,cos,floor,ceil,hypot,max,min,sin,PI}=Math,hz=60
const piece=async name=>(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
const shape=async name=>(await piece('eyes')).getObjectByName('eyes_'+name).geometry
const states=['睁着','闭上','微笑','睁大','看书','笑弯']

// 从正前方看，(x, y) 处最靠前的一层。一个单位两格，k 是哪个形态键，-1 是睁着眼的原样。单位和 portrait/face 里一样。
const scale=2,left=-150,top=400,wide=300*scale,tall=170*scale
function front(g,k=-1) {
  const {position:P}=g.attributes,M=k<0?null:g.morphAttributes.position[k],I=g.index.array,n=P.count,at=new Float32Array(3*n)
  for(let i=0;i<n;i++){
    at[3*i]=((P.getX(i)+(M?.getX(i)??0))*200-left)*scale
    at[3*i+1]=(701-(P.getY(i)+(M?.getY(i)??0))*200-top)*scale
    at[3*i+2]=(P.getZ(i)+(M?.getZ(i)??0))*200
  }
  const depth=new Float32Array(wide*tall).fill(-Infinity)
  for(let t=0;t<I.length;t+=3){
    const [ax,ay,az,bx,by,bz,cx,cy,cz]=[0,1,2].flatMap(j=>[at[3*I[t+j]],at[3*I[t+j]+1],at[3*I[t+j]+2]])
    const area=(cx-ax)*(by-ay)-(bx-ax)*(cy-ay)
    if(az<120||!area)continue
    for(let y=max(0,floor(min(ay,by,cy)));y<min(tall,ceil(max(ay,by,cy)));y++)for(let x=max(0,floor(min(ax,bx,cx)));x<min(wide,ceil(max(ax,bx,cx)));x++){
      const u=((cx-ax)*(y+.5-ay)-(x+.5-ax)*(cy-ay))/area,v=((x+.5-ax)*(by-ay)-(bx-ax)*(y+.5-ay))/area
      if(u>=0&&v>=0&&u+v<=1)depth[y*wide+x]=max(depth[y*wide+x],az+(bz-az)*u+(cz-az)*v)
    }
  }
  return depth
}
const height=(depth,x,y)=>depth[floor((y-top)*scale)*wide+floor((x-left)*scale)]

test('雕在额头上的眉毛抹平了：睁眼、闭眼、笑着都没有破洞，也看不出原来的印子，眉毛那一带以外一点没动',async()=>{
  const [was,now]=[await shape('Cheek'),await shape('Cheek')]
  smoothForehead(now)
  const P=was.attributes.position,Q=now.attributes.position
  for(let i=0;i<P.count;i++){
    const x=P.getX(i)*200,y=701-P.getY(i)*200,far=200*hypot(P.getX(i)-Q.getX(i),P.getY(i)-Q.getY(i),P.getZ(i)-Q.getZ(i))
    assert.ok(far===0||abs(x)<150&&y>396&&y<497&&far<9,`${x.toFixed(0)}, ${y.toFixed(0)} 挪了 ${far.toFixed(1)}`)
  }
  // 沿着原来的眉毛一路走，从上往下划一道，最鼓、最凹的那一处比上下两边差多少。
  const bump=(depth,x,y)=>{
    let most=0
    for(let v=y-10;v<=y+10;v+=.5){
      // 右边额头有一块盖在头发底下，网格上本来就没有。
      const off=abs(height(depth,x,v)-(height(depth,x,v-6)+height(depth,x,v+6))/2)
      if(off<Infinity)most=max(most,off)
    }
    return most
  }
  states.forEach((name,i)=>{
    const [before,after]=[was,now].map(g=>front(g,i-1))
    assert.equal(before.reduce((n,z,j)=>n+(z>-Infinity&&after[j]===-Infinity),0),0,name+' 时有破洞')
    const old=[],flat=[]
    for(const [x,y] of arch)for(const side of [1,-1])if(abs(x)<136&&y<470){old.push(bump(before,side*x,y));flat.push(bump(after,side*x,y))}
    assert.ok(old.length>8&&max(...flat)<.7&&max(...flat)<.5*max(...old),`${name} 时眉毛那里原来最多差 ${max(...old).toFixed(2)}，现在 ${max(...flat).toFixed(2)}`)
  })
})

test('贴在额头上的两条硬眉毛片去掉了，同一片网格里眼线上的反光还在',async()=>{
  const g=await shape('Violet'),P=g.attributes.position,tops=()=>{
    const out=[]
    for(let i=0;i<g.index.count;i+=3)out.push(701-200*max(...[0,1,2].map(j=>P.getY(g.index.getX(i+j)))))
    return out
  }
  const before=tops()
  dropBrows(g)
  const after=tops()
  assert.ok(before.some(y=>y<490)&&after.length&&after.every(y=>y>500))
  assert.equal(after.length,before.filter(y=>y>500).length)
})

// 站在屋里的她。face 是这一帧脸上画的各样，lids 是左右眼皮合了几成。
async function enter({start=layout.start,camera={x:.9,y:.75,z:2.6}}={}) {
  const scene=new T.Scene(),parts={eyes:await piece('eyes')},handset=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
  const actor=createMotion({scene,model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts,layout:{...layout,start},floorY,planWalk,painting:false,
    social:(rig,pack)=>createSocial({rig,phone:handset.clone(),pack})})
  const mesh={}
  actor.root.traverse(o=>{if(o.userData.portrait)mesh[o.userData.portrait]=o})
  const compile=o=>{
    const {uniforms,vertexShader,fragmentShader}=T.ShaderLib.physical,shader={uniforms:{...uniforms},vertexShader,fragmentShader}
    o.material.onBeforeCompile(shader)
    return shader
  }
  const skin=compile(mesh.Cheek),iris=compile(mesh.Left),order={target:null,gesture:null,poke:null,things:{tablet:'desk',phone:'pocket'}}
  let frame=0
  const her={actor,mesh,skin,iris,order,time:0,state:null,
    step(){
      her.time=++frame/hz
      her.state=actor.update({time:her.time,cameraPosition:camera,...order})
      const {lipSize,lipShape,brows,flush}=skin.uniforms,{look,pupil,shine}=iris.uniforms,w=mesh.Cheek.morphTargetInfluences,k=mesh.Cheek.morphTargetDictionary
      const [half,lift,open,round]=lipSize.value.toArray(),[cat,wave,skew,side]=lipShape.value.toArray(),[browL,browR,knitL,knitR]=brows.value.toArray()
      const joy=w[k.Joy],shut=w[k.Blink]+joy
      // 镜头在她脸的哪一边，眼珠该往旁边挪多少才对着它。
      const head=actor.root.getObjectByName('Head'),{x,z}=head.getWorldPosition(new T.Vector3()),ahead=new T.Vector3(0,0,1).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()))
      const turn=Math.atan2(camera.x-x,camera.z-z)-Math.atan2(ahead.x,ahead.z),toYou=aside(Math.atan2(sin(turn),cos(turn)))
      return {time:her.time,half,lift,open,round,cat,wave,skew,side,browL,browR,knitL,knitR,lookX:look.value.x,lookY:look.value.y,eyes:look.value.x+iris.uniforms.gaze.value,toYou,flush:flush.value,pupil:pupil.value,shine:shine.value,
        joy,shutL:shut,shutR:shut+w[k.BlinkR]+w[k.JoyR]}
    },
    run(seconds){return Array.from({length:Math.round(seconds*hz)},her.step)},
  }
  return her
}
const during=(frames,from,to)=>frames.filter(f=>f.time>=from&&f.time<=to)
const most=(frames,key)=>max(...frames.map(f=>f[key]))
// 画嘴的方格、额头和眼眶放得下多少，就到多少为止。
function fits(f,said) {
  assert.ok(f.half>=4&&f.half+abs(f.side)<50&&f.open<=34&&abs(f.lift)<=17&&f.lift<.85*f.half&&f.lift>-.7*f.half,`${said} 嘴 ${f.half.toFixed(0)} ${f.lift.toFixed(0)} ${f.open.toFixed(0)}`)
  assert.ok(max(abs(f.browL),abs(f.browR))<=13&&max(abs(f.knitL),abs(f.knitR))<=1.3,`${said} 眉毛 ${f.browL.toFixed(0)} ${f.browR.toFixed(0)}`)
  assert.ok(f.pupil>.8&&f.pupil<1.25&&f.shine>.9&&f.shine<1.6&&f.flush>=0&&f.flush<=1,said)
}
// 一帧最多变多少。眼皮六十分之一秒合上三成多，已经是眨眼的快慢。
const steps={half:4,lift:5,open:9,round:.45,cat:2,wave:.6,skew:2,side:2,browL:4,browR:4,knitL:.4,knitR:.4,lookX:16,lookY:10,joy:.34,shutL:.42,shutR:.42,flush:.03,pupil:.05,shine:.06}
function smooth(frames,said) {
  frames.forEach((f,i)=>{
    fits(f,said+' 第 '+f.time.toFixed(2)+' 秒')
    if(i)for(const key in steps)assert.ok(abs(f[key]-frames[i-1][key])<=steps[key],`${said} 第 ${f.time.toFixed(2)} 秒 ${key} 从 ${frames[i-1][key].toFixed(2)} 跳到 ${f[key].toFixed(2)}`)
  })
}

test('嘴、眉毛和眼珠接在画室原来的着色程序上：用到的量都给了，每个只声明一次，括号配得上。透过刘海的眉毛贴着额头',async()=>{
  const {skin,iris,mesh,actor}=await enter()
  for(const [{uniforms,fragmentShader,vertexShader},uses] of [[skin,['lipSize','brows','flush','knit']],[iris,['look','pupil','shine']]]){
    const declared=[...fragmentShader.matchAll(/^\s*uniform (?:float|vec2|vec4) (\w+);/gm)].map(([,name])=>name).filter(name=>!(name in T.ShaderLib.physical.uniforms))
    assert.equal(new Set(declared).size,declared.length)
    for(const name of declared)assert.ok(uniforms[name]?.value!==undefined,name)
    for(const name of uses)assert.ok(declared.includes(name)&&fragmentShader.split(name).length>2,name+' 没有用上')
    for(const text of [fragmentShader,vertexShader])for(const [a,b] of ['()','{}'])assert.equal(text.split(a).length,text.split(b).length)
  }
  const veil=actor.root.getObjectByName('透过刘海的眉毛'),P=veil.geometry.attributes.position,surface=front(mesh.Cheek.geometry)
  assert.equal(veil.material.uniforms.brows,skin.uniforms.brows,'刘海上透出来的和额头上画的不是同一道眉毛')
  let met=0
  for(let i=0;i<P.count;i++){
    const x=P.getX(i)*200,y=701-P.getY(i)*200
    if(abs(x)>132||y>488)continue
    const gap=P.getZ(i)*200-height(surface,x,y)
    if(gap===Infinity)continue
    met++
    assert.ok(gap>.2&&gap<4,`${x.toFixed(0)}, ${y.toFixed(0)} 离额头 ${gap.toFixed(1)}`)
  }
  assert.ok(met>150)
})

test('眼珠偏到头，瞳仁也没钻到眼皮底下。眨一只眼时另一只一点不动',async()=>{
  const {mesh}=await enter(),lid=front(mesh.Cheek.geometry)
  for(const [name,side] of [['Left',1],['Right',-1]]){
    const eye=front(mesh[name].geometry)
    // 瞳仁的中心和大小照 eyes/sky.mjs 里画的算。眼珠最多往旁边 21、往上下 12，斜着按椭圆收。
    for(let turn=0;turn<24;turn++)for(let a=0;a<12;a++){
      const cx=side*79.3+21*cos(turn*PI/12),cy=542.9+12*sin(turn*PI/12),x=cx+8*cos(a*PI/6),y=cy+12*sin(a*PI/6)
      assert.ok(height(eye,x,y)>height(lid,x,y),`${name} 往 ${turn*15}° 看，瞳仁上 ${x.toFixed(0)}, ${y.toFixed(0)} 让眼皮挡住了`)
    }
  }
  const spot=new T.Vector3(),k=mesh.Cheek.morphTargetDictionary,w=mesh.Cheek.morphTargetInfluences,P=mesh.Cheek.geometry.attributes.position
  const pose=weights=>{w.fill(0);for(const name in weights)w[k[name]]=weights[name];return Array.from({length:P.count},(_,i)=>mesh.Cheek.getVertexPosition(i,spot).toArray())}
  const open=pose({}),wink=pose({Blink:1,BlinkR:-1}),both=pose({Blink:1})
  let shut=0
  for(let i=0;i<P.count;i++){
    const moved=hypot(...wink[i].map((v,j)=>v-open[i][j])),close=hypot(...wink[i].map((v,j)=>v-both[i][j]))
    if(P.getX(i)>0){assert.ok(close<1e-6);shut=max(shut,moved)}else assert.ok(moved<1e-6)
  }
  assert.ok(shut*200>40,'左眼没有闭上')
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
    assert.ok(gasp.every(f=>f.round>.9&&f.open>14),'第 '+(n+1)+' 回没有张圆了嘴')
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
  assert.ok(look.some(f=>f.round>.8&&f.open>8)&&look.some(f=>f.round<.1&&f.lift>9))
  assert.ok(new Set(look.map(f=>f.browL.toFixed(0))).size>6,'眉毛几乎没动')
  // 第二轮又听见动静，正圆着嘴时戳她一下：嘴归这一下管，先瘪起来，再笑开，不停在半圆的样子。
  frames.push(...her.run(1.6))
  assert.ok(frames.at(-1).round>.8)
  her.order.poke={at:her.time}
  const jab=her.time,sulk=her.run(2.2)
  frames.push(...sulk)
  assert.ok(most(during(sulk,jab+.6,jab+2.2),'round')<.1&&most(during(sulk,jab+.75,jab+1),'lift')<-4&&most(during(sulk,jab+1.5,jab+2.2),'lift')>8,'戳她时嘴没有放下手上的事')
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
  const asleep=her.run(5)
  assert.ok(asleep.every(f=>f.shutL>.98&&f.shutR>.98&&abs(f.lookX)<.1&&abs(f.lookY)<.1)&&most(asleep,'cat')>4)
  her.order.gesture.until=her.time
  her.order.target={x:0,z:.2}
  const woken=her.time,wake=her.run(9)
  assert.ok(during(wake,woken+.65,woken+.85).every(f=>f.shutL>.95&&f.shutR<.75),'没有先睁一只眼')
  assert.ok(during(wake,woken+1.3,woken+2).some(f=>f.shutL<.05&&f.shutR<.05),'另一只眼没有跟着睁开')
  smooth([...frames,...asleep,...wake],'床上')
})
