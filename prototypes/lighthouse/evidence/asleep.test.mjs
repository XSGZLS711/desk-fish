// 她睡着以后不是一动不动：隔一阵翻个身，手有时塞在被窝里、有时伸出来，头上飘着 z，偶尔做个小梦。叫醒时先翻回仰面再起身。
// 用真实的骨架、衣服、床和被子量。两次翻身中间的几十秒直接跳过去。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T,vertices} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {dressBed}=await import('../motion/studio/linens.mjs')
const {surface}=await import('../motion/life/readproof/mesh.mjs')
const {above,apart,gaps,reach}=await import('./probe.mjs')
const {bedVisit}=await import('../motion/life/bed.mjs')
const {whole}=await import('../motion/life/rest.mjs')
const {quiltSheet}=await import('../motion/studio/quilt.mjs')
const {snooze}=await import('../activity/snooze.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {SETTLE,firstTime,passes,rouse,sleeper,slumber,turns}=await import('../motion/life/asleep.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60,{abs,min,max}=Math,mm=x=>(1000*x).toFixed(1)
const seeds=Array.from({length:60},(_,i)=>i*1.37)

test('每一觉什么时候翻身、做什么梦都不一样，越睡越沉翻得越少；剩下的时间不够就不翻',()=>{
  const first=seeds.map(seed=>firstTime('curl',seed))
  let early=0,late=0,dreams=0
  for(const seed of seeds){
    const moods=[]
    let at='back',rolling=null,mood=0
    for(let idle=0;idle<600;idle+=.1){
      const now=sleeper(idle,{seed,limit:Infinity}),feel=now.joy-now.woe
      if(now.pass){
        if(rolling!==now.pass){
          assert.equal(passes[now.pass].from,at,'翻身接不上原来的睡姿')
          if(idle<120)early++
          if(idle>480)late++
        }
        assert.equal(now.joy+now.woe,0,'翻着身还在做梦')
      }else{
        if(rolling)at=passes[rolling].to
        assert.equal(now.at,at)
      }
      rolling=now.pass
      assert.ok(!(now.joy&&now.woe)&&abs(feel-mood)<.16,'表情跳了一下')
      if(feel&&!mood)moods.push(Math.sign(feel))
      mood=feel
    }
    assert.deepEqual(moods.slice(0,2),[1,-1],'头两个梦该一个开心、一个不开心')
    dreams+=moods.length
  }
  console.log('头一回翻身在睡着后第几秒',min(...first).toFixed(1),'到',max(...first).toFixed(1),'头两分钟、第九到十分钟各翻几次',(early/seeds.length).toFixed(1),(late/seeds.length).toFixed(1),'一分钟做几个梦',(dreams/seeds.length/10).toFixed(1))
  assert.ok(min(...first)>6&&max(...first)<12)
  assert.ok(new Set(first.map(x=>x.toFixed(1))).size>20,'每一觉都在同一个时候翻')
  assert.ok(early>2*late,'睡沉了还翻个不停')
  assert.ok(dreams/seeds.length/10<1.7,'梦做得太勤')
  for(const limit of [12,20,35,60,100])for(const seed of seeds){
    const now=slumber(limit,seed,limit)
    assert.ok(!now.pass&&(!now.k||now.since>7),'刚翻过去就该起床了')
  }
})

test('什么时候叫醒，都从正做着的那一下接着来，先翻回仰面才起身',()=>{
  let longest=0
  for(const seed of seeds.slice(0,20))for(let slept=.3;slept<140;slept+=1.7){
    const now=slumber(slept,seed),{long,at}=rouse(slept,seed)
    let before=at(0)
    longest=max(longest,long)
    if(now.pass)assert.deepEqual([before.pass,+before.t.toFixed(6)],[now.pass,+now.t.toFixed(6)])
    else assert.equal(before.pass?passes[before.pass][before.t?'to':'from']:'back',now.at)
    for(let since=0;since<long;since+=1/hz){
      const step=at(since)
      if(step.pass===before.pass)assert.ok(abs(step.t-before.t)*hz<2.4,'叫醒时翻得太猛')
      else{
        // 刚开始翻就退回去的，退到头接下一趟。其余的都翻到头、被子落稳了才接。
        const undone=before.t<.05
        assert.ok(step.t<.05&&(undone||before.t>passes[before.pass].long+SETTLE-.05),'两趟翻身没有接上')
        assert.equal(passes[before.pass][undone?'from':'to'],passes[step.pass].from)
      }
      before=step
    }
    const end=at(long+1e-6)
    assert.ok(end.at==='back'&&!end.pass,'还侧着就起身了')
  }
  console.log('叫醒以后最多要翻几秒',longest.toFixed(1))
  assert.ok(longest<8)
})

const model='docs/blender/tripo/standing/jiujiu-h35.glb',piece=name=>glb(new URL('../studio/models/'+name+'.glb',import.meta.url)).then(({scene})=>scene)
const asleep=whole(bedVisit),video={site:'device',activity:'view',command:{activity:'view',id:1}}
/** 让她上床睡着。to 一帧一帧走到第几秒，skip 直接跳到第几秒。leave 秒叫醒。 */
async function night({leave=Infinity,tablet=false}={}){
  const bed=await piece('bed'),spot=layout.spots.bed,skins=[]
  bed.updateMatrixWorld(true)
  const dress=dressBed({parts:{bed},layout,register(){}})
  // 平板要真的到她手里，胳膊才是屏幕上那个摆法。
  const phone=tablet&&(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
  const actor=createMotion({model:await glb(model),scene:new T.Scene(),layout:{...layout,start:spot},floorY,planWalk,painting:false,
    ...(tablet?{social:(rig,pack)=>createSocial({rig,phone,pack})}:{})})
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  const gesture={name:'bed',at:0,hold:true,...(tablet?{variant:'tablet',job:video}:{})},things={tablet:tablet?'hand':'desk',phone:'pocket'}
  const her={skins,bed,time:0,state:null,at:name=>actor.root.getObjectByName(name).getWorldPosition(V()),part:name=>actor.root.getObjectByName(name),
    pick:pattern=>skins.filter(o=>pattern.test(o.name)),
    // 胯往屋里侧过去多少弧度，仰着是 0，正侧着是 π/2。
    spin(){const across=her.at('ThighL').sub(her.at('ThighR'));return Math.atan2(across.y,across.x)},
    step(){
      const time=her.time+=1/hz,going=time>=leave
      if(going)gesture.until??=time
      her.state=actor.update({time,things,target:going?{x:0,z:.3}:spot,gesture:going&&!her.state.busy?null:gesture})
      actor.root.updateMatrixWorld(true)
    },
    to(time){while(her.time<time-1e-6)her.step()},
    // 跳过去以后再走一秒半，让头发、手指这些跟得慢的先跟上。
    skip(time){if(her.time<asleep+1)her.to(asleep+1);her.time=max(her.time,time-1.5);her.to(time)},
    dress(){dress({pose:her.state});bed.updateMatrixWorld(true)}}
  return her
}
const start=(pass,seed=0)=>asleep+firstTime(pass,seed)

// 每个点一帧走多远、快慢变得多急。
function watch(){
  const trail=new Map(),worst=[]
  return {worst,see(time,name,p){
    const [a,b]=trail.get(name)??[],speed=b?p.distanceTo(b)*hz:0,force=a?a.clone().add(p).addScaledVector(b,-2).length()*hz*hz:0
    worst.push({time,name,speed,force})
    trail.set(name,[b,p.clone()])
  },most(key){return worst.reduce((a,b)=>b[key]>a[key]?b:a)}}
}
const joints=['Hips','Spine','Head','ForearmL','ForearmR','HandL','HandR','ShinL','ShinR','FootL','FootR']
const say=({name,time,speed,force},key)=>name+' '+(key==='speed'?speed:force).toFixed(2)+'（'+time.toFixed(2)+' 秒）'
test('四种翻身都是慢慢来的，身子、手脚、被子没有哪里突然一抽',async()=>{
  const her=await night(),body=watch()
  let quilt=0,rush=0,when=0
  for(const pass of turns){
    const go=start(pass)
    her.skip(go-.2)
    let before=null,last=null,mark=null
    while(her.time<go+passes[pass].long+SETTLE+.3){
      her.step()
      assert.equal(her.state.phase,her.time>go+.02&&her.time<go+passes[pass].long-.02?'roll':her.state.phase)
      for(const name of joints)body.see(her.time,pass+' '+name,her.at(name))
      const now=quiltSheet({...her.state.cover,breath:0})
      if(before)for(let i=0;i<now.length;i+=3){
        const v=Math.hypot(now[i]-before[i],now[i+1]-before[i+1],now[i+2]-before[i+2])*hz
        if(v>quilt){quilt=v;when=her.time;mark=pass}
        if(last)rush=max(rush,Math.hypot(now[i]-2*before[i]+last[i],now[i+1]-2*before[i+1]+last[i+1],now[i+2]-2*before[i+2]+last[i+2])*hz*hz)
      }
      last=before;before=now
    }
    if(mark)console.log(pass,'被子到这一趟为止最快 m/s',quilt.toFixed(2),'在第',when.toFixed(2),'秒')
  }
  const fast=body.most('speed'),hard=body.most('force')
  console.log('关节最快 m/s',say(fast,'speed'),'最急 m/s²',say(hard,'force'),'被子最快 m/s',quilt.toFixed(2),'最急',rush.toFixed(1))
  assert.ok(fast.speed<.8,say(fast,'speed')+'动得太快')
  assert.ok(hard.force<8,say(hard,'force')+'抽了一下')
  assert.ok(quilt<.9&&rush<15,'被子抽了一下')
})

test('翻到一半、侧着、摊着时叫醒她，都是先翻回仰面再坐起来，半路没有哪里突然一抽',async()=>{
  const said=[]
  for(const [label,when] of [['刚要侧过去',start('curl')+.6],['侧过去一大半',start('curl')+2.2],['侧睡着',start('flop')-3],['翻回来一半',start('flop')+1.8],['摊开睡着',start('tuck')-3],['正往回收',start('tuck')+1.5]]){
    const her=await night({leave:when}),body=watch()
    her.skip(when-.2)
    let before=null,last=null,quilt=0,rush=0,up=0
    while(!up&&her.time<when+12){
      her.step()
      const {cover,phase,support}=her.state
      if(support.recline<1)up=her.time
      else for(const name of joints)body.see(her.time,name,her.at(name))
      const now=quiltSheet({...cover,breath:0})
      if(before&&!up)for(let i=0;i<now.length;i+=3){
        quilt=max(quilt,Math.hypot(now[i]-before[i],now[i+1]-before[i+1],now[i+2]-before[i+2])*hz)
        if(last)rush=max(rush,Math.hypot(now[i]-2*before[i]+last[i],now[i+1]-2*before[i+1]+last[i+1],now[i+2]-2*before[i+2]+last[i+2])*hz*hz)
      }
      last=before;before=now
      if(up)assert.ok(abs(her.spin())<.1,label+'还侧着就坐起来了')
      if(her.time>when+.05)assert.notEqual(phase,'sleep',label+'叫了还在睡')
    }
    const fast=body.most('speed'),hard=body.most('force')
    said.push(label+' '+(up-when).toFixed(1)+' 秒后坐起，关节 '+say(fast,'speed')+' '+say(hard,'force')+'，被子 '+quilt.toFixed(2)+'/'+rush.toFixed(1))
    assert.ok(up,label+'叫不醒')
    assert.ok(fast.speed<1.2&&hard.force<20,label+say(hard,'force')+'抽了一下')
    assert.ok(quilt<1.5&&rush<30,label+'被子抽了一下')
  }
  console.log(said.join('\n'))
})

test('仰着时手平平地搭在被面上，侧着时两手塞在被窝里，摊开时右手和左脚伸到外面；换了睡姿身子也贴着床',async()=>{
  const her=await night(),part=name=>surface(her.bed.getObjectByName('bed_'+name),name)
  const quilt=['HeadHem','Turn','Top'].map(k=>part('Fold_'+k)),mattress=['FittedSheet','PillowFace'].map(part),up=V(0,1,0)
  const see=time=>{her.skip(time);her.dress();for(const s of [...quilt,...mattress])s.refresh()}
  // 手、脚上的每一点：有几成被子盖着，离底下的布最近、一般有多远。
  const limb=(meshes,bones,under)=>{
    const all=[]
    for(const mesh of her.pick(meshes))vertices(mesh,(p,bone)=>{if(bones.test(bone))all.push(p.clone())})
    assert.ok(all.length>50,'只量到 '+all.length+' 个点')
    const high=all.map(p=>above(under,p)).sort((a,b)=>a-b)
    return {hidden:all.filter(p=>reach(quilt,p,up,.4)<Infinity).length/all.length,low:high[0],fifth:high[Math.floor(high.length/5)]}
  }
  const hand=(side,under)=>limb(side==='L'?/^31__/:/^30__/,new RegExp('^(Hand|Index|Middle|Ring|Little|Thumb).*'+side+'$'),under)
  const foot=(side,under)=>limb(side==='L'?/^32·袜脚/:/^20·袜脚/,/./,under)
  const body=()=>Object.fromEntries([['肩',/^(25|33|34|19|21)__/,'ClavicleL',.12],['胯',/^1[02]__/,'Hips',.10]].map(([name,meshes,bone,near])=>{
    const all=gaps(her.pick(meshes),her.at(bone),near,mattress)
    return [name,[all[0],all[Math.floor(all.length*.2)]]]
  }))
  const say=(name,x)=>name+(x.length?' '+x.map(mm).join('/'):' 盖着 '+(100*x.hidden).toFixed(0)+'% 离布 '+mm(x.low))
  // 身子贴着床单：最近的地方不陷进去、也不悬着，两成的地方离床单不到三厘米。
  const lying=(label,parts)=>{for(const [name,[low,fifth]] of Object.entries(parts))assert.ok(low>-.012&&low<.012&&fifth<.03,label+name+'没有贴着床单 '+mm(low)+'/'+mm(fifth))}
  // 被子拉好以后，右手到第 3.6 秒才从被头上挪过来放下。
  see(asleep+4.5)
  const resting=hand('R',quilt),fingers=['Index','Middle','Ring','Little','Thumb'].map(f=>limb(/^30__/,new RegExp('^'+f+'0[23]R$'),quilt).low)
  console.log('仰着',say('右手',resting),'每根手指离被面 mm',fingers.map(mm).join(' '),'侧过去',her.spin().toFixed(2))
  assert.ok(resting.hidden<.02,'右手不在被子外面')
  assert.ok(resting.low>-.006&&fingers.every(x=>x>-.004&&x<.008),'手没有平平地搭在被面上')
  see(start('flop')-2)
  const tucked=['L','R'].map(side=>hand(side,mattress)),curled=['L','R'].map(side=>foot(side,mattress)),side=body()
  console.log('侧着',say('左手',tucked[0]),say('右手',tucked[1]),say('左脚',curled[0]),say('右脚',curled[1]),say('肩',side.肩),say('胯',side.胯),'侧过去',her.spin().toFixed(2))
  assert.ok(her.spin()>1.2,'没有侧过去')
  assert.ok(tucked.every(x=>x.hidden>.85),'手没有塞在被窝里')
  assert.ok(curled.every(x=>x.hidden>.98),'侧着时脚露在外面')
  lying('侧着',side)
  see(start('tuck')-2)
  const out=hand('R',mattress),inside=hand('L',mattress),bare=foot('L',mattress),warm=foot('R',mattress),flat=body()
  console.log('摊开',say('右手',out),say('左手',inside),say('左脚',bare),say('右脚',warm),say('肩',flat.肩),say('胯',flat.胯),'侧过去',her.spin().toFixed(2))
  assert.ok(out.hidden<.02&&out.low>-.004&&out.low<.008,'右手没有伸出来放在床单上')
  assert.ok(bare.hidden<.02&&bare.low>-.006&&bare.low<.01,'左脚没有伸到被子外面、搁在床单上')
  assert.ok(inside.hidden>.98&&warm.hidden>.98,'左手、右脚该在被窝里')
  lying('摊开',flat)
})

test('拉被子、翻身、起身时，两只手和被头都从脸边上让开，不蹭着、不陷进去',async()=>{
  const told=[]
  // 每隔一会儿量一次手、前臂和被头离脸最近多远，一厘米以外不细算。
  const watchFace=async(label,options,each)=>{
    const her=await night(options),one=pattern=>surface(her.pick(pattern)[0],label)
    const face=one(/^09__/),things={右手:[one(/^30__/)],左手:[one(/^31__/)],被头:['Turn','HeadHem'].map(k=>surface(her.bed.getObjectByName('bed_Fold_'+k),k))}
    const nearest={}
    let seen=0
    const look=()=>{
      seen++
      her.dress()
      face.refresh()
      for(const [name,surfaces] of Object.entries(things))for(const s of surfaces){
        s.refresh()
        for(const p of s.vs){
          if(face.root.b.distanceToPoint(p)>.01)continue
          const k=apart(face,p,.01)
          if(!(nearest[name]?.k<=k))nearest[name]={k,time:her.time}
        }
      }
    }
    each(her,(from,to)=>{for(let t=from;t<=to;t+=.1){her.to(t);look()}})
    assert.ok(seen>20,label+'只量了 '+seen+' 次')
    told.push([label,'量了 '+seen+' 次',...Object.entries(nearest).map(([name,{k,time}])=>name+' '+mm(k)+'（'+time.toFixed(1)+' 秒）')])
    for(const [name,{k,time}] of Object.entries(nearest))assert.ok(k>.004,label+'，第 '+time.toFixed(1)+' 秒'+name+'离脸只有 '+mm(k)+' 毫米')
  }
  const enter=(her,every)=>every(7,asleep)
  await watchFace('躺下拉被子',{},enter)
  await watchFace('抱着平板躺下',{tablet:true},enter)
  await watchFace('仰着叫醒',{leave:asleep+3},(her,every)=>every(asleep+3,asleep+7))
  await watchFace('翻身',{},(her,every)=>{for(const pass of turns){her.skip(start(pass));every(start(pass),start(pass)+passes[pass].long+SETTLE)}})
  for(const row of told)console.log(...row)
})

test('翻身、翻到一半叫醒时，左胳膊肘不从被子里立起来，手缩回被窝时也不从被面中间透出来',async()=>{
  const told=[]
  // 肘那一头比底下的被面高多少，最多搭在被头上，高不过半条胳膊。手和小臂露在上面、四周八毫米却都还有被子的，是从被面中间穿出来的点。
  const watchArm=async(leave,scenes)=>{
    const her=await night({leave}),arm=surface(her.pick(/^31__/)[0],'左胳膊'),quilt=['HeadHem','Turn','Top'].map(k=>surface(her.bed.getObjectByName('bed_Fold_'+k),k))
    const middle=({x,y,z})=>[[.008,0],[-.008,0],[0,.008],[0,-.008]].every(([a,b])=>above(quilt,V(x+a,y,z+b))<.03)
    for(const [label,from,long] of scenes){
      let high=-1,most=0,seen=0
      her.skip(from)
      for(let t=from;t<=from+long;t+=.1){
        her.to(t)
        // 叫醒以后只看到身子抬起来为止，再往后左手本来就要伸出来撑床。
        if(her.state.support.recline<.98)break
        her.dress()
        for(const s of [arm,...quilt])s.refresh()
        let out=0
        for(const p of arm.vs){
          const h=above(quilt,p)
          if(/^(Elbow|UpperArmTwist)/.test(p.joint)){if(h<Infinity)high=max(high,h)}
          else if(h>.0003&&h<.012&&middle(p))out++
        }
        most=max(most,out);seen++
      }
      told.push([label,'量了',seen,'次，肘最高',mm(high),'毫米，透出来',most,'个点'])
      assert.ok(seen>20,label+'只量了 '+seen+' 次')
      assert.ok(high<.045,label+'时胳膊肘立在被面上 '+mm(high)+' 毫米')
      if(leave===Infinity)assert.ok(most<12,label+'时手从被面中间透出来 '+most+' 个点')
    }
  }
  await watchArm(Infinity,turns.map(pass=>[pass,start(pass),passes[pass].long+SETTLE]))
  for(const [label,leave] of [['翻到一半叫醒',start('curl')+1.2],['侧着叫醒',start('flop')-5]])await watchArm(leave,[[label,leave,8]])
  for(const row of told)console.log(...row)
})

// 第一个开心的（joy）或不开心的（woe）梦，在第几秒做到第 age 秒。at 只要这种睡姿里做的。
const dreaming=(mood,age,at)=>{for(let idle=0;;idle+=1/hz){const now=sleeper(idle,{seed:0,limit:Infinity});if(now[mood]&&now.age>=age&&(!at||now.at===at))return asleep+idle}}
test('做到开心的梦，闭着的眼睛弯起来；做到不开心的，皱起眉头、扁着嘴。慢慢来、慢慢散，叫醒时也不会一下子换一张脸',async()=>{
  const look=async leave=>{
    const her=await night({leave}),{uniforms,vertexShader,fragmentShader}=T.ShaderLib.physical
    // 嘴和笑弯的眼睛画在皮肤的着色器里，编的时候才把这几个数交出来。
    const shader={uniforms:{...uniforms},vertexShader,fragmentShader}
    her.pick(/^09__/)[0].material.onBeforeCompile(shader)
    const {lipSize,delight}=shader.uniforms,{brows}=her.part('眉毛').material.uniforms,lids=['左','右'].map(side=>her.pick(new RegExp('^上眼睑.*'+side))[0])
    // joy 是眼睛笑弯几成，shut 是眼皮合上几成，corner 是两个嘴角比下唇正中高多少，照嘴自己的宽窄算（扁着嘴是负的），frown 是眉头皱多少，wide 是嘴咧开多宽。
    // 笑着张开嘴时上沿是平的，翘不翘要看下唇兜下去多深，所以把张开多高也算进去；嘴闭着时这一项是零。
    let before=null,jump=0
    const face=()=>{
      const now={joy:delight.value,shut:min(...lids.map(o=>o.morphTargetInfluences[o.morphTargetDictionary['闭眼']])),corner:(lipSize.value.y+lipSize.value.z)/lipSize.value.x,wide:lipSize.value.x,frown:min(brows.value.z,brows.value.w)}
      if(before)jump=max(jump,abs(now.joy-before.joy),abs(now.corner-before.corner)/1.6,abs(now.wide-before.wide)/20,abs(now.frown-before.frown))
      return before=now
    }
    return {her,face,jump:()=>jump,to(time){while(her.time<time-1e-6){her.step();face()}return before}}
  }
  const {her,face,jump,to}=await look()
  const plain=f=>f.joy<.02&&f.corner>0&&abs(f.frown)<.02
  her.skip(asleep+6)
  const calm=face(),told=[['没做梦',calm]]
  assert.ok(plain(calm)&&calm.shut>.98,'没做梦就有表情')
  for(const [mood,label] of [['joy','开心'],['woe','不开心']]){
    // 从做梦前一秒走到做完，每一帧都看。
    const go=dreaming(mood,0)
    her.skip(go-1)
    face()
    const peak=to(go+3),after=to(go+7.2)
    told.push([label,peak])
    assert.ok(peak.shut>.98,label+'的梦把眼睛睁开了')
    if(mood==='joy')assert.ok(peak.joy>.9&&peak.wide>1.5*calm.wide&&peak.corner>.2&&abs(peak.frown)<.02,'开心的梦没有笑')
    else assert.ok(peak.frown>.15&&peak.corner<-.7&&peak.joy<.02,'不开心的梦没有皱眉、扁嘴')
    assert.ok(plain(after),label+'的梦做完了表情还在')
  }
  told.push(['一帧最多变',jump()])
  for(const [mood,at] of [['joy'],['woe'],['joy','back']]){
    const when=dreaming(mood,3,at),{her,face,jump,to}=await look(when)
    her.skip(when-.1)
    face()
    const soon=to(when+1.2)
    told.push([(at==='back'?'仰着':'')+'正做着梦叫醒，一秒后',soon,'一帧最多变',jump()])
    assert.ok(soon.joy<.05&&soon.frown<.03&&soon.corner>-.15,'叫醒了还在做梦')
    assert.ok(jump()<.16,'叫醒时表情跳了一下')
  }
  for(const row of told)console.log(...row)
  assert.ok(jump()<.1,'做梦时表情跳了一下')
})

test('睡熟了头上一个接一个飘起 z，三种睡姿里都有；一翻身、一叫醒就散，醒着没有',async()=>{
  // z 的图案要有画布才画得出来。这里不画，只看有几个、在哪、多浓。
  const scene=new T.Scene(),{document}=globalThis
  delete globalThis.document
  const show=snooze(scene),marks=scene.getObjectByName('zzz').children
  globalThis.document=document
  const seen=()=>marks.filter(o=>o.visible&&o.material.opacity>.02)
  const wake=start('tuck')+passes.tuck.long+6,her=await night({leave:wake})
  const watch=(from,to)=>{
    let most=0,least=9,low=9,high=0,jump=0,last=new Map()
    her.skip(from)
    while(her.time<to){
      her.step();show(her.state.zzz)
      const now=seen(),head=her.at('Head').y
      most=max(most,now.length);least=min(least,now.length)
      for(const o of now){low=min(low,o.position.y-head);high=max(high,o.position.y);if(last.has(o))jump=max(jump,abs(o.material.opacity-last.get(o)))}
      last=new Map(now.map(o=>[o,o.material.opacity]))
    }
    return {most,least,low:+low.toFixed(3),high:+high.toFixed(3),jump:+jump.toFixed(3)}
  }
  her.to(4);show(her.state.zzz)
  assert.equal(seen().length,0,'还没睡着就有 z')
  for(const pass of ['curl','flop','tuck']){
    const go=start(pass),still=watch(go-8,go-.05),leaving=watch(go-.05,go+.65),rolling=watch(go+.65,go+passes[pass].long)
    console.log(passes[pass].from,still,'翻起来头半秒',leaving,'之后',rolling.most)
    assert.ok(still.most>=2&&still.most<=3,passes[pass].from+'睡熟了没有 z')
    assert.ok(still.low>.2&&still.high<1.1,'z 没有飘在头上')
    assert.ok(still.jump<.03&&leaving.jump<.1,'z 忽然冒出来或忽然没了')
    assert.equal(rolling.most,0,'翻着身还在飘 z')
  }
  const leaving=watch(wake-.05,wake+1),up=watch(wake+1,wake+3)
  console.log('叫醒头一秒',leaving,'之后',up.most)
  assert.ok(leaving.most>0&&leaving.jump<.1,'叫醒时 z 忽然没了')
  assert.equal(up.most,0,'醒了还在飘 z')
})
