// 真的在翻译时，她在画桌上一行行写译稿。写到哪一行只是演出，不代表进度，也不读取文件内容。
// 本子和原稿一直摆在桌上，写好的、没写完的也都留着，不凭空多出来，也不凭空不见。闲着时她在本子上画一颗星。
// 坐标和画桌组一致：正 X 是她的左手边，正 Z 朝桌子里侧，单位米。
import * as T from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {restHand} from '@desk/desktop3d/desk-hands.mjs'
import {grips} from '@desk/hands/grips.mjs'
import {place as onto} from '@desk/hands/rig.mjs'
import {draw} from '../../art/kit.mjs'
import {papers,finished} from '../../art/workbench/papers.mjs'
const V=(...p)=>new T.Vector3(...p)
const {sin,cos,PI,min,max}=Math
const mix=(a,b,t)=>a+(b-a)*t
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
const reach=2.68                       // 从笔座取笔到落笔，还笔走同样久
// 桌沿在她面前向里凹，右手伸直又只到 z=.42。字写在这一条里，信头占够不着的上半页。
const top=.405,level=.4098             // 桌面，和本子的纸面
const {w:width,d:depth,yaw:slant}=papers.pad,margin=.028,head=.088,line=.148,gap=.0125
const along=V(-cos(slant),0,sin(slant)),down=V(-sin(slant),0,-cos(slant))
const middle=V(papers.pad.x,level,papers.pad.z)
// 纸上的一点：离左边多远，离上边多远。
const onPage=(x,y)=>middle.clone().addScaledVector(along,x-width/2).addScaledVector(down,y-depth/2)
/** 桌上一点正落在本子上的哪里，出了本子就停在纸边。 */
export function onPad(x,z) {
  const p=V(x,level,z).sub(middle)
  return onPage(min(width,max(0,p.dot(along)+width/2)),min(depth,max(0,p.dot(down)+depth/2)))
}
const pile=V(finished.x,top,finished.z),askew=finished.yaw
const thin=.0009,stack=n=>top+.0006+thin*min(6,n) // 一张算多厚。已经放了 n 张，再来一张躺在多高
const lap=V(0,level+.0004,.325)         // 举起之前拖到身前正中，近身那边伸出桌沿
const tilt=1.30                        // 举稿时纸面立起多少
const palmHeight=.2*grips.press.wrist[1] // 手搁在纸上时手腕离纸多高
const lengths=[1,.94,.61,1,.83,.72]    // 每行写多宽，都停在词末，段末的短一些
const words=[0,.215,.43,.61,.72,.83,.94,1]
const speed=3.2                        // 写满一行的秒数

// 一页的节奏：写一行，抬笔回到下一行。第二、四行后对照原稿，第三行后想一想。
const plan=[]
lengths.forEach((size,row)=>{
  plan.push({kind:'write',row,time:speed*size})
  if(row===1||row===3)plan.push({kind:'check',row,time:1.45})
  if(row===2)plan.push({kind:'think',row,time:2.05})
  if(row<lengths.length-1)plan.push({kind:'back',row,time:.62})
})
let total=0
for(const part of plan){part.at=total;total+=part.time}
const turning=2.3

function word(u) {
  const i=max(0,words.findLastIndex(stop=>u>=stop-1e-9))
  return {i,a:words[i],b:words[i+1]??1}
}
function script(w) {
  const now=plan.findLast(part=>w>=part.at)??plan[0]
  const t=w-now.at,size=lengths[now.row]
  const base={kind:now.kind,row:now.row,u:size,lift:0,think:0,check:0,next:0}
  if(now.kind==='write') {
    // 每个词起笔、收笔时慢一点。
    const raw=min(1,t/now.time)*size,{a,b}=word(raw)
    const k=b>a?min(1,(raw-a)/(b-a)):0
    return {...base,u:mix(a,b,mix(k,phase(k,0,1),.34))}
  }
  if(now.kind==='check')return {...base,lift:phase(t,0,.2),check:pulse(t,.05,.42,1.02,1.42)}
  if(now.kind==='think')return {...base,lift:phase(t,0,.2),think:pulse(t,.08,.62,1.45,2.02)}
  // 对照原稿、想词时笔已经抬着，回行接着抬，不先落回纸面。
  const raised=plan[plan.indexOf(now)-1].kind!=='write'
  return {...base,lift:raised?1:phase(t,0,.16),next:phase(t,.06,now.time-.02)}
}

// 连笔的草字：一串小圈，词与词之间收平。
function scribble(row,u) {
  const {i,a,b}=word(u),end=min(b,lengths[row])
  const k=end>a?min(1,(u-a)/(end-a)):0
  const body=phase(k,0,.09)*(1-phase(k,.84,.97)),turn=2*PI*(u*22.4+row*.37)
  const tall=(1+.5*sin(row*2.1+i*1.7+u*31))*.0019
  return {x:.0009*body*sin(2*turn),y:body*tall*cos(turn),gap:1-phase(k,0,.05)*(1-phase(k,.92,1))}
}
function pointAt(row,u) {
  const {x,y}=scribble(row,u)
  return onPage(margin+line*u+x,head+gap*row-y)
}
// 闲着时画的四芒星，落在第三行段末空出来的地方，上下两行字都碰不到它。描到 t（0 到 1）时在纸上哪里。
export const doodle={u:.80,row:2,r:.0076}
const starAt=t=>{
  const point=i=>{
    const a=i*PI/4,r=i%2?.37*doodle.r:doodle.r
    return [margin+line*doodle.u+r*sin(a),head+gap*doodle.row-r*cos(a)]
  }
  const i=Math.floor(t*8),u=t*8-i,q=.65*u+.35*phase(u,0,1),a=point(i),b=point(i+1)
  return [mix(a[0],b[0],q),mix(a[1],b[1],q)]
}
/** 画星星时的笔尖。 */
export function markAt(t) {
  const tip=onPage(...starAt(t))
  tip.y+=.0006
  return tip
}
// 笔尖。抬笔时离纸将近一厘米，回行走一个浅弧。
function tipAt({kind,row,u,lift,next,think}) {
  const tip=pointAt(row,u)
  if(next)tip.lerp(pointAt(kind==='turn'?0:row+1,0),next)
  tip.y+=.0006+.0085*lift*(1-phase(next,.78,1))+.012*think+(kind==='write'?.0014*scribble(row,u).gap:0)
  return tip
}

// 举稿给你看的时间，从停笔算起：左手把稿子转半圈朝向你，双手按住近身的两角，拖出桌沿，
// 拇指伸到纸底下夹住，举起，看着你，放平，松开拇指，推到成稿堆上。
const swing=[.4,1.4],take=[1.55,2.25],pull=[2,2.5,6,6.8],clip=[2.35,2.72,5.75,6.1]
const raise=[2.5,3.3],lower=[5.15,5.95],push=[6.1,7.0]
const thanked=5.0,shown=7.3
const showing=t=>phase(t,...raise)*(1-phase(t,...lower))
// up 是稿纸立起多少，held 是手指夹住纸边多少。夹住和松开都在桌沿外面，手不会碰到桌子。
const hands=t=>{
  if(!t)return {left:0,right:0,grip:0,up:0,held:0,shove:0}
  const up=showing(t)
  return {left:pulse(t,.9,1.34,6.4,7.1),right:pulse(t,1.05,1.55,6.4,7.1),
    grip:phase(t,...take),up,held:pulse(t,...clip),shove:pulse(t,5.95,6.3,6.35,6.9)}
}

// 桌上眼下的样子，她离座、画面收回以后也留着：写好几页，本子上那一页写到哪、是哪份稿子的，星星画了多少。
export const onDesk=()=>({pages:0,page:null,star:0})

/** 写稿的先后。取笔、写、换页、还笔各走自己的钟，want 是眼下这份活，没有就收工。 */
export function writer(desk=onDesk()) {
  let mode='rest',clock=0,w=0,from={age:0,ink:0},job=null,given=null,wrote=false,show=false,last=script(0),mixed=0
  function enter(next){mode=next;clock=0}
  // 本子上写着另一份稿子。
  const other=()=>!!desk.page&&desk.page.id!==job.id
  // 最上面那一页收走了，露出底下空白的一页。
  function clear(){desk.pages++;desk.page=null;desk.star=w=0;from={...from,ink:0};last=script(0)}
  function step(dt,want,star) {
    clock+=dt
    const same=!!want&&want.id===job?.id,deliver=same&&want.activity==='deliver'
    if(mode==='rest') {
      if(want&&want.id!==given) {
        // 正画着星星时来了译稿，从笔停下的地方接过去。上回写了一半的还是这一份就接着写，不是就先翻过去。
        from=star;job=want;w=desk.page?.w??0;wrote=show=false
        last=script(w)
        if(other())last={...last,lift:1}
        enter('fetch')
      }
    } else if(mode==='fetch') {
      if(!want){from={...from,age:min(reach,from.age+clock)};enter('back')}
      else if(clock>=max(.9,reach-from.age)){job=want;enter(other()?'turn':'write')}
    } else if(mode==='write') {
      const now=script(w)
      let stop=total
      if(!same||deliver) {
        // 交稿写完这一行，取消只收住这个词。正回到下一行就先落到行首，抬着笔看原稿时马上停。
        const size=lengths[now.row],part=plan.findLast(part=>w>=part.at)
        stop=now.kind==='write'?part.at+speed*(deliver?size:min(size,words.find(end=>end>=now.u-1e-6)??1))
          :now.kind==='back'?part.at+part.time:w
      }
      w=min(stop,w+dt)
      if(w>=plan[0].time-1e-6)wrote=true
      if(w>=stop-1e-6) {
        last=script(w)
        if(deliver||!want){show=deliver;given=deliver?job.id:null;from={...from,age:reach};enter('back')}
        else enter('turn')
      }
      // 停在看原稿、想词的半路时，下回直接换行接着写。
      const {kind,at,time}=plan.findLast(part=>w>=part.at)
      desk.page=w?{id:job.id,w:kind==='check'||kind==='think'?at+time:w}:null
    } else if(mode==='turn') {
      if(clock>=turning) {
        clear()
        if(want){if(!same)wrote=false;job=want;enter('write')}
        else{from={...from,age:reach};enter('back')}
      }
    } else if(clock>=(show?shown:from.age+.4)) {
      if(show)clear()
      from={...from,age:0};show=false
      enter('rest')
    }
    const settle=1-phase(clock,0,.35)
    const page=mode==='write'?script(w):mode==='fetch'?last:mode==='turn'
      ?{...last,kind:'turn',lift:mix(last.lift,1,1-settle),think:last.think*settle,check:last.check*settle,next:phase(clock,.5,1.7)}
      :{...last,think:last.think*settle,check:last.check*settle}
    const offer=mode==='back'&&show?clock:0
    // 从星星那边挪到要写的地方。还笔时留在最后写到的地方。
    if(mode==='fetch')mixed=phase(clock,0,.9)
    else if(mode==='write')mixed=1
    return {
      busy:mode!=='rest',ink:from.ink,pages:desk.pages,page,offer,turn:mode==='turn'?clock:0,mix:mixed,hold:hands(offer),
      age:mode==='rest'?0:mode==='fetch'?min(reach,from.age+clock):mode==='back'?max(0,from.age-clock):reach,
      ready:same&&(wrote||mode==='back'),
      complete:same&&(want.activity==='receive'?mode==='write':want.activity==='deliver'&&offer>=thanked),
    }
  }
  return {step}
}

// 信头是蓝底金星，下面一道虚线。写好的页把笔迹和星星也画进去，举起来时跟着纸面一起弯。
function sheet(rows,until=0,star=0) {
  return draw(512,Math.round(512*depth/width),(c,w,h)=>{
    const k=w/width
    c.fillStyle='#fffaf0';c.fillRect(0,0,w,h)
    c.fillStyle='#7d9fd0';c.fillRect(0,0,w,.017*k)
    c.fillStyle='#ffe3a1'
    for(const [x,r] of [[.5,.0052],[.41,.0028],[.59,.0028]]) {
      c.beginPath()
      for(let i=0;i<8;i++){const a=i*PI/4,s=(i%2?.4:1)*r*k;c.lineTo(x*w+s*sin(a),.0085*k-s*cos(a))}
      c.fill()
    }
    c.fillStyle='#46659b'
    c.fillRect(margin*k,.031*k,.066*k,.0044*k);c.fillRect(margin*k,.0405*k,.043*k,.0026*k)
    c.strokeStyle='#b7c8e0';c.lineWidth=.0007*k;c.setLineDash([.003*k,.0026*k])
    c.beginPath();c.moveTo(margin*k,.054*k);c.lineTo(w-.012*k,.054*k);c.stroke()
    c.setLineDash([]);c.strokeStyle='#efb8a6'
    c.beginPath();c.moveTo(.021*k,.024*k);c.lineTo(.021*k,h);c.stroke()
    c.strokeStyle='#294780';c.lineWidth=.0016*k;c.lineJoin=c.lineCap='round'
    for(let row=0;row<rows||(row===rows&&until>0);row++) {
      const end=row<rows?lengths[row]:until
      c.beginPath()
      for(let i=0;i<=230*end;i++) {
        const u=i/230,{x,y}=scribble(row,u)
        c.lineTo((margin+line*u+x)*k,(head+gap*row-y)*k)
      }
      c.stroke()
    }
    if(star) {
      c.beginPath()
      for(let i=0;i<=240*star;i++)c.lineTo(...starAt(i/240).map(v=>v*k))
      c.stroke()
    }
  })
}
function source() {
  return draw(384,486,(c,w,h)=>{
    c.fillStyle='#f3f1ee';c.fillRect(0,0,w,h)
    c.fillStyle='#4c5a72';c.fillRect(40,40,220,17)
    c.fillStyle='#a9b0bd'
    for(let i=0;i<19;i++) {
      if(i>4&&i<10){if(i===5){c.fillStyle='#bcd3e4';c.fillRect(40,170,134,96);c.fillStyle='#a9b0bd'}c.fillRect(190,84+18*i,i===9?96:154,7)}
      else c.fillRect(40,84+18*i,i%6===4?170:304,7)
    }
  })
}

// left 是上回留下的桌面，照原样摆出来。
export function manuscript(desk,left=onDesk()) {
  const group=new T.Group()
  group.name='译稿和原稿'
  desk.add(group)
  const paper=map=>new T.MeshStandardMaterial({map,roughness:.87,side:T.DoubleSide})
  const blank=sheet(0)
  function board(w,h,d,map) {
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),paper(map))
    m.castShadow=m.receiveShadow=true
    return m
  }
  // 纸面朝上的长方体，贴图上沿在桌子里侧。她从桌子另一边读，左右跟着转半圈。
  const place=(o,p,yaw)=>{o.position.copy(p);o.rotation.set(0,PI+yaw,0);return o}
  const pad=place(board(width,level-top,depth,blank),middle.clone().setY((level+top)/2),slant)
  const {x,z,yaw,w,d}=papers.source,original=source()
  const copy=place(board(w,.0012,d,original),V(x,top+.0018,z),yaw)
  const under=place(board(w,.0012,d,original),V(x+.005,top+.0006,z+.002),yaw-.05)
  group.add(pad,copy,under)

  // 正在写的字、正在描的星沿笔尖长出来，和笔用同一条路径。
  const step=230,round=240
  function ribbon(name,paths) {
    const points=[],faces=[]
    const starts=paths.map(({at,count})=>{
      const start=faces.length
      for(let i=0;i<=count;i++) {
        const p=at(i),side=at(i+.46).sub(at(i-.46))
        side.set(side.z,0,-side.x).setLength(.00082)
        const n=points.length/3
        points.push(p.x+side.x,p.y+.0003,p.z+side.z,p.x-side.x,p.y+.0003,p.z-side.z)
        if(i)faces.push(n-2,n-1,n,n,n-1,n+1)
      }
      return start
    })
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));geometry.setIndex(faces)
    geometry.setDrawRange(0,0)
    const ink=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x294780,side:T.DoubleSide,depthWrite:false}))
    ink.name=name;ink.frustumCulled=false
    group.add(ink)
    return {geometry,starts}
  }
  const text=ribbon('译稿上的字',lengths.map((size,row)=>({count:step*size,at:i=>pointAt(row,max(0,i/step))})))
  const mark=ribbon('稿纸上的星',[{count:round,at:i=>onPage(...starAt(i/round))}])

  // 离开本子的那一页。两张轮着用，一张在手上时，另一张躺在成稿堆顶。
  const leaves=[0,1].map(()=>{
    const flat=new T.PlaneGeometry(width,depth,10,10).rotateX(-PI/2)
    const p=flat.attributes.position,curl=new Float32Array(p.count*3),bow=new Float32Array(p.count*3)
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i)/width*2,z=.5-p.getZ(i)/depth
      curl[3*i+1]=.026*z*z
      bow[3*i+1]=-.007*x*x
    }
    flat.morphTargetsRelative=true
    flat.morphAttributes.position=[new T.Float32BufferAttribute(curl,3),new T.Float32BufferAttribute(bow,3)]
    const leaf=new T.Mesh(flat,paper(blank))
    leaf.name='写好的一页'
    leaf.castShadow=leaf.receiveShadow=true;leaf.visible=false
    leaf.userData.map=null
    desk.add(leaf)
    return leaf
  })
  const heap=place(board(width,1,depth,blank),pile.clone(),askew+.04)
  heap.name='写好的一摞'
  heap.visible=false
  desk.add(heap)
  let number=-1

  function write(leaf,{row,u},star) {
    leaf.userData.map?.dispose()
    leaf.material.map=leaf.userData.map=sheet(row,u,star)
  }
  // 手里这张纸的位置。t 是换页或交稿走到哪一步。
  function hold(state) {
    const glide=state.turn?phase(state.turn,.3,1.5):phase(state.offer,...push)
    const up=showing(state.offer),spin=phase(state.offer,...swing)
    const near=pulse(state.offer,...pull),lay=mix(slant,askew,glide)*(1-near)*(1-up),yaw=PI*(1-spin)+lay
    const q=new T.Quaternion().setFromEuler(new T.Euler(tilt*up,yaw,0,'XYZ'))
    const p=middle.clone().setY(level+.0004).lerp(lap,near).lerp(V(0,.512,.262),up).lerp(pile.clone().setY(stack(state.pages)),glide)
    p.x+=.02*sin(PI*spin)
    p.y+=.024*sin(PI*glide)+.012*sin(PI*spin)
    return {p,q,yaw,lay,spin,glide,up}
  }
  const draws=star=>mark.geometry.setDrawRange(0,6*Math.round(round*star))
  const writes=({row,u})=>text.geometry.setDrawRange(0,text.starts[row]+6*Math.floor(step*u+1e-6))
  // 堆顶那一张，和它底下的一摞。
  function settle(pages) {
    const height=stack(pages)-thin,resting=leaves[(pages+1)%2]
    resting.visible=pages>0
    resting.position.copy(pile).setY(height);resting.rotation.set(0,resting.userData.yaw??PI+askew,0)
    resting.morphTargetInfluences.fill(0)
    heap.visible=pages>1
    heap.scale.y=height-top-.0002
    heap.position.y=(height+top-.0002)/2
  }
  draws(left.star);settle(left.pages)
  if(left.page)writes(script(left.page.w))
  if(left.pages)write(leaves[(left.pages+1)%2],{row:lengths.length},0)
  // 她在桌边时逐格摆，star 是本子上那颗星画了多少。离座以后都留在原处。
  function update(state,star) {
    const away=state?.turn>0||state?.offer>swing[0]
    draws(away?0:star)
    if(!state)return
    const {pages,page}=state
    if(away)text.geometry.setDrawRange(0,0)
    else if(state.busy)writes(page)
    const leaf=leaves[pages%2]
    leaf.visible=away
    if(away) {
      if(number!==pages){write(leaf,page,star);number=pages}
      const {p,q,yaw,spin,glide,up}=hold(state)
      leaf.position.copy(p);leaf.quaternion.copy(q);leaf.userData.yaw=yaw
      leaf.morphTargetInfluences[0]=sin(PI*glide)*(1-spin)
      leaf.morphTargetInfluences[1]=up
    }
    settle(pages)
  }
  // 双手扶在纸的两侧。放平时按住近身的两角，再绕到纸边底下夹住，举起来以后四指扶在朝外的一面，拇指在自己这一面。
  // 纸还斜着时夹在上角、手指顺着纸面朝外，立直以后滑到两边中间，手腕一路都跟着小臂。
  function grip(rig,state,side) {
    const {p,q,up,lay}=hold({...state,offer:min(state.offer,lower[1]),turn:0})
    const sign=side==='L'?1:-1,{held,shove}=state.hold
    const flat=V(sign*(width/2+.018),palmHeight+.004*shove,-.112+.022*shove).applyAxisAngle(V(0,1,0),lay).add(p)
    const face=q.multiply(rotate(-PI/2,0,0)),{at,turn}=onto(side,grips.letter)
    const corner=1-phase(up,.2,1),swivel=rotate(0,0,sign*.6*corner)
    // 手绕着夹住的地方转。换手的半路往外让开，拇指从纸角外面绕过去。
    const pinch=V(-sign*.028,-.01,0),aside=V(sign*.04,.03,.03).multiplyScalar(sin(PI*held))
    const edge=at.multiplyScalar(.2).sub(pinch).applyQuaternion(swivel).add(pinch).add(aside)
      .add(V(sign*width/2,.07*corner,0)).applyQuaternion(face).add(p)
    return {wrist:flat.lerp(edge,held),
      palm:rotate(0,lay,0).multiply(restHand(side,.75)).slerp(face.multiply(swivel).multiply(turn),held)}
  }
  return {update,grip}
}

// 扶着本子左缘的手。换页时顺势往里一推，纸自己滑过去。交稿时往右一拨，稿子就转过来了。press 是手指按着纸多少。
export function steady({turn=0,offer=0}={}) {
  const nudge=pulse(turn,.12,.5,.62,1.35),twist=pulse(offer,.32,.92,1,1.5)
  return {press:1-max(nudge,twist),wrist:V(.070-.036*twist,level+palmHeight+.010*(nudge+twist),.283+.026*nudge+.016*twist),palm:restHand('L',.44+.3*twist)}
}
export {tipAt}
