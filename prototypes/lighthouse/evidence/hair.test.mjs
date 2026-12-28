// 长发、发辫和脑后的蝴蝶结。用真实的骨架、头发模型和家具，把站、走、跑、坐飘窗、画画和上床各演一遍。
// 旧长发要换干净，站着时保持捏好的样子。发束不陷进身子、家具和玻璃，不从胸前和手臂里穿过，也不会一帧弹开。
// 坐在飘窗上、上了床以后，拿看得见的发面和枕头、床单、被子、靠垫、窗子的实物网格比，不拿简化的碰撞面比。
// 帧率不同、时钟跳过一段、屋里有两个人时都要稳得住。好不好看仍要连着看画面。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
import {relief} from './relief.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {dressBed}=await import('../motion/studio/linens.mjs'),{plumped}=await import('../motion/springy.mjs')
const {part,softSeat}=await import('../art/studio/index.mjs'),{topAt}=await import('../motion/studio/pillow.mjs')
const {bedVisit}=await import('../motion/life/bed.mjs'),{whole}=await import('../motion/life/rest.mjs')
const {SETTLE,firstTime,passes,turns}=await import('../motion/life/asleep.mjs')
const {headAt,lasts}=await import('../portrait/hair/lying.mjs'),{reels}=await import('../portrait/hair/lying/reels.mjs')
const {hypot,min,max,abs,floor,atan2,PI}=Math
const V=(...a)=>new T.Vector3(...a)
const handset=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')

async function enter(start=layout.start) {
  const parts={}
  for(const name of ['neck','hair'])parts[name]=(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
  const actor=createMotion({model,parts,scene:new T.Scene(),layout:{...layout,start},planWalk,floorY,
    social:(rig,pack)=>createSocial({rig,phone:handset.clone(),pack})})
  const hair=actor.root.getObjectByName('长发'),{bones,boneInverses}=hair.skeleton
  // 第一根是头，后面是十一列发骨，每列七节，从发根到发梢。
  return {actor,hair,bones,binds:boneInverses.map(m=>m.clone()),
    places:()=>bones.slice(1).map(b=>V().setFromMatrixPosition(b.matrixWorld))}
}
const farthest=(a,b)=>max(...a.map((p,i)=>p.distanceTo(b[i])))

test('旧长发换干净，正面的头发还在，新的几块和头共用一副骨架',async()=>{
  const {actor,hair,bones}=await enter(),meshes=[],named=pattern=>meshes.filter(o=>pattern.test(o.name))
  actor.root.traverse(o=>{if(o.isMesh)meshes.push(o)})
  assert.deepEqual(named(/^(00|01|04|11|14|22)__/).map(o=>o.name),[],'还留着旧长发')
  for(const front of [/^03__/,/^07__/,/^15__/,/^27__/])assert.equal(named(front).length,1,'正面的头发不对 '+front)
  assert.equal(bones.length,1+11*7)
  assert.equal(bones[0],actor.root.getObjectByName('Head'))
  assert.equal(actor.root.getObjectsByProperty('name','Head').length,1)
  for(const name of ['长发','发辫','脑后蝴蝶结']) {
    const mesh=actor.root.getObjectByName(name),{position,normal,skinWeight}=mesh.geometry.attributes
    assert.equal(mesh.skeleton.bones,bones,name+' 没挂在同一副骨架上')
    for(const a of [position,normal,skinWeight])assert.ok(a.array.every(Number.isFinite),name)
    for(let i=0;i<skinWeight.count;i++)assert.ok(abs(skinWeight.getX(i)+skinWeight.getY(i)+skinWeight.getZ(i)+skinWeight.getW(i)-1)<.003,name+' 权重')
  }
})

for(const yaw of [layout.start.yaw,2.4])test('站着时头发就是捏好的样子，朝向 '+yaw,async()=>{
  const {actor,bones,binds,places}=await enter({...layout.start,yaw})
  const sculpted=binds.slice(1).map(m=>V().setFromMatrixPosition(m.clone().invert()).applyMatrix4(binds[0]))
  let far=0,before,step=0
  // 两秒以后她会开始左右看。这之前头只随着呼吸轻轻动，发梢跟着差几厘米。
  for(let i=0;i<=120;i++) {
    actor.update({time:i/60})
    const now=places()
    far=max(far,farthest(now,sculpted.map(p=>p.clone().applyMatrix4(bones[0].matrixWorld))))
    if(before)step=max(step,farthest(now,before))
    before=now
  }
  console.log('离捏好的位置最远 mm',(far*1000).toFixed(1),'一帧最多动 mm',(step*1000).toFixed(2))
  assert.ok(far<.045,'头发变了样')
  assert.ok(step<.003,'站着还在抖')
})

// 桌子朝屋里的那一沿是弯的，中间往里凹。从中间往两头每隔二十厘米量一处。
const curve=[-2.075,-2.055,-2.014,-1.966,-1.927,-1.911,-1.911],sill=z=>{const at=min(5.99,abs(z)*5),i=floor(at);return curve[i]+(curve[i+1]-curve[i])*(at-i)}
// 陷进去多深，单位米，不大于零就是在外面。尺寸从家具模型量来，和代码里推头发的那几个面分开写。
const solids={
  地板:(x,y)=>-y,
  玻璃:(x,y,z)=>z<-1.5?hypot(x,z)-2.76:0,
  飘窗坐垫:(x,y,z)=>z<-.95&&abs(x)<-.75*z&&y>.02?min(.198+plumped(x,z)-y,hypot(x,z)-1.64):0,
  床垫:(x,y,z)=>z>-.88&&z<.77&&x<2.6?min(.33-y,x-1.45):0,
  床头板:(x,y,z)=>x>1.46&&x<2.55&&z>-1?min(-.915-z,.83-y):0,
  塔墙:(x,y,z)=>x>0?hypot(x,z)-2.73:0,
  桌面:(x,y,z)=>abs(z)<1.05&&y>.35?min(.405-y,sill(z)-x):0,
}
const lap=[{x:-.9,z:.6},{x:.65,z:.5},{x:.4,z:-.75},{x:-.9,z:-.6}]
const sit=(site,until,variant='read',job)=>t=>({things:{tablet:job?'hand':'desk',phone:'pocket'},target:layout.spots[site],gesture:{name:site,at:.5,hold:site!=='desk',variant,...(job&&{job}),...(t>until&&{until})}})
const frames=(from,to)=>Array.from({length:floor((to-from)*60)+1},(_,i)=>from+i/60)
// 睡着以后的四趟翻身，每一趟从开始前两秒走到翻完落稳后一秒，中间的几十秒直接跳过去。
const rolls=turns.map(pass=>{const go=.5+whole(bedVisit)+firstTime(pass,.5);return {go,stop:go+passes[pass].long+SETTLE+1}})
// furniture 按实物网格量的家具，settled 坐稳、躺稳的那几秒，lain 头落枕到起来的那几秒，clock 不从头走到尾时要走的每一刻。
const scenes={
  走一圈:{seconds:14,input:t=>({style:'daily',target:lap[min(3,floor(t/3))]})},
  跑一圈:{seconds:12,input:t=>({style:'run',target:lap[min(3,floor(t/2))]})},
  画画:{start:'desk',seconds:30,input:sit('desk',Infinity)},
  坐飘窗:{start:'window',seconds:34,input:sit('window',22),furniture:byWindow,settled:[[12,17]]},
  上床睡觉:{start:'bed',seconds:35,input:sit('bed',21),furniture:inBed,settled:[[16,21]],lain:[12,22.5]},
  睡着翻身:{start:'bed',clock:[...frames(0,16),...rolls.flatMap(({go,stop})=>frames(go-2,stop))],input:sit('bed',Infinity),furniture:inBed,settled:rolls.map(({go})=>[go-1,go]),lain:[12,Infinity]},
  躺着看平板:{start:'bed',seconds:30,input:sit('bed',17,'tablet',{site:'device',activity:'view',command:{activity:'view',id:1}}),furniture:inBed,settled:[[14.5,17]],lain:[10.5,18.5]},
  头发拢到一半被叫起来:{start:'bed',seconds:22,input:sit('bed',10),furniture:inBed,settled:[]},
}
// 实物网格照她这时坐着、躺着的样子压好，返回一组量陷进去多深的函数。
const load=async name=>{const {scene}=await glb(new URL('../studio/models/'+name+'.glb',import.meta.url));scene.updateMatrixWorld(true);return scene}
const above=p=>V(p.x,p.z,p.y),named=(root,pattern)=>{const all=[];root.traverse(o=>{if(o.isMesh&&pattern.test(o.name))all.push(o)});return all}
// 她自己身上：衣服、皮肤、鞋袜。头发和鳍耳不算。
const clothed=root=>named(root,/^(\d\d__(?!.*(鬓角|卷发|鳍耳))|颈部)/)
const areas={bed:[1.36,-1.1,2.7,.65],window:[-1.35,-2.75,.1,-1.3]}
async function inBed() {
  const bed=await load('bed'),dress=dressBed({parts:{bed},layout,register(){}}),area=areas.bed
  const soft=named(bed,/^bed_(FittedSheet|Pillow|Case)/),quilt=named(bed,/^bed_Fold/),toy=named(bed,/^bed_StripedCase/)
  return state=>{
    dress({pose:state})
    bed.updateMatrixWorld(true)
    // 叠在床尾时从上往下量不准，朝着她的那一面也量一遍，照离得近的算。
    const over=relief(quilt,above,area,{hollow:true}),front=relief(quilt,p=>V(p.x,p.y,-p.z),[area[0],.2,area[2],.8],{hollow:true})
    return {枕头和床单:relief(soft,above,area),被子:p=>min(over(p),front(p)),抱枕:relief(toy,above,area,{hollow:true})}
  }
}
async function byWindow() {
  const bay=await load('bay'),lay=softSeat(bay),pick=names=>names.flatMap(name=>named(part(bay,'bay_'+name),/./))
  const rests=pick(['IndigoRest','SailorRest']),soft=pick(['Pad04','Pad05','Pad06','Pad07','StripedThrow'])
  // 窗子从塔心往外看，横着按角度算。
  const outward=p=>V(atan2(p.x,-p.z),p.y,-hypot(p.x,p.z)),panes=relief(named(part(bay,'bay_Sash'),/./),outward,[-.7,.2,.3,1.4])
  const hard=relief(named(part(bay,'bay_Seat'),/./).filter(o=>!rests.includes(o)&&!soft.includes(o)),above,areas.window)
  // 垫子坐下去会塌、会颠，靠垫跟着沉，每次照这时的样子量。
  return state=>{
    lay(state);bay.updateMatrixWorld(true)
    const pads=relief(soft,above,areas.window)
    return {坐垫:p=>max(hard(p),pads(p)),窗子:panes,靠垫:relief(rests,p=>V(p.z,p.y,p.x),[-2.45,.15,-1.5,.75],{hollow:true})}
  }
}
// 最多许陷进去多深，单位米，照头一条对得上的算。停稳以后不许切进坐垫、靠垫、窗子。
// 发束有几厘米粗，搭在边角上时外层会陷进一些。床上不看切进枕头多深：躺着时里面那一层本来就压在枕头里，看不见，另外看露在外面的有多少。
const limits=[[/^停稳时切进/,.002],[/^切进被子/,.03],[/^切进/,.006],[/^发面/,.075],[/^发束中心进身子/,.02],[/./,.03]]
const arms=[['UpperArmL','ForearmL',.036],['ForearmL','HandL',.030],['UpperArmR','ForearmR',.036],['ForearmR','HandR',.030]]
for(const [name,{start,seconds,clock=frames(0,seconds),input,furniture,settled,lain=[Infinity,Infinity]}] of Object.entries(scenes))test(name+'时头发不陷进身子和家具，不会一帧弹开',async()=>{
  const {actor,hair,bones,places}=await enter(start?layout.spots[start]:layout.start),bone=n=>actor.root.getObjectByName(n)
  const full=['长发','发辫','脑后蝴蝶结'].map(bone),shape=await furniture?.(),abed=start==='bed'
  // 身子的几个球和胶囊。代码里一步只往外挪一点，这里用库里原来的算法，按骨头真正在的地方量实际陷了多深。
  const body=[]
  actor.root.traverse(o=>{if(o.shape?.calculateCollision&&o.parent.isBone)body.push([o,Object.getPrototypeOf(o.shape).calculateCollision,new T.Matrix4()])})
  assert.equal(body.length,8)
  const p=V(),a=V(),b=V(),out=V(),hip=V(),up=V(),front=V(),side=V(),deep={}
  const note=(what,depth,time)=>{if(depth>(deep[what]?.[0]??0))deep[what]=[depth,time]}
  // 发面上隔几个面取一个角。
  const every=(mesh,step,visit)=>{const {index}=mesh.geometry;for(let j=0;j<index.count;j+=3*step)visit(mesh.getVertexPosition(index.getX(j),p).applyMatrix4(mesh.matrixWorld))}
  // 隔几个面取一个，朝着哪边。
  const facing=()=>{const {index}=hair.geometry,all=[];for(let j=0;j<index.count;j+=3*97){[a,b,out].forEach((v,k)=>hair.getVertexPosition(index.getX(j+k),v));all.push(b.sub(a).cross(out.sub(a)).normalize().clone())}return all}
  // 高过耳朵的发面，整个跟着头走时该在哪。
  const crown=[],{position}=hair.geometry.attributes,head=new T.Matrix4()
  for(let i=0;i<position.count;i+=7)if(position.getY(i)>1.5)crown.push(i)
  let before,faces,peak=0,when=0,quick=0,flashed=0,pierced=0,caught=0,worn=0,lifted=0,least=1,fallen=0
  for(const [i,time] of clock.entries()) {
    const state=actor.update({time,...input(time)}),jumped=i&&time-clock[i-1]>.02
    if(jumped)before=faces=undefined
    // 上了床，骨头在哪就不是头发在哪了，看发面。
    const now=abed?[]:places()
    if(abed)every(hair,97,p=>now.push(p.clone()))
    if(before){
      const speeds=now.map((q,k)=>q.distanceTo(before[k])*60),v=max(...speeds)
      if(v>peak){peak=v;when=time}
      quick=max(quick,speeds.filter(v=>v>3).length/speeds.length)
    }
    before=now
    if(abed){
      // 一帧里转过四十五度，看着就是一闪。
      const turned=facing()
      if(faces)flashed=max(flashed,turned.filter((v,k)=>v.angleTo(faces[k])>PI/4).length/turned.length)
      faces=turned
      head.multiplyMatrices(bones[0].matrixWorld,hair.skeleton.boneInverses[0])
      if(i%3===0)for(const k of crown)lifted=max(lifted,hair.getVertexPosition(k,p).applyMatrix4(hair.matrixWorld).distanceTo(a.fromBufferAttribute(position,k).applyMatrix4(head)))
    }
    for(const [o,,here] of body) {
      here.copy(o.parent.matrixWorld).setPosition(p.copy(o.shape.offset).applyMatrix4(o.parent.matrixWorld))
      assert.ok(p.distanceTo(out.setFromMatrixPosition(o.colliderMatrix))<1e-6,'挡头发的身子没有跟着她走')
    }
    if(i%3===0&&!abed) {
      bone('Hips').getWorldPosition(hip);bone('Head').getWorldPosition(up).sub(hip)
      const tall=up.length(),yaw=actor.root.rotation.y
      front.set(Math.sin(yaw),0,Math.cos(yaw)).projectOnPlane(up.normalize()).normalize();side.crossVectors(up,front)
      now.forEach((q,k)=>{
        if(k%7===0)return
        // 坐在飘窗上时是整块头发让开家具，骨头不让，看下面的发面。
        if(!shape)for(const [what,depth] of Object.entries(solids))note('发束中心进'+what,depth(q.x,q.y,q.z),time)
        for(const [o,measure,here] of body)note('发束中心进身子',-measure.call(o.shape,here,q,0,out),time)
        // 胸前和肚子前面，左右各十一厘米。
        a.copy(b.lerpVectors(now[k-1],q,.5)).sub(hip)
        const h=a.dot(up)
        if(h>0&&h<tall&&a.dot(front)>-.02)note('发束从胸前穿过',.11-abs(a.dot(side)),time)
      })
    }
    if(i%6===0) {
      const limbs=arms.map(([from,to,r])=>[bone(from).getWorldPosition(V()),bone(to).getWorldPosition(V()),r])
      let inside=0,seen=0
      every(hair,29,p=>{
        seen++
        for(const [what,depth] of Object.entries(solids))if(!abed||what!=='床垫')note('发面进'+what,depth(p.x,p.y,p.z),time)
        if(limbs.some(([from,to,r])=>{b.subVectors(to,from);a.subVectors(p,from);return a.addScaledVector(b,-min(1,max(0,a.dot(b)/b.lengthSq()))).length()<r}))inside++
        if(time>lain[0]&&time<lain[1])fallen=max(fallen,1.44-p.x)
      })
      if(inside/seen>pierced){pierced=inside/seen;caught=time}
    }
    if(i%15===0&&shape) {
      // 坐稳、躺稳以后连她自己身上也量，衣服、手臂、脖子都算。
      const calm=settled.some(([a,b])=>time>=a&&time<=b),{枕头和床单:bed,...solid}=shape(state),own=calm?clothed(actor.root).map(mesh=>relief([mesh],above,areas[start],{hollow:true})):[]
      let cut=0,seen=0
      for(const mesh of full)every(mesh,5,p=>{
        seen++
        for(const [what,depth] of Object.entries(solid)){const d=depth(p);if(d>0){note('切进'+what,d,time);if(calm)note('停稳时切进'+what,d,time)}}
        if(own.some(depth=>depth(p)>.002))cut++
      })
      worn=max(worn,cut/seen)
      if(bed&&calm) {
        // 从上往下看，头发铺着的地方有几成是头发在上面。头把枕头压出一个坑，压在头底下的那一片从上面看不见，不算。
        const over=relief([hair],above,areas.bed),her=relief(named(actor.root,/^(\d\d__|颈部|头皮|发辫)/),above,areas.bed),x0=areas.bed[0],z0=areas.bed[1];let on=0,all=0
        for(let x=x0;x<areas.bed[2];x+=.01)for(let z=z0;z<areas.bed[3];z+=.01){const h=over(p.set(x,0,z)),s=bed(p);if(h<=0||s<=0||h<=s&&her(p)>s)continue;all++;if(h>s)on++}
        least=min(least,on/all)
      }
    }
  }
  assert.ok(before.every(q=>q.toArray().every(Number.isFinite)))
  const list=o=>Object.entries(o).map(([k,[d,t]])=>`${k} ${(d*1000).toFixed(1)} mm（${t.toFixed(1)} 秒）`).join('，')||'哪里都没陷进去'
  console.log(name,'最快 m/s',peak.toFixed(2),'在 '+when.toFixed(1)+' 秒，快过 3 m/s 的 ‰',(quick*1000).toFixed(1),list(deep),'在手臂里的发面 ‰',(pierced*1000).toFixed(1),'在 '+caught.toFixed(1)+' 秒',shape?'停稳时切进她身上的 ‰ '+(worn*1000).toFixed(1):'',
    abed?`一帧里翻面的 ‰ 最多 ${(flashed*1000).toFixed(1)}，头顶离开头 ${(lifted*1000).toFixed(1)} mm，露在上面的 ${(least*100).toFixed(0)}%，伸出床沿 ${(fallen*1000).toFixed(0)} mm`:'')
  assert.ok(peak<3&&quick<.01,'头发弹了一下')
  assert.ok(flashed<.012,'头发闪了一下')
  // 以前躺下时有几绺一直从小臂中间穿着，量出来是千分之九点六。
  assert.ok(pierced<.007,'头发从手臂里穿过')
  assert.ok(worn<.005,'坐稳以后头发切进了衣服、手臂或者脖子')
  assert.ok(lifted<.005,'头顶的头发离开了头')
  assert.ok(least>.9,'躺稳以后头发陷进了枕头和床单')
  assert.ok(fallen<.01,'躺着时头发拖到床沿外面')
  for(const [what,[depth]] of Object.entries(deep))assert.ok(depth<limits.find(([name])=>name.test(what))[1],what)
})

// 躺稳以后两秒叫她起来，存着的头发里起床那一趟也是这么算的。
const wake=.5+whole(bedVisit)+2,upAgain={seconds:26,input:sit('bed',wake)}
// 躺着的头发是照她的动作离线算好的。走到床边、躺下、翻身、起来的动作改了，要照 portrait/hair/lying/build/README.md 重算，不然头发跟不上她的头。
// 贴着脖子的几绺也要一起看：离得最近，弯过了头就会穿过脖子，从下巴旁边戳出来。
for(const [name,{seconds,clock=frames(0,seconds),input}] of Object.entries({上床又起来:upAgain,睡着翻身:scenes.睡着翻身,看平板:{...scenes.躺着看平板,seconds:16}}))test(name+'时存着的头发是照现在这套动作算的，也不从脸和脖子前面穿出来',async()=>{
  const {actor,hair,bones}=await enter(layout.spots.bed),now=new T.Matrix4(),far={},skin=named(actor.root,/^09__|脸颊|颈部/),p=V()
  // 从头中间往外看：左右、上下各偏多少，多远。只看脸的下半边、下巴和脖子，左右各四十八度，再往两边有鬓角盖着。脑后的不看，不然正后方那条接缝两边会连到前面来。
  const toHead=new T.Matrix4(),middle=V(0,.8,.35),area=[-.84,-.9,.84,.2]
  const view=q=>{const {x,y,z}=q.applyMatrix4(toHead).sub(middle),turn=atan2(x,z);return q.set(turn,atan2(y,hypot(x,z)),abs(turn)<2?hypot(x,y,z):-9)}
  let covered=0,when=0
  for(const [i,time] of clock.entries()){
    const at=input(time),{cover}=actor.update({time,...at}),{until,variant}=at.gesture
    if(i%4||!cover)continue
    const [reel,t]=until<=time?['leave',time-until]:cover.pass?[turns[cover.pass-1],cover.t]:[variant==='tablet'?'view':'enter',time-.5]
    if(t<reels[reel][2]||t>=lasts(reel)-1e-6)continue
    now.multiplyMatrices(bones[0].matrixWorld,hair.skeleton.boneInverses[0])
    const then=headAt(reel,t)
    // 头顶、下巴底下、右耳外面，三处都要对得上。
    far[reel]=max(far[reel]??0,...[V(0,3,.3),V(0,1.2,-.3),V(-1.4,1.8,.3)].map(p=>p.clone().applyMatrix4(then).distanceTo(p.applyMatrix4(now))))
    if(i%28)continue
    toHead.copy(now).invert()
    const over=relief([hair],view,area)
    let on=0,all=0
    for(const mesh of skin)for(let k=0;k<mesh.geometry.attributes.position.count;k++){
      mesh.getVertexPosition(k,p).applyMatrix4(mesh.matrixWorld);const deep=over(p)
      if(p.x<area[0]||p.x>area[2]||p.y<area[1]||p.y>area[3])continue
      // 十厘米以外的是搭在身前、床上的，不算。
      all++;if(deep>.02&&deep<.5)on++
    }
    if(on/all>covered){covered=on/all;when=time}
  }
  console.log(name,Object.entries(far).map(([reel,d])=>reel+' 差 '+(d*1000).toFixed(2)+' mm').join('，'),'脸和脖子前面被长发挡住的 ‰',(covered*1000).toFixed(1),'在 '+when.toFixed(1)+' 秒')
  assert.ok(Object.keys(far).length)
  for(const [reel,d] of Object.entries(far))assert.ok(d<.004,reel+' 要重算')
  assert.equal(covered,0,'长发从脸或者脖子前面穿了出来')
})

// 她的脑袋是空的，头发里面垫着一层深色的头皮，见 portrait/scalp.mjs。头发拢到脖子后面、人往后靠时会贴紧，头皮不能从后脑勺顶出来。头枕着的那几秒底下有枕头挡着，不查。刚抬起来时后脑勺还在枕头的坑里，低过枕面的那几点也不查。
test('拢头发、往后靠、坐起来时后脑勺不露头皮',async()=>{
  const {actor,hair,bones}=await enter(layout.spots.bed),scalp=actor.root.getObjectByName('头皮'),toHead=new T.Matrix4(),p=V()
  // 从头里面往外看：朝哪个方向，多远。方向从正后方量起。
  const view=q=>{const {x,y,z}=q.applyMatrix4(toHead).sub(V(0,1.05,-.32)),r=hypot(x,y,z);return q.set(atan2(x,-z),atan2(y,hypot(x,z)),r)}
  let least=Infinity,when
  for(const [i,time] of frames(0,upAgain.seconds).entries()){
    const {pillow}=actor.update({time,...upAgain.input(time)})
    if(i%18||time<3||time>11.8&&time<wake+3.1)continue
    toHead.copy(bones[0].matrixWorld).invert()
    const under=relief([hair],view,[-1.55,-1,1.55,1.2])
    for(let k=0;k<scalp.geometry.attributes.position.count;k++){
      if(scalp.getVertexPosition(k,p).applyMatrix4(scalp.matrixWorld).y<topAt(pillow.top,p.x,p.z)+.004)continue
      const room=under(p)
      // 这个方向上没有长发的不算。
      if(room&&room>-5&&room<least)[least,when]=[room,time]
    }
  }
  console.log('头皮离最外面一层头发最近（模型单位）',least.toFixed(3),'在',when.toFixed(1),'秒')
  assert.ok(least>.02)
})

test('三十帧和六十帧、一百二十帧走出来的头发差不多',async()=>{
  const {seconds,input}=scenes.走一圈,runs=[]
  for(const hz of [60,30,120]) {
    const {actor,places}=await enter(),rows=[]
    for(let i=0;i<=seconds*hz;i++){actor.update({time:i/hz,...input(i/hz)});if(i%(hz/10)===0)rows.push(places())}
    runs.push(rows)
  }
  for(const [k,hz] of [[1,30],[2,120]]) {
    const gaps=runs[0].flatMap((row,i)=>row.map((p,j)=>p.distanceTo(runs[k][i][j]))),mean=gaps.reduce((a,b)=>a+b)/gaps.length
    console.log(hz,'帧和 60 帧比，平均差 mm',(mean*1000).toFixed(1),'最多',(max(...gaps)*1000).toFixed(0))
    assert.ok(mean<.016&&max(...gaps)<.1)
  }
})

test('时钟跳过一大段或倒回去，头发就地落好，不从别处甩过来',async()=>{
  const {actor,places}=await enter()
  for(let i=0;i<120;i++)actor.update({time:i/60})
  for(const time of [50,1.5]) {
    actor.update({time})
    let before=places()
    for(let i=1;i<=30;i++) {
      actor.update({time:time+i/60})
      const now=places(),moved=farthest(now,before)
      assert.ok(moved<.006,`跳到 ${time} 秒后第 ${i} 帧动了 ${(moved*1000).toFixed(1)} mm`)
      before=now
    }
  }
})

test('屋里有两个人，一个躺下不影响另一个站着的头发',async()=>{
  const {input}=scenes.上床睡觉
  async function stand(beside) {
    const {actor,places}=await enter(),rows=[]
    for(let i=0;i<=14*60;i++) {
      beside?.actor.update({time:i/60,...input(i/60)})
      actor.update({time:i/60})
      if(i%20===0)rows.push(places())
    }
    return rows
  }
  // 先一个人站完，再换成旁边有人上床，两次要一模一样。
  const alone=await stand(),near=await stand(await enter(layout.spots.bed))
  alone.forEach((row,i)=>assert.equal(farthest(row,near[i]),0))
})
