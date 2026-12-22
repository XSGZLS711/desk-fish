// 平时只画纸边的一颗四芒星，有译稿时改写译稿。坐标从髋心量，正 X 向她的左手，正 Z 朝纸张深处。
import * as T from 'three'
import { dressPencil } from './pencil.mjs'
import { manuscript,steady,tipAt } from './draft.mjs'
import { phase } from '@desk/room3d/actor/steps.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
import { flatHand, guidePen } from '@desk/desktop3d/desk-hands.mjs'
const v=(...p)=>new T.Vector3(...p)
const mix=(a,b,t)=>a+(b-a)*t
const up=v(0,1,0)
const dock=v(-.193,.425,.354)
const reach=1.15, grip=1.74, land=2.68, done=4.96
export const paintDuration=done+land+.40
const count=240

// 提前收到新请求时，收笔轨迹从这一次已到的纸面位置起算。抢在落笔前改点，则沿来路放回。
export function paperTime(t,stop=Infinity) {
  const firstInk=Math.min(stop,done)
  const endTip=phase(firstInk,land,done)
  const lift=firstInk>=land
  const ease=lift?0:.24
  const age=t<=firstInk?t:lift?land-(t-firstInk):firstInk-(t-firstInk)*phase(t-firstInk,0,ease)
  const ink=t<=firstInk?phase(t,land,done):endTip
  return {age,ink,finish:lift?firstInk+land+.40:2*Math.max(0,firstInk)+.24}
}

// 与画室里 24×16 弧面画纸的局部顶点和倾角一致，前缘卷起量小于 0.01 毫米。
export function markAt(t){
  const point=i=>{
    const angle=i*Math.PI/4, radius=i%2?.37:1
    return [.364+.063*Math.sin(angle)*radius,.132-.066*Math.cos(angle)*radius]
  }
  const i=Math.floor(t*8),u=t*8-i
  const a=point(i),b=point(i+1)
  const q=.65*u+.35*phase(u,0,1)
  const s=mix(a[0],b[0],q),h=mix(a[1],b[1],q)
  const x=(s-.5)*.44,z=(.5-h)*.351
  const c=Math.cos(.097), k=Math.sin(.097)
  const n=Math.floor(s*24)
  const y=.407+.002*mix(Math.sin(7*n/24),Math.sin(7*(n+1)/24),s*24-n)
  return v(.017+x*c+z*k,y,.49+x*k-z*c)
}
function inkRibbon(desk) {
  const path=Array.from({length:count+1},(_,i)=>markAt(i/count))
  const xyz=[],faces=[]
  for(const [i,p] of path.entries()){
    const tangent=path[(i+1)%count].clone().sub(path[(i+count-1)%count])
    const across=tangent.cross(up).setLength(.0021)
    for(const sign of [-1,1])xyz.push(p.x+sign*across.x,p.y+.00021,p.z+sign*across.z)
    const a=i*2
    if(i)faces.push(a-2,a-1,a,a,a-1,a+1)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(faces)
  const ink=new T.Mesh(g,new T.MeshBasicMaterial({color:0x294780,side:T.DoubleSide,depthWrite:false}))
  ink.name='画纸上的星'
  desk.add(ink)
  g.setDrawRange(0,0)
  return t=>g.setDrawRange(0,6*Math.round(t*count))
}
// 让手指正下方的纸稍微压暗。阴影和纸面共用高度，离手后随距离淡出。
function touchShade(desk){
  const dots=[[.081,.377,.021,.019],[.095,.392,.021,.018],[.117,.386,.023,.017],[.142,.372,.02,.018],[.076,.322,.019,.018],[.105,.367,.063,.046]]
  const material=new T.MeshBasicMaterial({color:0x5b3440,transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide})
  material.forceSinglePass=true
  const geometry=new T.BufferGeometry()
  const points=[],alpha=[],indices=[]
  for(const [cx,cz,rx,rz] of dots){
    const offset=points.length/3
    for(let j=0;j<6;j++)for(let i=0;i<25;i++){
      const a=i*Math.PI/12,d=j/5
      const x=cx+d*rx*Math.sin(a),z=cz+d*rz*Math.cos(a)
      const u=.5+((x-.017)*Math.cos(.097)-( .49-z)*Math.sin(.097))/.44
      const h=Math.max(.405,.407+.002*Math.sin(7*u))
      points.push(x,h+.00027,z)
      alpha.push(1,1,1,(rx>.04?.32:.63)*(1-phase(d,0,1)))
      const k=offset+j*25+i
      if(j&&i)indices.push(k-26,k-25,k,k,k-1,k-26)
    }
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(alpha,4))
  geometry.setIndex(indices)
  const shadow=new T.Mesh(geometry,material)
  shadow.name='纸边与指尖接触'
  shadow.visible=false
  desk.add(shadow)
  return weight=>{
    shadow.visible=weight>0
    material.opacity=weight
  }
}
export function stationery(scene,layout,source) {
  const desk=new T.Group(),pen=source?.getObjectByName('desk_Pencil')??new T.Group()
  scene.add(desk)
  desk.name='画桌的铅笔与笔座'
  desk.userData.passThrough=true
  desk.position.set(layout.stool.x+.004,0,layout.stool.z)
  desk.rotation.y=-Math.PI/2
  pen.name='星星铅笔'
  desk.add(pen)
  if(source){
    const socket=source.getObjectByName('desk_NibStand')
    if(!socket||!pen.children.length)throw Error('原生铅笔或支座未装配')
    socket.name='镶铜笔座'
    socket.position.set(dock.x,layout.desk.y,dock.z)
    socket.quaternion.identity()
    desk.add(socket)
    desk.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true})
  }else{
  const segment=(parent,start,length,r1,r2,color,facets=16)=>{
    const m=new T.Mesh(new T.CylinderGeometry(r2,r1,length,facets),
      new T.MeshStandardMaterial({color,roughness:.64,metalness:.11}))
    m.castShadow=m.receiveShadow=true
    m.position.y=start+length*.5
    parent.add(m)
  }
  segment(pen,0,.0116,0,.0034,0x323253)
  segment(pen,.0116,.021,.0034,.0102,0xf5cb91)
  segment(pen,.0326,.109,.0102,.0102,0xc36e35,12)
  segment(pen,.1416,.012,.0105,.0105,0xe8bf6d)
  segment(pen,.1536,.017,.0099,.0099,0x52749e)
  const socket=new T.Group()
  socket.name='镶铜笔座'
  socket.position.set(dock.x,layout.desk.y,dock.z)
  desk.add(socket)
  segment(socket,0,.019,.029,.021,0x48629b)
  segment(socket,.019,.001,.022,.021,0xc89152)
  segment(socket,.020,.0001,.007,.007,0x252139)
  dressPencil(pen,socket)
  }
  const touch=touchShade(desk)
  const draw=inkRibbon(desk)
  const letter=manuscript(desk)
  desk.updateMatrixWorld(true)

  function place({age,ink,work}) {
    const transfer=phase(age,grip,land)
    const point=markAt(ink)
    if(work?.mix)point.lerp(tipAt(work.page),work.mix)
    const tip=dock.clone().lerp(point,transfer)
    tip.y+=.053*Math.sin(Math.PI*transfer)
    tip.z+=.008*Math.sin(Math.PI*transfer)
    const unit=new T.Object3D()
    unit.position.set(tip.x*5,0,(tip.z-.38)*5)
    const release=.77*(1-phase(age,reach,grip))
    const {wrist,palm,open}=guidePen(unit,.38-.314*transfer,release)
    pen.position.copy(tip)
    pen.quaternion.copy(unit.quaternion)
    pen.updateMatrixWorld(true)
    return {w:tip.clone().addScaledVector(wrist.sub(unit.position),.2),palm,open}
  }
  place({age:0,ink:0})
  let last=null
  // 桌上的稿纸什么时候铺开、收走。她离开座位以后也要把飘走的那几张收完。
  function tidy(time,seat){
    letter.update(last===null?0:Math.max(0,time-last),seat?.draw?.work,!!seat?.papers)
    last=time
  }
  function paint(rig,{age,ink,work}){
    const {w,palm,open}=place({age,ink,work})
    touch(phase(age,1.01,1.34)*(1-(work?.mix??0)))
    draw(ink)
    const hold=work?.hold??{left:0,right:0,grip:0,up:0,held:0,shove:0}
    if(age<=0&&!hold.left)return
    const right=Math.max(phase(age,.23,reach),hold.right), left=Math.max(phase(age,.08,1.34),hold.left)
    const hand=(side,goal,rotation,amount)=>{
      if(!amount)return
      const from=desk.worldToLocal(rig.bones['Hand'+side].getWorldPosition(v()))
      const wrist=from.lerp(goal,amount)
      wrist.y+=.048*Math.sin(Math.PI*amount)
      wrist.z+=(side==='R'?.026*(1-phase(amount,.42,.86)):.016)*Math.sin(Math.PI*amount)
      const q=rotate(.18,0,0).multiply(flatHand(side,.42)).slerp(rotation,amount)
      const world=desk.localToWorld(wrist)
      const target=rig.root.worldToLocal(world)
      rig.poseHand(side,target,q,1,0,{weight:.83*amount*(1-hold.up),y:target.y+.015})
      // 中间行程让掌心随前臂抬起。到达纸角与取笔位置时还原精确指姿。
      if(amount<1){
        const hand=rig.bones['Hand'+side]
        const elbow=rig.bones['Forearm'+side]
        const direction=elbow.worldToLocal(hand.getWorldPosition(v())).normalize()
        const axis=rig.bones['Middle01'+side].position.clone().normalize().applyQuaternion(hand.quaternion)
        const delta=new T.Quaternion().setFromUnitVectors(axis,direction)
        const load=.76*phase(amount,0,.30)*(1-phase(amount,.54,.96))
        hand.quaternion.premultiply(new T.Quaternion().slerp(delta,load))
      }
    }
    const rest={wrist:v(.128,.4434,.285),palm:flatHand('L',.44)}
    if(work?.mix){
      const page=steady(work)
      rest.wrist.lerp(page.wrist,work.mix);rest.palm.slerp(page.palm,work.mix)
    }
    if(hold.grip){
      const l=letter.grip(rig,work,'L'),r=letter.grip(rig,work,'R')
      rest.wrist.lerp(l.wrist,hold.grip);rest.palm.slerp(l.palm,hold.grip)
      w.lerp(r.wrist,hold.grip);palm.slerp(r.palm,hold.grip)
    }
    hand('L',rest.wrist,rest.palm,left)
    hand('R',w,palm,right)
    rig.poseFingers(1,open,right*(1-hold.grip),0)
    const pinky=rig.bones.Little01L
    const axis=v(1,0,0).applyQuaternion(rig.bones.HandL.getWorldQuaternion(new T.Quaternion()).invert().multiply(rig.root.quaternion))
    pinky.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis,.303*left*(1-hold.held)))
    // 举着稿子时手指按捧平板的样子扣住两边。
    if(hold.held)for(const key in rig.desk.local)if(/0[12][LR]$/.test(key))rig.bones[key].quaternion.slerp(rig.desk.local[key],hold.held)
  }
  return {paint,tidy,dispose(){desk.removeFromParent();desk.traverse(m=>{m.geometry?.dispose();m.material?.dispose()})}}
}
