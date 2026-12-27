// 她在屋里做每件事时脸上什么样：表情排在哪几秒、看不看你、怎么眨眼、换表情时不跳。
// 只喂钟点和站姿，不载入模型。站姿是随手写的替身，和真的动作对不对得上由 evidence/face.test.mjs 量。
import test from 'node:test'
import assert from 'node:assert/strict'
import '../alias.mjs'
const {expressive}=await import('./mien.mjs'),{bedView,bedVisit}=await import('./bed.mjs')
const {abs,hypot,max,min,round}=Math

const body={yaw:0,eyes:0,pitch:0,yawn:0,close:0,inspect:0,curl:0,knit:0}
const pose=(more={})=>({p:{x:0,y:0,z:0},yaw:0,mood:{},active:0,run:0,idleWeight:0,idleClock:0,...more})
// 从 from 秒放到 to 秒，一格一格记下来。scene 给出每一刻的姿势，a 是身子那边已经定下的表情。
function film(scene,to,{from=0,hz=60,mien=expressive()}={}) {
  const frames=[]
  for(let i=0;i<=round((to-from)*hz);i++){
    const time=from+i/hz,{a={},...rest}=scene(time)
    frames.push({time,...mien({...body,...a},{pose:pose(),time,...rest})})
  }
  return frames
}
const at=(frames,time)=>frames.reduce((best,f)=>abs(f.time-time)<abs(best.time-time)?f:best)
const during=(frames,from,to)=>frames.filter(f=>f.time>=from&&f.time<=to)
const most=(frames,key)=>max(...frames.map(f=>f[key]))
const least=(frames,key)=>min(...frames.map(f=>f[key]))

// 每件事一个替身，begin 之前站着。
const begin=1
const gesture=(name,variant)=>time=>({gesture:time<begin?null:{name,variant,at:begin}})
const seat=(site,more)=>time=>time<begin?{}:{pose:pose({visit:{site,look:1,hold:1,fade:1,clock:(time-begin)%13.1,at:time-begin,time:time-begin,restAge:time-begin,...more?.(time-begin)}})}
const screen=activity=>time=>time<begin?{}:{held:{look:1,action:{activity,t:time-begin}}}
const errand=kind=>time=>time<begin?{}:{held:{look:0,errand:{kind,at:begin},beat:{look:1,dip:0,deep:0}}}
const walking=style=>time=>({pose:pose({active:time<begin?0:1,mood:{[style]:1},run:style==='run'&&time>=begin?1:0})})
const page=kind=>({kind,row:1,u:.5,next:0,think:0,check:0})
const things={
  招手:gesture('wave'),摸小鲸:gesture('plush'),看星星:gesture('gaze'),雪景球:gesture('notice','orb'),星星灯:gesture('notice','starLight'),
  明信片:gesture('notice','artwork'),床头灯:gesture('notice','bedLight'),看别的:gesture('notice'),
  被戳:time=>({poke:time<begin?null:{at:begin}}),睡着被戳:time=>({poke:time<begin?null:{at:begin,asleep:true},a:{close:1}}),
  看书:seat('window',()=>({book:true})),看海:seat('window'),听雨:time=>({...seat('window')(time),rain:true}),
  上床:seat('bed',t=>({restAge:max(0,t-bedVisit.enter),recline:t>bedVisit.enter-.43?1:0})),醒来:seat('bed',t=>({recline:1,awake:min(1,t/1.4)})),
  画星星:seat('desk',t=>({draw:{},turn:t})),写译稿:seat('desk',()=>({draw:{work:{busy:true,page:page('write'),offer:0,turn:0,hold:{up:0}}}})),
  交稿:seat('desk',t=>({draw:{work:{busy:true,page:page('back'),offer:t,turn:0,hold:{up:1}}}})),
  ...Object.fromEntries(['view','browse','subtitles','comments','draft','comment','message','write','waitReply','reply','share'].map(k=>[k,screen(k)])),
  ...Object.fromEntries(['take','put','draw','stow'].map(k=>[k,errand(k)])),
  ...Object.fromEntries(['happy','hurry','curious','sleepy','run'].map(k=>[k+' 走',walking(k)])),
}
const films=Object.fromEntries(Object.entries(things).map(([name,scene])=>[name,film(scene,15)]))
const nothing=film(()=>({}),15)
// 两张脸差多少，按画出来看得见的多少算。
const apart=(a,b)=>hypot((a.browL-b.browL)/6,(a.browR-b.browR)/6,2*(a.knitL-b.knitL),2*(a.knitR-b.knitR),3*(a.lidL-b.lidL),3*(a.lidR-b.lidR),3*(a.arc-b.arc),
  (a.lift-b.lift)/6,(a.open-b.open)/8,(a.wide-b.wide)/6,2*(a.round-b.round),(a.cat-b.cat)/4,(a.side-b.side)/4,(a.lookX-b.lookX)/6)

test('每件事都有自己的表情，和站着没事不一样，两件事之间也不一样',()=>{
  const names=Object.keys(films)
  for(const name of names){
    const strongest=max(...films[name].map((f,i)=>apart(f,nothing[i])))
    assert.ok(strongest>1.2,`${name} 时脸上几乎没动，最多只差 ${strongest.toFixed(2)}`)
  }
  for(const [i,a] of names.entries())for(const b of names.slice(i+1)){
    assert.ok(films[a].some((f,j)=>apart(f,films[b][j])>.7),`${a} 和 ${b} 的表情一模一样`)
  }
})

test('换表情时一格一格过去，没有哪一样忽然跳一下',()=>{
  // 每样东西一格最多动多少。眼皮六十分之一秒合上三成多，已经是眨眼的快慢。
  const steps={browL:4,browR:4,knitL:.4,knitR:.4,lidL:.42,lidR:.42,arc:.3,lift:6,wide:4,open:12,round:.32,cat:2,wave:.6,side:2,skew:2,lookX:15,lookY:9,pupil:.05,shine:.06,flush:.03}
  for(const [name,frames] of Object.entries(films))for(let i=1;i<frames.length;i++)for(const key in steps){
    const jump=abs(frames[i][key]-frames[i-1][key])
    assert.ok(jump<=steps[key],`${name} 第 ${(frames[i].time-begin).toFixed(2)} 秒 ${key} 一格动了 ${jump.toFixed(2)}`)
  }
  // 手势做到一半就去走路，也是慢慢收掉的。
  const cut=film(time=>({gesture:time<begin?null:{name:'gaze',at:begin,until:2.6}}),4)
  assert.ok(most(during(cut,2.4,2.6),'open')>8)
  assert.ok(most(during(cut,2.6,2.75),'open')>4&&most(during(cut,3.6,4),'open')<1.5)
})

test('招手时先认出你，再笑开，笑得眼睛弯起来。有的时候最后眨一只眼，另一只照样睁着',()=>{
  const {招手:frames}=films
  assert.ok(at(frames,begin+.2).browL>2,'先挑一下眉')
  const laugh=at(frames,begin+1.6)
  assert.ok(laugh.arc>.6&&laugh.lidL>.9&&laugh.lidR>.9&&laugh.open>9)
  let winks=0
  for(let n=0;n<24;n++){
    const start=5+n*1.37,end=during(film(time=>({gesture:time<start?null:{name:'wave',at:start}}),start+3,{from:start}),start+2.2,start+2.9)
    const left=most(end,'lidL'),right=most(end,'lidR')
    assert.ok(right<.5)
    if(left>.8)winks++
    else assert.ok(left<.5)
  }
  assert.ok(winks>4&&winks<19,`二十四回里眨了 ${winks} 回`)
})

test('看你的时候眼珠转向镜头，镜头绕到背后就不勉强，睡着了眼珠不动',()=>{
  const look=(camera,more={})=>at(film(time=>({gesture:{name:'wave',at:0},camera,...more}),1.2),1).lookX
  const left={x:1.2,y:.6,z:2},right={x:-1.2,y:.6,z:2}
  assert.ok(look(left)>5&&look(right)<-5&&abs(look({x:0,y:.6,z:3}))<3)
  assert.ok(abs(look({x:0,y:.6,z:-2}))<3)
  assert.ok(look(left)>look(left,{pose:pose({yaw:.3})})+2,'身子转过去了，眼珠就不用转那么多')
  // 躺着看平板，看累了抬眼，也不勉强扭过来找你。
  const tablet=more=>at(film(time=>({...screen('view')(time+begin),camera:left,pose:pose(more)}),7),6.3).lookX
  assert.ok(tablet()>5&&abs(tablet({visit:{site:'bed',at:bedView.enter,restAge:9,recline:1}}))<3)
  const asleep=film(time=>({...seat('bed',()=>({recline:1}))(time+begin+20),a:{close:1}}),30)
  assert.ok(asleep.every(f=>!f.lookX&&!f.lookY))
  assert.ok(new Set(nothing.map(f=>f.lookX.toFixed(2))).size>5,'醒着的时候眼珠隔一会儿要动一下')
})

test('醒来先睁一只眼。做了不开心的梦扁着嘴',()=>{
  const {醒来:frames}=films
  const peek=during(frames,begin,begin+1.4).filter(f=>f.lidL>.7&&f.lidR<.3)
  assert.ok(peek.length>10,`只有 ${peek.length} 格`)
  assert.ok(at(frames,begin+2.5).lidL<.4)
  const dream=film(time=>({...seat('bed')(time+begin+20),a:{close:1,knit:1}}),2)
  // 嘴唇一抖一抖的，可抖得不能把嘴扯歪。
  const quiver=during(dream,1,2)
  assert.ok(most(quiver,'wave')-least(quiver,'wave')>.3&&most(quiver,'wave')<.8&&at(dream,2).lift<-4)
})

test('被戳了先一惊再瞪你一眼又笑，手上的事那一会儿让到一边',()=>{
  const {被戳:frames}=films
  assert.ok(at(frames,begin+.17).open>12&&at(frames,begin+.17).round>.4)
  const sulk=at(frames,begin+.9)
  assert.ok(sulk.knitL>.4&&sulk.lift<-4,'瞪你的时候眉头压着、嘴撅着')
  assert.ok(at(frames,begin+1.9).lift>5)
  // 正笑着看手机，戳一下照样看得出来。
  const both=film(time=>({...screen('share')(time),poke:time<2.9?null:{at:2.9}}),5)
  assert.ok(at(both,2.9+.9).lift<-3)
  // 睡着时戳她，只皱皱眉，眼皮不动。
  assert.ok(most(films.睡着被戳,'wave')>1&&most(films.睡着被戳,'open')<8&&least(films.睡着被戳,'lidL')>-.1)
})

test('时间往回走就从那一刻重新演，和头一回一样',()=>{
  const used=expressive(),scene=time=>({...things.view(time),camera:{x:.4,y:.7,z:2}})
  film(scene,12,{mien:used})
  assert.deepEqual(film(scene,6,{from:3,mien:used}),film(scene,6,{from:3}))
})

test('一个人待着时，眉眼和嘴角隔几秒自己动一下，几轮下来不重样',()=>{
  const idle=time=>({pose:pose({idleWeight:1,idleClock:time})}),frames=film(idle,3*30.14)
  const lap=n=>during(frames,n*30.14+1,(n+1)*30.14-1).map(f=>[f.lift,f.browL,f.lidL])
  const differ=(a,b)=>max(...a.map((f,i)=>hypot(...f.map((v,k)=>v-(b[i]?.[k]??v)))))
  assert.ok(differ(lap(0),lap(1))>2&&differ(lap(1),lap(2))>2)
  for(let t=0;t<90;t+=6){
    const span=during(frames,t,t+6)
    assert.ok(most(span,'browL')-least(span,'browL')+most(span,'lift')-least(span,'lift')>1.2,`${t} 秒起脸上六秒没动静`)
  }
})
