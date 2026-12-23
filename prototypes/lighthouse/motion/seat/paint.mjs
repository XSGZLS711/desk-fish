// 平时在稿纸本子上画一颗四芒星，有译稿时写译稿。坐标从髋心量，正 X 向她的左手，正 Z 朝桌子里侧。
import * as T from 'three'
import { dressPencil } from './pencil.mjs'
import { manuscript,steady,tipAt,markAt,onPad } from './draft.mjs'
import { phase } from '@desk/room3d/actor/steps.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
import { nib } from '../../art/workbench/papers.mjs'
import { flatHand, guidePen } from '@desk/desktop3d/desk-hands.mjs'
const v=(...p)=>new T.Vector3(...p)
const dock=v(nib.x,.425,nib.z)
const reach=1.15, grip=1.74, land=2.68, done=4.96
export const paintDuration=done+land+.40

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

// 让手指正下方的纸稍微压暗。阴影和纸面共用高度，离手后随距离淡出。
function touchShade(desk){
  // 左手五个指腹落在纸上的地方，最后一块是掌心底下淡淡的一片。
  const dots=[[.007,.370,.018,.016],[.019,.382,.018,.016],[.038,.378,.018,.016],[.060,.364,.017,.016],[.001,.323,.018,.017],[.034,.345,.06,.046]]
  const material=new T.MeshBasicMaterial({color:0x5b3440,transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide})
  material.forceSinglePass=true
  const geometry=new T.BufferGeometry()
  const points=[],alpha=[],indices=[]
  for(const [cx,cz,rx,rz] of dots){
    const offset=points.length/3
    for(let j=0;j<6;j++)for(let i=0;i<25;i++){
      const a=i*Math.PI/12,d=j/5
      const {x,y,z}=onPad(cx+d*rx*Math.sin(a),cz+d*rz*Math.cos(a))
      points.push(x,y+.00027,z)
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
export function stationery(scene,layout,source,left) {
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
  const letter=manuscript(desk,left)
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
  // star 是本子上那颗星画了多少，换了一页就从头画。
  function paint(rig,{age,ink,work,star}){
    const {w,palm,open}=place({age,ink,work}),rest=steady(work)
    touch(phase(age,1.01,1.34)*rest.press)
    letter.update(work,star)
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
    if(hold.grip){
      const l=letter.grip(rig,work,'L'),r=letter.grip(rig,work,'R')
      rest.wrist.lerp(l.wrist,hold.grip);rest.palm.slerp(l.palm,hold.grip)
      w.lerp(r.wrist,hold.grip);palm.slerp(r.palm,hold.grip)
    }
    hand('L',rest.wrist,rest.palm,left)
    hand('R',w,palm,right)
    rig.hands.R.toward('pen',right).toward('letGo',right*open)
    rig.hands.L.toward('press',left)
    // 举稿子时先按住两角，拖出桌沿以后再从两边夹住。
    for(const side of ['L','R'])rig.hands[side].toward('press',hold.grip).toward('letter',hold.held)
  }
  return {paint,dispose(){desk.removeFromParent();desk.traverse(m=>{m.geometry?.dispose();m.material?.map?.dispose();m.material?.dispose()})}}
}
