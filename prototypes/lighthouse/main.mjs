// 灯塔画室的入口，单页样屋和挂件的房间窗口都从这里打开。
// 用户触发动作时保留在途动作的收尾与落脚，切天气、相机不会重置时间。
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {layout} from './layout.mjs'
import {room} from './studio/load.mjs'
import {travelMood} from './activity/travel.mjs'
import {createMotion,gestureDurations} from './motion/index.mjs'
import {acted,contact,landed,lasting,leaving} from './motion/life/spans.mjs'
import {planWalk,floorY,canStand} from './navigation.mjs'
import {reflect} from './reflection.mjs'
import {optics} from './optics.mjs'
import {due} from './pace.mjs'
import {lighting} from './lighting.mjs'
import {studioCamera} from './camera.mjs'
import {createLantern} from './lantern-state.mjs'
import {props,keys,routine,labels,manualSite} from './activity/routine.mjs'
import {reactions} from './activity/reactions.mjs'
import {livingObjects} from './activity/objects.mjs'
import {bindUI} from './ui.mjs'
import {createGarden} from './garden/index.mjs'
import {createDuty,deviceOf,gaitOf,excuse,pressing} from './activity/duty.mjs'
import {createBelongings} from './activity/belongings.mjs'
import {createRoam,ramble,spotOf} from './activity/roam.mjs'
import {snooze} from './activity/snooze.mjs'
import {release,releaseContext} from '@desk/room3d/release.mjs'
const vec=(...a)=>new T.Vector3(...a)
const toVector=a=>vec(...a)
const day=['sunset','night','rain']
const toLook={plush:toVector(layout.contact.plush.top),gaze:toVector(layout.whale),desk:vec(-2.22,.41,-.07),bed:vec(2,.55,-.40),window:vec(-.3,1.2,-3)}
const defaultStyle={plush:'curious',window:'curious',gaze:'happy',desk:'daily',bed:'sleepy'}
// 捧手机、看视频和给你看分享都站在屋子中间，面朝镜头。
const stand={...layout.start,face:true}
// 推开门时她已经忙到哪一步。单位为秒，从到位算起，镜头也在这之前靠近。
const poised={desk:8.7,bed:15.6,window:7.4,device:1.1}

// assets(名字) 给出模型的 ArrayBuffer。单页不传 host，行为和原来一样。
// 挂件传 host：canvas 画布、parent 控件挂在哪、still 减弱动态、social 手机和平板的姿势、
// report 动作做到哪一步、mood 当下的走姿、above 头顶在画布的哪里、poke 戳她、growth 成长、laptop 笔记本、lamp 按了灯、fail 画面坏了，
// keep 你自己挑的走姿、自主生活、灯和天色，还有平板和手机放在哪、桌上的译稿写到哪。窗口藏久了会收回画面，重开时照着它接着用。
export async function start(assets,host={}) {
  const canvas=host.canvas??document.querySelector('#stage')
  const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'})
  const off=new AbortController(),owned=[]
  let closed=false
  function dispose({afterPresent=false}={}) {
    if(closed)return
    closed=true
    off.abort()
    for(const free of owned.reverse())free()
    renderer.dispose()
    releaseContext(renderer,afterPresent)
  }
  try{return {...await studio(assets,host,{canvas,renderer,owned,signal:off.signal}),dispose}}
  catch(error){dispose();throw error}
}

async function studio(assets,host,{canvas,renderer,owned,signal}) {
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(48,1,.025,160)
  const parts={}
  let actorModel
  owned.push(()=>release(scene,actorModel?.scene,...Object.values(parts)))
  const light=lighting(scene,renderer)
  const probe=reflect(scene,renderer)
  const loader=new GLTFLoader()
  actorModel=await loader.parseAsync(await assets('actor'),'')
  const walls=[],targets=new Map(),registrations=[]
  function register(object,key,opt={}) {
    if(!object) throw Error('未找到场景模型 '+key)
    if(key==='wall') {
      walls.push({object,...opt})
      return
    }
    targets.set(object,key)
    registrations.push({object,key})
  }
  const art=await room({scene,assets,layout,renderer,register,parts})
  const {plush}=art
  const keep=host.keep??{}
  const objects=livingObjects(scene,registrations,lamps=>{keep.lamps=lamps;host.lamp?.()})
  const actor=createMotion({scene,parts,model:actorModel,layout,planWalk,floorY,plush,response:reactions(objects),social:host.social,keep})
  owned.push(()=>actor.dispose())
  const life=routine(),duty=createDuty(host.report),roam=createRoam(),zzz=snooze(scene)
  const belongings=host.social?createBelongings(keep,{clock:host.clock}):null
  // 单页里没有平板和手机，空架子也收起来。
  if(!belongings)scene.getObjectByName('desk_Stands').visible=false
  light.prepare()
  const reflections=await probe
  const draw=optics(renderer,scene,camera)
  const penStand=scene.getObjectByName("画桌的铅笔与笔座")
  if(penStand) register(penStand,"desk")
  const island=parts.coast.getObjectByName('coast_Island')
  const photo=studioCamera(camera,walls,registrations,island)
  const exteriorTargets=registrations.filter(x=>x.key==='exterior').map(r=>r.object)
  const openTower=exteriorTargets.concat(parts.bed,parts.tower,parts.bay,parts.desk,parts.plush)
  const ui=bindUI(action,chosen=>{keep.style=style=chosen;life.renew(time)},{parent:host.parent,extra:host.laptop?['laptop']:[],guide:host.guide,style:keep.style})
  owned.push(ui.remove)
  const garden=createGarden({scene,hud:ui.group,host,signal,assets,loader,island})
  owned.push(garden.dispose)
  let quiet
  const weather={sunset:1,night:0,rain:0}
  let sky='sunset',stars=0,time=0,paused=false,style=keep.style??'auto'
  let pose={...layout.start,moving:false},target=null,goal=null,gesture={name:'wave',at:0,auto:true},focus=null
  let pendingView=null,manual=false,settling=false
  let intent=null,lastAction=-1,previousIsland=false
  let last=performance.now(),frame=0,lost=false
  // 挂件说的作息和连线。断线或暂停时她照常站着，只是不自己找事做。
  const rest={asleep:null,offline:false,suspended:false}
  let running=false,held=false,flinch=null
  // 捧着平板正走的这一圈，走完歇到什么时候。
  let lap=null,strollAt=0
  // 正要去拿、去放的那一样。
  let errand=null,tidying=false
  const ray=new T.Raycaster()
  const marker=new T.Group()
  const gold=new T.MeshBasicMaterial({color:0xffdb85,transparent:true,depthWrite:false,toneMapped:false})
  for(const [inner,outer] of [[0,.017],[.084,.094]]) {
    const ring=new T.Mesh(new T.RingGeometry(inner,outer,42),gold)
    ring.rotation.x=-Math.PI/2
    marker.add(ring)
  }
  marker.visible=false
  scene.add(marker)
  // 细小接触影跟鞋底，脱在地上的鞋也有，主体投影由真实网格计算。
  const shade=document.createElement('canvas')
  shade.width=shade.height=64
  const paint=shade.getContext('2d')
  const grad=paint.createRadialGradient(32,32,0,32,32,32)
  grad.addColorStop(0,'rgba(6,4,3,1)');grad.addColorStop(.38,'rgba(11,8,6,.81)');grad.addColorStop(.70,'rgba(14,10,9,.24)');grad.addColorStop(1,'rgba(17,13,11,0)')
  paint.fillStyle=grad;paint.fillRect(0,0,64,64)
  const texture=new T.CanvasTexture(shade)
  const footShadows=['ShoeL','ShoeR'].map(id=>{
    const shoe=actor.root.getObjectByName(id)
    const pad=new T.Mesh(new T.PlaneGeometry(.29,.415),new T.MeshBasicMaterial({map:texture,depthWrite:false,transparent:true,toneMapped:false}))
    pad.userData.passThrough=true;pad.rotation.order='YXZ';pad.rotation.x=-Math.PI/2
    scene.add(pad)
    return ()=> {
      const p=shoe.localToWorld(vec(0,.22,0)),heel=shoe.getWorldPosition(vec())
      const height=floorY(p.x,p.z)
      pad.position.set(p.x,height+.003,p.z)
      pad.rotation.y=shoe.position.lengthSq()?Math.atan2(p.x-heel.x,p.z-heel.z):pose.yaw
      pad.material.opacity=.84*(1-T.MathUtils.smoothstep(p.y-height,.072,.161))
    }
  })
  function grounding(width,depth,opacity) {
    const pad=new T.Mesh(new T.PlaneGeometry(width,depth),new T.MeshBasicMaterial({map:texture,depthWrite:false,transparent:true,opacity,toneMapped:false}))
    pad.rotation.x=-Math.PI/2
    pad.userData.passThrough=true
    scene.add(pad)
    return pad
  }
  const ambientShade=grounding(.74,.54,.398)
  const cast=grounding(.63,1.34,.41)
  cast.rotation.order='YXZ'
  cast.rotation.y=-.172
  const seat=registrations.find(p=>p.key==='stool')?.object
  if(seat) {
    const shade=grounding(.81,.72,.43)
    shade.position.set(layout.stool.x,.004,layout.stool.z)
    const pads=Array.from({length:4},(_,i)=>{
      const a=i*Math.PI/2+.38
      const pad=grounding(.115,.118,.9)
      pad.position.set(layout.stool.x+layout.stool.legCenter*Math.cos(a),.005,layout.stool.z+layout.stool.legCenter*Math.sin(a))
      return pad
    })
    footShadows.push(()=>{for(const p of [shade,...pads]) p.visible=seat.visible})
  }
  const lantern=createLantern((n,on)=>{stars=n;ui.phase(n,on)})
  ui.phase(0);ui.sky(sky)
  if(keep.daily===false)ui.daily(life.toggle(0))
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(w<1||h<1) return
    renderer.setDrawingBufferSize(w,h,Math.min(2,Math.max(1,devicePixelRatio),Math.sqrt(2100000/(w*h))))
  }
  resize()
  window.addEventListener('resize',resize,{signal})
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();lost=true
    if(host.fail)return host.fail(Error('显卡收回了画面'))
    ui.notice('画面正在恢复…',60000)
  },{signal})
  canvas.addEventListener('webglcontextrestored',()=>{light.prepare();lost=false;last=performance.now();ui.notice('')},{signal})
  function setView(view,keyboard=false) {
    manual=false
    pendingView=null;settling=false
    photo.go(view)
    garden.open(view==='garden',keyboard)
  }
  function pause(v) {
    paused=v;ui.pause(v)
    if(paused) ui.notice('已暂停，可拖动绕看')
    else ui.notice('')
  }
  let travel
  // task.auto 是她自己的安排，task.job 是挂件交来的事。两样都不出提示，也不抢你拖好的镜头。
  function aim(name,where,task={}) {
    const quiet=!!(task.auto||task.job)
    if(paused&&!quiet)pause(false)
    if(!quiet){duty.yield(time);belongings?.dismiss()}
    if(name && name!=='notice'){
      // 自主去程被用户接管时只换抵达后的安排，保持当前路线和步态。
      if(goal===name){
        if(task.job)intent=task
        else if((intent?.auto||intent?.job) && !task.auto){
          intent=task
          manual=false
          pendingView=name
          ui.notice(labels[name],1700)
        }
        return
      }
      // 起身后按钮已允许再次选择。旧姿态继续收尾，新意图等站稳再执行。
      if(!goal && !pose.returning && gesture?.name===name && gesture.until===undefined)return
    }
    lap=null
    if(name!=='gaze' && name!=='invite')lantern.handle('leave',time)
    // 捧着平板换地方看，到了才放下。
    if(gesture&&!task.carry)gesture.until??=time
    travel=travelMood(name,pose,where)
    goal=name;target=where;focus=name;intent=task
    settling=!!pose.busy
    const story=name==='gaze'||name==='invite'
    const view=task.view??(name==='invite'?'lamp':name)
    pendingView=null
    if(name){
      if(!quiet)manual=false
      // 你正在塔外或俯看时，她自己去忙，不把镜头拉回来。
      if(!manual&&!(task.job&&(photo.outside||photo.mode==='map'))){
        if(story && !settling)photo.go('lamp')
        else if(!settling && !task.carry && photo.mode!=='home' && photo.mode!==view)photo.go(photo.mode==='desk'&&name==='plush'?'corridor':'home')
        pendingView=view
      }
      if(!quiet && !story)ui.notice(task.text??labels[name],1700)
    }else{
      if(!settling && photo.mode!=='map' && !photo.outside && !manual)setView('home')
      ui.notice('')
    }
  }
  function leave(){
    const name=gesture?.name??pose.site
    if(gesture?.job?.site==='bed')duty.rouse(time)
    // 没有新去处时，先从家具前方走到空地站稳。自主安排在离席后恢复。
    aim(null,null)
    ui.notice(name==='bed'?'慢慢醒来…':name==='window'?'准备起身…':name==='desk'?'收好画笔…':'',1350)
  }
  function action(key,p,auto=false){
    if(key==='garden-bed')return garden.select(p)
    if(key==='garden')return setView(photo.mode==='garden'?'home':'garden',p===true)
    if(!auto)life.renew(time)
    if(!auto&&photo.outside&&(props.includes(key)||['bed','plush','window','book','desk','story'].includes(key)))setView('home')
    if(day.includes(key)){ui.sky(keep.sky=sky=key);return}
    if(key==='pause')return pause(!paused)
    if(key==='daily'){
      const on=keep.daily=life.toggle(time);ui.daily(on)
      ui.notice(on?'让啾啾自己安排吧':'自主生活已暂停')
      return
    }
    if(key==='island')return setView(photo.outside?'home':'island')
    if(key==='home'||key==='map')return setView(key)
    if(key==='exterior')return setView('home')
    if(key==='laptop')return host.laptop?.()
    if(key==='actor'&&host.poke)return poke()
    if(props.includes(key)){
      if(paused)pause(false)
      // 她正要去做、手里正做着这一样，再点一次不用从头来。灯要等手真的碰过了，才算又点一次。
      const same=goal?goal==='notice'&&intent.variant===key:gesture?.variant===key&&gesture.until===undefined&&(key==='artwork'||gesture.respondAt!=null)
      if(same&&key!=='orb')return
      const occupied=duty.busy||gesture?.job||pose.busy||goal||stars===2||gesture?.name==='gaze'||gesture?.name==='plush'
      const wait=!occupied&&key!=='artwork'
      const effect=objects.hit(key,time,p,wait)
      if(!effect)return
      const {where,point,text}=effect
      // 在寝具、书本和笔仍受力时，操作灯具不会突然把她叫离座位。
      if(occupied){
        if(!auto)ui.notice(text,1450)
        return
      }
      return aim('notice',where,{auto,point,text:key==='artwork'?labels[key]:text??labels[key],wait,variant:key,view:key==='bedLight'?'bed':'cabinet'})
    }
    // 译稿、来信和要给你看的分享先做完。灯、天色和镜头随时能动。
    if(duty.busy&&!auto&&key!=='actor')return ui.notice(excuse(duty.activity),1700)
    if(['story','lamp','star','whale'].includes(key)){
      if(paused)pause(false)
      const event=lantern.handle(key,time,gesture?.name==='gaze'||goal==='gaze')
      if(!event && key==='lamp' && stars===3)ui.notice('等她看完这颗星吧',1200)
      if(event==='lamp'||event==='show'){
        if(event==='lamp'&&(pose.busy||goal||pose.moving||gesture?.hold||Math.hypot(pose.x-.5,pose.z-.1)>.64)){
          aim('invite',{...layout.start,face:true})
        }else if(!pose.busy)setView('lamp')
        ui.notice('两颗星亮了，试试旁边的空心星')
      }
      if(event==='join')aim('gaze',layout.spots.gaze)
      return
    }
    if(key==='stool')key='desk'
    if(key==='book')key='window'
    if(key==='actor'&&gesture&&['bed','window','desk','plush'].includes(gesture.name))key=gesture.name
    if(layout.spots[key]){
      if(paused)pause(false)
      if(!auto&&!pose.returning&&key===gesture?.name && !goal && gesture.until===undefined && time-lastAction>.35){
        lastAction=time
        if(gesture.variant!=='tablet')return leave()
        // 她正在那儿看视频，你点的是上床睡觉或窗边读书。床上就地睡下，窗边先收好平板再拿书。
        if(key==='bed'){
          duty.yield(time)
          Object.assign(gesture,{job:null,variant:null})
          return ui.notice(labels.bed,1700)
        }
        gesture.until=time
      }
      if(!auto)lastAction=time
      return aim(key,layout.spots[key],{auto,variant:key==='window'?(sky==='rain'?'rain':auto?'sea':'read'):null})
    }
    if(key==='floor'&&canStand(p))return aim(null,{x:p.x,z:p.z})
    if(key==='actor'){
      if(paused)pause(false)
      if(!gesture && !pose.busy && !goal && !pose.moving && !errand){gesture={name:'wave',at:time};focus=null}
      else if(pose.moving||errand)ui.notice('等我站稳再打招呼')
      return
    }
    if(key==='floor')ui.notice('这里有点挤，换块空地吧')
  }
  // 戳她只叠一小段回应，不改去处，也不打断手上的事。闲着时照旧招手，睡着时连戳三下才起来。
  const dozing=()=>pose.site==='bed'&&(pose.phase==='sleep'||pose.phase==='roll')
  function poke(){
    const asleep=dozing()
    const woke=host.poke({asleep,activity:duty.job?.activity??null})
    if(paused)return
    if(woke){
      duty.rouse(time)
      if(gesture?.name==='bed'&&gesture.until===undefined)leave()
    }
    if(!gesture&&!goal&&!pose.busy&&!pose.moving&&!errand){gesture={name:'wave',at:time};focus=null}
    else flinch={at:time,asleep:asleep&&!woke}
  }
  // 译稿、来信、看视频和睡觉由挂件告诉她。手上那一步先收好，再接过去。
  function serve(){
    const current=goal?intent:gesture?.until===undefined?gesture:null
    const busy=!!(goal||gesture||pose.busy||pose.moving)||stars===2||(stars===3&&!lantern.visible)
    const here=!goal&&!pose.returning?current:null
    const {job,leave:done}=duty.next({time,asleep:rest.asleep,busy,own:current?!!current.auto:!!errand||!!target?.back,cosy:here?.variant==='tablet'})??{}
    const watching=job?.site==='device'&&!pressing(job.activity)
    const ready=!!job&&here?.job===job&&!!pose.told?.ready
    let place=roam.step(time,watching,ready)
    if(done&&current?.job===done)return aim(null,null,{auto:true})
    if(!job)return
    // 正在那儿睡觉或看书时来了视频，起来换一处看。
    if(watching&&here?.name===place&&here.variant!=='tablet')place=roam.skip()
    const site=job.site==='device'?spotOf(place):job.site
    // 捧着平板走到半路来了信，或者要给你看，先收好，回屋子中间面朝你。
    const astray=site==='device'&&!watching&&Math.hypot(pose.x-stand.x,pose.z-stand.z)>.05
    // 手里拿的不是这件事要用的，或者东西还放在别处，先去换过来。小兜里的手机站定了就能掏。
    const swap=!!belongings&&site==='device'&&!belongings.handy(deviceOf(job.activity))
    if(here?.name===site&&!astray&&!swap){
      // 已经坐在纸前、躺好或捧着手机，就地接着做，不起身重来。躺着看困了也就地睡。
      if(here.job!==job)Object.assign(gesture,{job,hold:true,auto:false})
      if(job.site==='bed')gesture.variant=null
      if(watching)wander(place==='stroll',ready)
      return
    }
    if(goal===site&&intent.job===job)return
    if((astray||swap)&&here){
      gesture.until=time
      if(!manual&&photo.mode==='device')photo.go('home')
    }
    aim(site,site==='device'?stand:layout.spots[site],{job,view:site,
      variant:watching&&site!=='device'?'tablet':null,carry:watching&&ready&&here.name==='device'})
  }
  // 站累了捧着平板绕屋子中间走一圈，停下看一会儿再走。
  function wander(on,ready){
    if(!on){if(lap)lap=target=null;return}
    if(lap&&(pose.target!==lap||pose.moving)){strollAt=time+3.4;return}
    if(!ready||(lap&&time<strollAt))return
    target=lap={x:pose.x,z:pose.z,trail:ramble}
    if(!manual&&photo.mode==='device')photo.go('stroll')
  }
  function findHit(x,y) {
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera({x:(x-rect.left)/rect.width*2-1,y:1-(y-rect.top)/rect.height*2},camera)
    if(photo.mode==='garden'){
      const index=garden.pick(ray)
      return index==null?null:{key:'garden-bed',point:index}
    }
    if(photo.shell){
      return ray.intersectObjects(photo.interior?openTower:exteriorTargets,true).length?{key:'exterior'}:null
    }
    let hit
    const objects=[]
    scene.traverseVisible(node=>{
      if(node.isMesh && !node.isSkinnedMesh && node.parent!==marker && node.material?.visible!==false) objects.push(node)
    })
    for(const h of ray.intersectObjects(objects,false)) {
      let key,pass=false
      for(let a=h.object;a;a=a.parent) {
        if(a.userData.passThrough && !targets.has(a)) pass=true
        key??=targets.get(a)
      }
      // 雪景球的外壳就是可点的实物。窗玻璃、光晕等仍可透选。
      if(pass && key!=='orb')continue
      if(key==='desk'&&host.laptop&&art.laptop.containsPoint(h.point))key='laptop'
      if(key) {hit={key,point:h.point,distance:h.distance};break}
      if(!h.object.material.transparent) {hit={key:'other',distance:h.distance};break}
    }
    // 只在落点前面有真实人物网格时拦截，头发间的空隙可点地。
    let covered=false
    actor.root.traverseVisible(mesh=>{
      if(covered || !mesh.isSkinnedMesh) return
      mesh.computeBoundingSphere()
      covered=ray.intersectObject(mesh,false).some(i=>i.distance<(hit?.distance??Infinity))
    })
    return covered?{key:'actor'}:hit
  }
  function moveView(dx=0,dy=0,zoom=1) {
    stopHover()
    life.renew(time);manual=true;pendingView=null
    photo.adjust(dx,dy,zoom)
  }
  let hover=null
  function stopHover(){
    clearTimeout(hover);canvas.title='';canvas.style.cursor=''
  }
  function reveal(e){
    stopHover()
    if(e.pointerType!=='mouse'||e.buttons)return
    hover=setTimeout(()=>{
      const key=findHit(e.clientX,e.clientY)?.key
      const id=key==='book'?'window':key==='stool'?'desk':key
      const title=id==='garden-bed'?'照料菜箱':id==='exterior'?'回到屋里':id==='actor'&&host.poke?'戳戳她，右键看成长':id&&ui.title(id)||labels[id]
      if(title){canvas.title=title;canvas.style.cursor='pointer'}
      else if(id==='floor')canvas.style.cursor='crosshair'
    },130)
  }
  canvas.addEventListener('pointerleave',stopHover,{signal})
  owned.push(stopHover)
  const touches=new Map()
  let drag=false
  function pinch() {
    const [a,b]=[...touches.values()]
    return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0) return
    stopHover();ui.dismiss();life.renew(time);canvas.setPointerCapture(e.pointerId)
    const ptr={x:e.clientX,y:e.clientY}
    touches.set(e.pointerId,ptr)
    drag=touches.size>1
  },{signal})
  canvas.addEventListener('pointermove',e=>{
    const ptr=touches.get(e.pointerId)
    if(!ptr)return reveal(e)
    const dx=e.clientX-ptr.x,dy=e.clientY-ptr.y
    if(!drag && Math.hypot(dx,dy)<5) return
    stopHover();drag=true
    const before=pinch()
    ptr.x=e.clientX;ptr.y=e.clientY
    if(touches.size===1) moveView(-dx*5/canvas.clientWidth,dy*2.32/canvas.clientHeight)
    else if(before>0) moveView(0,0,before/Math.max(.5,pinch()))
  },{signal})
  for(const kind of ['pointercancel','lostpointercapture']) canvas.addEventListener(kind,e=>touches.delete(e.pointerId),{signal})
  canvas.addEventListener('pointerup',e=>{
    if(!touches.delete(e.pointerId) || drag) return
    const h=findHit(e.clientX,e.clientY)
    if(h) action(h.key,h.point)
  },{signal})
  if(host.growth)canvas.addEventListener('contextmenu',e=>{
    e.preventDefault()
    if(findHit(e.clientX,e.clientY)?.key==='actor'&&!host.growth())ui.notice('还没有读到她的成长记录。')
  },{signal})
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    moveView(0,0,Math.exp(T.MathUtils.clamp(e.deltaY*.0015,-.33,.33)))
  },{passive:false,signal})
  addEventListener('keydown',e=>{
    if(held||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.target.tagName==='SELECT') return
    if(e.repeat&&(keys[e.key]||['i','I','g','G',' ','h','H'].includes(e.key)))return
    if(e.key==='Escape'){ui.dismiss();garden.dismiss();return}
    if(keys[e.key]){ui.dismiss();return action(keys[e.key])}
    if(e.key==='i'||e.key==='I')return action('island')
    if(e.key==='g'||e.key==='G'){ui.dismiss();return action('garden',true)}
    if(e.key==='h'||e.key==='H') return ui.hide()
    if(e.key==='0'||e.key==='Home') return action('home')
    if(e.key==='1') return action('map')
    if(e.code==='Space' && e.target.tagName!=='BUTTON') {e.preventDefault();return action('pause')}
    if(e.key==='ArrowRight'||e.key==='ArrowLeft') {e.preventDefault();moveView(e.key==='ArrowRight'?.3:-.3)}
    if(e.key==='ArrowUp'||e.key==='ArrowDown') {e.preventDefault();moveView(0,e.key==='ArrowUp'?.11:-.11)}
    if(e.key==='+'||e.key==='=') moveView(0,0,.9)
    if(e.key==='-') moveView(0,0,1.1)
  },{signal})
  const cuePoint=vec()
  function cue() {
    const elt=ui.cue
    if(stars===3 || manual || photo.mode==='map' || (photo.mode!=='lamp' && photo.mode!=='home')) {
      elt.hidden=true;return
    }
    const p=cuePoint.fromArray(stars===0?layout.lamp:layout.star).project(camera)
    elt.hidden=Math.abs(p.x)>.98||Math.abs(p.y)>.91||p.z< -1||p.z>1
    if(!elt.hidden) {elt.style.left=(p.x+1)*50+'%';elt.style.top=(1-p.y)*50+'%'}
  }
  // 挂件的气泡挂在她头顶上。她不在画面里时报 null。
  const crown=vec(),skull=actor.root.getObjectByName('Head')
  function above() {
    const p=skull.getWorldPosition(crown)
    p.y+=.6
    p.project(camera)
    const seen=photo.interior&&!photo.shell&&Math.abs(p.x)<1&&p.y>-1&&p.z<1
    host.above(seen?{x:(p.x+1)*.5*canvas.clientWidth,y:(1-p.y)*.5*canvas.clientHeight}:null)
  }
  // 该拿的先拿，该放的先放，路上顺便做完，再去原来要去的地方。
  function chores(){
    if(paused)return
    // 事情办完了还站在桌边、床边、柜子跟前，回屋子中间来。
    const stranded=()=>!errand&&!goal&&!target&&!gesture&&!pose.busy&&!pose.moving&&!canStand(pose)
    const back=()=>{
      target={...stand,back:true}
      if(!manual&&['cabinet','bed'].includes(photo.mode))photo.go('home')
    }
    if(!belongings){if(stranded())back();return}
    const doing=goal?intent:gesture?.until===undefined?gesture:null
    const free=!goal&&!gesture&&!pose.busy&&(!pose.moving||belongings.busy)&&!duty.job&&stars!==2
    errand=belongings.step({time,at:pose,goal,next:goal?target:null,free,
      need:deviceOf(doing?.job?.activity),
      clear:!pose.busy&&(!gesture||gesture.name==='device'&&!pose.told?.action),
      there:!pose.moving&&pose.target&&Math.hypot(pose.target.x-pose.x,pose.target.z-pose.z)<.004?pose.target:null,
      still:!pose.moving,
      alone:life.enabled&&!rest.asleep&&!rest.offline&&!rest.suspended})
    if(errand?.target&&gesture)gesture.until??=time
    if(errand&&belongings.cleaning&&!tidying)ui.notice('先把东西放回原处',1700)
    tidying=belongings.cleaning
    if(stranded())back()
  }
  function startActivity(offset=0){
    if(goal!=='invite')gesture={name:goal,at:time-offset,hold:!!intent?.job||manualSite(goal)&&!intent?.auto,
      variant:intent?.variant,point:intent?.point,auto:!!intent?.auto,job:intent?.job??null,
      respondAt:intent?.wait?time+contact(intent.variant):null}
    // 这一下是要开灯还是关灯，她脸上的样子不一样。
    if(gesture?.name==='notice')gesture.lit=objects.lit(gesture.variant)===false
    if(offset)gesture.resume=true
    goal=null
  }
  function update(dt) {
    if(!paused)serve()
    const auto=(goal&&(intent?.job?gaitOf(intent.job.activity):travel))||host.mood?.()||defaultStyle[focus]||'daily'
    chores()
    const blocked=paused||ui.panel||photo.outside||photo.mode==='map'||!!errand||!!belongings?.held||!!belongings?.untidy||!!gesture||!!goal||pose.busy||pose.moving||stars===2||(stars===3&&!lantern.visible)||
      !!duty.job||rest.asleep||rest.offline||rest.suspended
    // 捧着平板走时步子放慢，你挑的走姿等她放下再用。
    const ambling=gesture?.name==='device'&&gesture.until===undefined&&(lap||intent?.carry)
    // 怀里抱着平板也不小跑，裙摆甩起来会撞上它，改成快步走。
    const chosen=ambling?'amble':style==='auto'?auto:style,walk=chosen==='run'&&belongings?.things.tablet==='hand'?'hurry':chosen
    const spontaneous=life.next(time,sky,blocked)
    if(spontaneous)action(spontaneous,null,true)
    if(gesture) {
      const duration=lasting(gesture,gestureDurations[gesture.name])
      if((!gesture.hold && time>=gesture.at+duration) || time>=gesture.until+leaving(gesture)) {
        if(gesture.name==='gaze' && stars===3 && gesture.until===undefined) ui.phase(3,true,true)
        if((['desk','window','bed'].includes(gesture.name)||acted(gesture)) && !goal && gesture.until===undefined)target=null
        gesture=null
      }
    }
    if(gesture?.respondAt!=null&&landed(gesture)&&time>=gesture.respondAt){
      const text=objects.trigger(gesture.variant,time)
      if(!gesture.auto)ui.notice(text,1320)
      gesture.respondAt=null
    }
    // 自然结束的坐卧活动已开始起身。丢掉原来进场的目标，另点地板、换活动或重选原位都保留。
    if(pose.returning && !goal && gesture && gesture.until===undefined && !gesture.hold &&
      gesture.name===pose.site && target===layout.spots[gesture.name])target=null
    pose=actor.update({time,dt,target:errand?.halt?null:errand?.target??target,things:belongings?.things,errand:errand?.at!=null?errand:null,reenter:intent?.auto?null:goal,weather,sky,style:walk,gesture,poke:flinch,
      lookAt:gesture?.point??toLook[gesture?.name]??null,cameraPosition:camera.position})
    // 起身后又选回原位，等双脚和手都回到入座前的姿势，从这一刻重入。后到的别处指令照常改道。
    if(pose.reenter && goal===pose.reenter.site && !intent?.auto && target===layout.spots[goal]){
      settling=false
      if(pendingView && !manual)photo.go(pendingView)
      pendingView=null
      startActivity(pose.reenter.offset)
    }
    // 中途改道时保留旧动作关联的实物，直到手放开或身体完全离席。
    pose.interaction=pose.site??gesture?.name
    pose.using=errand?.on??null
    if(gesture?.name==='notice'){
      pose.variant=gesture.variant
      pose.inspectAge=time-gesture.at
      pose.inspectFor=lasting(gesture,gestureDurations.notice)
      pose.leaving=gesture.until!==undefined
    }
    if(settling && !pose.busy) {
      settling=false
      if(!manual && !photo.outside && photo.mode!=='map') photo.go(goal==='gaze'||goal==='invite'?'lamp':goal==='plush'?'corridor':'home')
    }
    if(!pose.busy && goal && target && pose.target===target && pose.reachable) {
      const d=Math.hypot(target.x-pose.x,target.z-pose.z)
      if(pendingView && !manual && d<(pendingView==='desk'?.91:.68)) {
        photo.go(pendingView);pendingView=null
      }
      if(!pose.moving && d<.003){
        if(!gesture)startActivity()
        else gesture.until??=time
      }
    }
    if(!pose.busy && errand?.target && !pose.reachable)belongings.giveUp(time)
    else if(!pose.busy && target && !pose.reachable) {target=null;goal=null;ui.notice('换块空地吧')}
    ui.site(!goal&&gesture?.until===undefined&&!pose.returning&&!duty.busy&&gesture?.variant!=='tablet'?gesture?.name:null)
    marker.visible=!!target&&pose.moving&&!pose.busy&&!goal&&!lap&&!errand&&!target.back
    if(marker.visible) {
      marker.position.set(target.x,.015,target.z)
      marker.scale.setScalar(1+.09*Math.sin(time*5.5))
    }
    const feet=!(pose.seated||pose.cover?.weight>0)
    ambientShade.visible=cast.visible=feet
    ambientShade.position.set(pose.x,.0125,pose.z)
    cast.position.set(pose.x-.066,.012,pose.z+.38)
    cast.material.opacity=.061+.247*weather.sunset
    for(const fn of footShadows) fn()
  }
  function render(dt,present=true) {
    if(lost) return
    const delta=paused?0:dt
    time+=delta
    ui.tick(dt)
    for(const name of day) weather[name]+=(Number(name===sky)-weather[name])*(1-Math.exp(-dt*3.3))
    update(delta)
    const age=gesture && gesture.until===undefined ? time-gesture.at : 0
    // 去菜地时收起尚未选中的空星，否则等待超时会自动把镜头拉回灯前。
    if(photo.mode==='garden' && lantern.phase===2){lantern.handle('leave',time);ui.notice('')}
    const event=lantern.update(time,!pose.busy && !pose.moving && !goal,gesture?.name==='gaze'?age:0)
    if(event==='join') aim('gaze',layout.spots.gaze)
    if(event==='hint') ui.notice('最后一颗星，留给你。')
    if(event==='glow') ui.notice('看，是一头小鲸鱼！',1800)
    // 写译稿时镜头一直停在桌边特写，不随画一颗星的时长退回去。
    photo.frame(dt,canvas.clientWidth/canvas.clientHeight,pose,gesture?.name==='desk'?gesture.job?Math.min(age,8):age:0,canvas.clientHeight)
    garden.frame(dt,photo,weather)
    if(host.gardenQuiet && present){
      const occupied=!!(dozing()||pose.busy||duty.job||goal||gesture||errand||rest.asleep||rest.offline||rest.suspended)
      if(quiet!==occupied)host.gardenQuiet(quiet=occupied)
    }
    actor.root.visible=photo.interior
    zzz(photo.interior?pose.zzz:null)
    if(previousIsland!==photo.outside){previousIsland=photo.outside;ui.outside(previousIsland)}
    const atWindow=gesture?.name==='window' && gesture.until===undefined && pose.phase==='watch'
    const frameState={time,dt:delta,weather,sky,windowRain:atWindow && sky==='rain',stars:lantern.visible,camera,gesture,pose}
    art.update(frameState)
    objects.update(frameState)
    light.update(weather)
    if(!present) return
    reflections(weather)
    light.shadow(pose)
    draw()
    cue()
    if(host.above)above()
    // 画好这一帧才回报。对方可能立刻交来下一件事。
    for(const phase of ['ready','complete'])if(pose.told?.[phase])duty.tell(phase)
  }
  // 躺着睡或捧着平板看久了，画面动得慢，帧率减半。翻身时照常。
  const calm=()=>gesture?.job&&!duty.busy&&time-gesture.at>14&&pose.phase!=='roll'
  function tick(now) {
    frame=requestAnimationFrame(tick)
    if(document.hidden || lost) return
    const d=(now-last)/1000
    if(!due(d,garden.pouring||!paused&&(pose.moving||errand||gesture&&!calm()))) return
    last=now
    try{render(Math.min(.10,d))}
    catch(error){
      if(!host.fail)throw error
      cancelAnimationFrame(frame);host.fail(error)
    }
  }
  function run(){
    cancelAnimationFrame(frame)
    if(!running||held)return
    last=performance.now();frame=requestAnimationFrame(tick)
  }
  owned.push(()=>{running=false;cancelAnimationFrame(frame)})
  document.addEventListener('visibilitychange',()=>{last=performance.now();touches.clear()},{signal})
  photo.frame(0,canvas.clientWidth/canvas.clientHeight,pose)
  // 挂件先说她在忙什么再开门。手上有事就把路上那段走完，推开门她正写着、看着或睡着。
  function open(){
    // 天色和灯一开门就是该有的样子，不从默认的夕照慢慢变过来。
    for(const name of day)weather[name]=Number(name===sky)
    objects.update({time,dt:1,gesture})
    const task=duty.next({time,asleep:rest.asleep})?.job
    if(task&&!pressing(task.activity))roam.begin(task.id)
    if(task||host.still)gesture=null
    belongings?.settle(task?.activity)
    const settled=()=>gesture?.job&&time-gesture.at>=poised[gesture.name]
    for(let i=0;task&&i<900&&!settled();i++)render(1/30,false)
    if(host.still)pause(true)
    render(0)
    running=true
    run()
  }
  if(!host.canvas){
    open()
    document.getElementById('loading').hidden=true
  }
  // 测量区开始
  if(globalThis.__trial) {
    globalThis.__studio={
      garden:garden.trial,
      step(dt=0){cancelAnimationFrame(frame);render(dt)},
      advance(dt=0,rate=60){
        cancelAnimationFrame(frame)
        let n=Math.max(1,Math.round(rate*dt))
        for(let j=0;j<n;j++) render(dt/n,j===n-1)
      },
      go:name=>photo.go(name),
      THREE:T,layout,registrations,walls,parts,report:art.report,
      resume:run,
      action,findHit,scene,camera,renderer,actor,photo,objects,life,duty,roam,rest,belongings,
      read:()=>({time,pose,style,travel,goal,gesture,errand,view:photo.mode,stars,shown:lantern.visible,sky,paused,weather,target}),
      screen(x,y,z){const p=vec(x,y,z).project(camera);return [(p.x+1)*.5*innerWidth,(1-p.y)*.5*innerHeight]},
    }
  }
  // 测量区结束
  return {
    open,pause,
    setGarden:garden.sync,
    perform:duty.perform,
    setEnvironment(next){Object.assign(rest,next)},
    // 灯跟着她的作息，天色跟着外面。你按过、换过的记在 keep 里，由挂件在下一次变化时清掉。
    setLamp(on){objects.light(on,keep.lamps)},
    setSky(name){if(day.includes(name))ui.sky(sky=keep.sky??name)},
    // 窗口藏起来或盖着分享面板时停住，回来接着原来的那一刻。
    hold(on){
      held=on
      if(held){
        stopHover();touches.clear()
        host.gardenQuiet?.(true)
        quiet=undefined
      }
      run()
    },
  }
}
