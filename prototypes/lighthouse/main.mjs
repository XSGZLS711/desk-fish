// 单文件离线陈设。用户触发动作时保留在途动作的收尾与落脚，切天气、相机不会重置时间。
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {layout} from './layout.mjs'
import {room} from './studio/load.mjs'
import {travelMood} from './activity/travel.mjs'
import {createMotion,gestureDurations} from './motion/index.mjs'
import {planWalk,floorY,canStand} from './navigation.mjs'
import {reflect} from './reflection.mjs'
import {optics} from './optics.mjs'
import {lighting} from './lighting.mjs'
import {studioCamera} from './camera.mjs'
import {createLantern} from './lantern-state.mjs'
import {props,keys,routine,labels,manualSite} from './activity/routine.mjs'
import {reactions} from './activity/reactions.mjs'
import {livingObjects} from './activity/objects.mjs'
import {bindUI} from './ui.mjs'
const vec=(...a)=>new T.Vector3(...a)
const toVector=a=>vec(...a)
const day=['sunset','night','rain']
const toLook={plush:toVector(layout.contact.plush.top),gaze:toVector(layout.whale),desk:vec(-2.22,.41,-.07),bed:vec(2,.55,-.58),window:vec(-.3,1.2,-3)}
const defaultStyle={plush:'curious',window:'curious',gaze:'happy',desk:'daily',bed:'sleepy'}
export async function start(assets) {
  const canvas=document.querySelector('#stage')
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(48,1,.025,160)
  const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'})
  const light=lighting(scene,renderer)
  const probe=reflect(scene,renderer)
  const loader=new GLTFLoader()
  const actorModel=await loader.parseAsync(assets('actor'),'')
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
  const art=await room({scene,assets,layout,renderer,register})
  const {parts,plush}=art
  const objects=livingObjects(scene,registrations)
  const actor=createMotion({scene,parts,fringeInertia:true,model:actorModel,layout,planWalk,floorY,plush,response:reactions(objects)})
  const life=routine()
  light.prepare()
  const reflections=await probe
  const draw=optics(renderer,scene,camera)
  const penStand=scene.getObjectByName("画桌的铅笔与笔座")
  if(penStand) register(penStand,"desk")
  const photo=studioCamera(camera,walls,registrations,parts.coast.getObjectByName('coast_Island'))
  const exteriorTargets=registrations.filter(x=>x.key==='exterior').map(r=>r.object)
  const openTower=exteriorTargets.concat(parts.bed,parts.tower,parts.bay,parts.desk,parts.plush)
  const ui=bindUI(action,chosen=>{style=chosen;life.renew(time)})
  const weather={sunset:1,night:0,rain:0}
  let sky='sunset',stars=0,time=0,paused=false,style='auto'
  let pose={...layout.start,moving:false},target=null,goal=null,gesture={name:'wave',at:0},focus=null
  let pendingView=null,manual=false,settling=false
  let intent=null,lastAction=-1,previousIsland=false
  let last=performance.now(),frame=0,lost=false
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
  // 细小接触影跟鞋底，主体投影由真实网格计算。
  const shade=document.createElement('canvas')
  shade.width=shade.height=64
  const paint=shade.getContext('2d')
  const grad=paint.createRadialGradient(32,32,0,32,32,32)
  grad.addColorStop(0,'rgba(6,4,3,1)');grad.addColorStop(.38,'rgba(11,8,6,.81)');grad.addColorStop(.70,'rgba(14,10,9,.24)');grad.addColorStop(1,'rgba(17,13,11,0)')
  paint.fillStyle=grad;paint.fillRect(0,0,64,64)
  const texture=new T.CanvasTexture(shade)
  const footShadows=['FootL','FootR'].map(id=>{
    const foot=actor.root.getObjectByName(id)
    const pad=new T.Mesh(new T.PlaneGeometry(.29,.415),new T.MeshBasicMaterial({map:texture,depthWrite:false,transparent:true,toneMapped:false}))
    pad.userData.passThrough=true;pad.rotation.order='YXZ';pad.rotation.x=-Math.PI/2
    scene.add(pad)
    return ()=> {
      const p=foot.localToWorld(vec(0,.22,0))
      const height=floorY(p.x,p.z)
      pad.position.set(p.x,height+.003,p.z)
      pad.rotation.y=pose.yaw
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
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(w<1||h<1) return
    renderer.setDrawingBufferSize(w,h,Math.min(2,Math.max(1,devicePixelRatio),Math.sqrt(2100000/(w*h))))
  }
  resize()
  window.addEventListener('resize',resize)
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();lost=true
    ui.notice('画面正在恢复…',60000)
  })
  canvas.addEventListener('webglcontextrestored',()=>{light.prepare();lost=false;last=performance.now();ui.notice('')})
  function setView(view) {
    manual=false
    pendingView=null;settling=false
    photo.go(view)
  }
  function pause(v) {
    paused=v;ui.pause(v)
    if(paused) ui.notice('已暂停，可拖动绕看')
    else ui.notice('')
  }
  let travel
  function aim(name,where,task={}) {
    if(paused)pause(false)
    if(name && name!=='notice'){
      // 自主去程被用户接管时只换抵达后的安排，保持当前路线和步态。
      if(goal===name){
        if(intent?.auto && !task.auto){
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
    if(name!=='gaze' && name!=='invite')lantern.handle('leave',time)
    if(gesture)gesture.until??=time
    travel=travelMood(name,pose,where)
    goal=name;target=where;focus=name;intent=task
    settling=!!pose.busy
    const story=name==='gaze'||name==='invite'
    const view=task.view??(name==='invite'?'lamp':name)
    pendingView=null
    if(name){
      if(!task.auto)manual=false
      if(!manual){
        if(story && !settling)photo.go('lamp')
        else if(!settling && photo.mode!=='home' && photo.mode!==view)photo.go(photo.mode==='desk'&&name==='plush'?'corridor':'home')
        pendingView=view
      }
      if(!task.auto && !story)ui.notice(task.text??labels[name],1700)
    }else{
      if(!settling && photo.mode!=='map' && !manual)setView('home')
      ui.notice('')
    }
  }
  function leave(){
    const name=gesture?.name??pose.site
    // 没有新去处时，先从家具前方走到空地站稳。自主安排在离席后恢复。
    aim(null,null)
    ui.notice(name==='bed'?'慢慢醒来…':name==='window'?'准备起身…':name==='desk'?'收好画笔…':'',1350)
  }
  function action(key,p,auto=false){
    if(!auto)life.renew(time)
    if(!auto&&photo.outside&&(props.includes(key)||['bed','plush','window','book','desk','story'].includes(key)))setView('home')
    if(day.includes(key)){sky=key;ui.sky(key);return}
    if(key==='pause')return pause(!paused)
    if(key==='daily'){
      const on=life.toggle(time);ui.daily(on)
      ui.notice(on?'让啾啾自己安排吧':'自主生活已暂停')
      return
    }
    if(key==='island')return setView(photo.outside?'home':'island')
    if(key==='home'||key==='map')return setView(key)
    if(key==='exterior')return setView('home')
    if(props.includes(key)){
      if(paused)pause(false)
      const occupied=pose.busy||goal||stars===2||gesture?.name==='gaze'||gesture?.name==='plush'
      const wait=!occupied&&(key==="orb"||key==="starLight"||!p)
      const effect=objects.hit(key,time,p,wait)
      if(!effect)return
      const {where,point,text}=effect
      // 在寝具、书本和笔仍受力时，操作灯具不会突然把她叫离座位。
      if(occupied){
        if(!auto)ui.notice(text,1450)
        return
      }
      return aim('notice',where,{auto,point,text:text??labels[key],wait,variant:key,view:key==='bedLight'?'bed':'cabinet'})
    }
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
        return leave()
      }
      if(!auto)lastAction=time
      return aim(key,layout.spots[key],{auto,variant:key==='window'?(sky==='rain'?'rain':auto?'sea':'read'):null})
    }
    if(key==='floor'&&canStand(p))return aim(null,{x:p.x,z:p.z})
    if(key==='actor'){
      if(paused)pause(false)
      if(!gesture && !pose.busy && !goal && !pose.moving){gesture={name:'wave',at:time};focus=null}
      else if(pose.moving)ui.notice('等我站稳再打招呼')
      return
    }
    if(key==='floor')ui.notice('这里有点挤，换块空地吧')
  }
  function findHit(x,y) {
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera({x:(x-rect.left)/rect.width*2-1,y:1-(y-rect.top)/rect.height*2},camera)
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
      const title=id==='exterior'?'回到屋里':id&&document.querySelector('#trip button[data-key="'+id+'"]')?.title||labels[id]
      if(title){canvas.title=title;canvas.style.cursor='pointer'}
      else if(id==='floor')canvas.style.cursor='crosshair'
    },130)
  }
  canvas.addEventListener('pointerleave',stopHover)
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
  })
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
  })
  for(const kind of ['pointercancel','lostpointercapture']) canvas.addEventListener(kind,e=>touches.delete(e.pointerId))
  canvas.addEventListener('pointerup',e=>{
    if(!touches.delete(e.pointerId) || drag) return
    const h=findHit(e.clientX,e.clientY)
    if(h) action(h.key,h.point)
  })
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    moveView(0,0,Math.exp(T.MathUtils.clamp(e.deltaY*.0015,-.33,.33)))
  },{passive:false})
  addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.target.tagName==='SELECT') return
    if(e.repeat&&(keys[e.key]||['i','I',' ','h','H'].includes(e.key)))return
    if(e.key==='Escape'){ui.dismiss();return}
    if(keys[e.key]){ui.dismiss();return action(keys[e.key])}
    if(e.key==='i'||e.key==='I')return action('island')
    if(e.key==='h'||e.key==='H') return ui.hide()
    if(e.key==='0'||e.key==='Home') return action('home')
    if(e.key==='1') return action('map')
    if(e.code==='Space' && e.target.tagName!=='BUTTON') {e.preventDefault();return action('pause')}
    if(e.key==='ArrowRight'||e.key==='ArrowLeft') {e.preventDefault();moveView(e.key==='ArrowRight'?.3:-.3)}
    if(e.key==='ArrowUp'||e.key==='ArrowDown') {e.preventDefault();moveView(0,e.key==='ArrowUp'?.11:-.11)}
    if(e.key==='+'||e.key==='=') moveView(0,0,.9)
    if(e.key==='-') moveView(0,0,1.1)
  })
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
  function startActivity(offset=0){
    if(goal!=='invite')gesture={name:goal,at:time-offset,hold:manualSite(goal)&&!intent?.auto,
      variant:intent?.variant,point:intent?.point,auto:!!intent?.auto,
      respondAt:intent?.wait?time+(intent.variant==='orb'||intent.variant==='starLight'?1.175:.35):null}
    if(offset)gesture.resume=true
    goal=null
  }
  function update(dt) {
    const auto=(goal&&travel)||defaultStyle[focus]||'daily'
    const blocked=paused||ui.panel||photo.outside||photo.mode==='map'||!!gesture||!!goal||pose.busy||pose.moving||stars===2||(stars===3&&!lantern.visible)
    const spontaneous=life.next(time,sky,blocked)
    if(spontaneous)action(spontaneous,null,true)
    if(gesture) {
      const duration=gestureDurations[gesture.name]
      if((!gesture.hold && time>=gesture.at+duration) || time>=gesture.until+.42) {
        if(gesture.name==='gaze' && stars===3 && gesture.until===undefined) ui.phase(3,true,true)
        if(['desk','window','bed'].includes(gesture.name) && !goal && gesture.until===undefined)target=null
        gesture=null
      }
    }
    if(gesture?.respondAt!=null&&gesture.until===undefined&&time>=gesture.respondAt){
      const text=objects.trigger(gesture.variant,time)
      if(!gesture.auto)ui.notice(text,1320)
      gesture.respondAt=null
    }
    // 自然结束的坐卧活动已开始起身。丢掉原来进场的目标，另点地板、换活动或重选原位都保留。
    if(pose.returning && !goal && gesture && gesture.until===undefined && !gesture.hold &&
      gesture.name===pose.site && target===layout.spots[gesture.name])target=null
    pose=actor.update({time,dt,target,reenter:intent?.auto?null:goal,weather,sky,style:style==='auto'?auto:style,gesture,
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
    if(gesture?.name==='notice'){
      pose.variant=gesture.variant
      pose.inspectAge=time-gesture.at
    }
    if(settling && !pose.busy) {
      settling=false
      if(!manual && photo.mode!=='map') photo.go(goal==='gaze'||goal==='invite'?'lamp':goal==='plush'?'corridor':'home')
    }
    if(!pose.busy && goal && target && pose.target===target && pose.reachable) {
      const d=Math.hypot(target.x-pose.x,target.z-pose.z)
      if(pendingView && !manual && d<(pendingView==='desk'?.91:.68)) {
        photo.go(pendingView);pendingView=null
      }
      if(!gesture && !pose.moving && d<.003)startActivity()
    }
    if(!pose.busy && target && !pose.reachable) {target=null;goal=null;ui.notice('换块空地吧')}
    ui.site(!goal&&gesture?.until===undefined&&!pose.returning?gesture?.name:null)
    marker.visible=!!target&&pose.moving&&!pose.busy&&!goal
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
    const event=lantern.update(time,!pose.busy && !pose.moving && !goal,gesture?.name==='gaze'?age:0)
    if(event==='join') aim('gaze',layout.spots.gaze)
    if(event==='hint') ui.notice('最后一颗星，留给你。')
    if(event==='glow') ui.notice('看，是一头小鲸鱼！',1800)
    photo.frame(dt,canvas.clientWidth/canvas.clientHeight,pose,gesture?.name==='desk'?age:0)
    actor.root.visible=photo.interior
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
  }
  function tick(now) {
    frame=requestAnimationFrame(tick)
    if(document.hidden || lost) return
    const d=(now-last)/1000
    if(d<(!paused&&(pose.moving||gesture)?1/64:1/32)) return
    last=now
    render(Math.min(.10,d))
  }
  document.addEventListener('visibilitychange',()=>{last=performance.now();touches.clear()})
  photo.frame(0,canvas.clientWidth/canvas.clientHeight,pose)
  render(0)
  document.getElementById('loading').hidden=true
  last=performance.now();frame=requestAnimationFrame(tick)
  // 测量区开始
  if(globalThis.__trial) {
    globalThis.__studio={
      step(dt=0){cancelAnimationFrame(frame);render(dt)},
      advance(dt=0,rate=60){
        cancelAnimationFrame(frame)
        let n=Math.max(1,Math.round(rate*dt))
        for(let j=0;j<n;j++) render(dt/n,j===n-1)
      },
      go:name=>photo.go(name),
      THREE:T,layout,registrations,walls,parts,report:art.report,
      resume(){cancelAnimationFrame(frame);last=performance.now();frame=requestAnimationFrame(tick)},
      action,findHit,scene,camera,renderer,actor,photo,objects,life,
      read:()=>({time,pose,style,travel,goal,gesture,view:photo.mode,stars,shown:lantern.visible,sky,paused,weather,target}),
      screen(x,y,z){const p=vec(x,y,z).project(camera);return [(p.x+1)*.5*innerWidth,(1-p.y)*.5*innerHeight]},
    }
  }
  // 测量区结束
}
