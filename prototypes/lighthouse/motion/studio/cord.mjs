// 床头灯的拉绳。灯自己那根短绳贴着床舱里侧，站在床边够不着。从灯座另引一根，挂在肋条的铜环上，穿过床头的木拱，
// 绕过支架上的小滑轮垂到床头柱前面，绳头是一颗小木球，她站着抬手就捏得到。坐标以米计，和床舱同一套。
import * as T from 'three'
import {batch,box,cyl,draw,group,mapUV,mat,mesh,ring,tube} from '../../art/kit.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
const V=(...a)=>new T.Vector3(...a)
const {cos,exp,sin,PI}=Math
// 绳子半径，绕过滑轮时绳芯离轮心多远。
const thick=.0027,r=.0115,bent=r+thick
const x=1.17,z=-.865,wheel={x:x+bent,y:1.187,r}
/** 小木球平时垂在哪，半径多少。她站的地方和手的捏法都照它量。 */
export const knob={at:[x,.765,z],r:.012}
const top=V(x,wheel.y,z),rest=V(...knob.at),neck=.0165
// 米白和藏蓝两股绞在一起。只有米白，傍晚衬着窗外的天看不清；只有藏蓝，夜里看不清。twist 是绞一圈多长。
const twist=.018
const braid=()=>mapUV(draw(64,64,(c,w,h)=>{
  c.fillStyle='#f1dfbd';c.fillRect(0,0,w,h)
  c.fillStyle='#2c3f7a'
  for(const i of [-1,0,1]){c.beginPath();c.moveTo(i*w,0);c.lineTo((i+.44)*w,0);c.lineTo((i+1.44)*w,h);c.lineTo((i+1)*w,h);c.fill()}
}))
// 花纹绕着绳子走，沿绳子按实际长短排。
function wound(o){
  const {uv}=o.geometry.attributes,long=o.geometry.parameters.path.getLength()/twist
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getY(i),uv.getX(i)*long)
  return o
}

// 松手以后：弹簧把绳子收回去，顶到头轻轻磕一下，再左右晃几秒。from 是松手时离原处多远，since 是过了多久。
const back=.085,period=2*PI*Math.sqrt((top.y-rest.y)/9.8)
export function swinging(from,since){
  const k=exp(-since/.95)*(1-phase(since,3.2,4.6)),turn=cos(2*PI*since/period),rise=1-phase(since,0,back)
  return V(from.x*turn*k,from.y*rise-.006*exp(-(since-back)/.16)*sin(PI*Math.max(0,since-back)/.11)**2*(since>back),from.z*turn*k)
}

/** 挂在床舱上，镜头绕到近处把床舱收起来时，绳子跟着一起收。 */
export function hangCord(bed,suite){
  const finish=name=>bed.getObjectByName('bed_'+name).material
  const brass=finish('RolledEdge0'),dark=finish('Bell'),wood=finish('HeadPendant0Knot'),rope=mat(0xffffff,{map:braid(),roughness:.86})
  const root=group(suite);root.name='bed_LampCord';root.userData.keep=true
  suite.updateWorldMatrix(true,false)
  suite.matrixWorld.clone().invert().decompose(root.position,root.quaternion,root.scale)
  // 灯座到木拱那一截，每两个支点之间略略垂一点。
  const over=wheel.y+bent
  wound(tube(root,rope,[[2.156,1.222,-.845],[1.93,1.206,-.847],[1.70,1.207,-.850],[1.58,1.197,-.859],[1.454,over,z],[1.40,over,z]],thick,40))
  ring(root,brass,1.70,1.207,-.850,.0062,.0016,18).rotation.y=PI/2
  for(const [at,out] of [[1.4555,-1],[1.3505,1]]){
    const grommet=ring(root,brass,at,over,z,.0062,.0023,20)
    grommet.rotation.y=out*PI/2
  }
  // 支架：圆座钉在木拱正面，弯臂托着滑轮。
  const seat=cyl(root,brass,1.3478,1.168,z,.021,.0064,.0235,28);seat.rotation.z=PI/2
  const boss=cyl(root,dark,1.3425,1.168,z,.0125,.006,.0145,24);boss.rotation.z=PI/2
  tube(root,brass,[[1.345,1.168,z],[1.315,1.159,z],[1.270,1.150,z],[1.225,1.158,z],[wheel.x,wheel.y-.006,z]],.0042,28,8)
  for(const side of [-1,1])box(root,brass,wheel.x,wheel.y-.004,z+side*.0066,.0125,.030,.0022,.001)
  const axle=cyl(root,dark,wheel.x,wheel.y,z,.0032,.0195,.0032,14);axle.rotation.x=PI/2
  // 滑轮中间凹下去一圈，绳子陷在槽里。
  const groove=[[.0035,-.0052],[wheel.r+.0032,-.0052],[wheel.r+.0032,-.0038],[wheel.r,-.0012],[wheel.r,.0012],[wheel.r+.0032,.0038],[wheel.r+.0032,.0052],[.0035,.0052]]
  mesh(root,new T.LatheGeometry(groove.map(p=>new T.Vector2(...p)),28),dark,wheel.x,wheel.y,z).rotation.x=PI/2
  const round=[[1.352,over,z],[wheel.x+.03,over,z],[wheel.x,over,z]]
  for(let i=1;i<=6;i++)round.push([wheel.x-bent*sin(i*PI/12),wheel.y+bent*cos(i*PI/12),z])
  wound(tube(root,rope,round,thick,36))
  batch(root)
  // 滑轮以下这截和小木球归她拉，单独留着。拉长了花纹不跟着抻，从小球往上数，一圈还是一圈那么长。
  const own=rope.clone(),marks=own.map=rope.map.clone()
  const line=cyl(root,own,0,0,0,thick,1,thick,8),pull=group(root,...rest)
  line.name='bed_CordLine';pull.name='bed_CordKnob'
  const bead=mesh(pull,new T.SphereGeometry(knob.r,22,16),wood)
  bead.name='bed_CordBead'
  cyl(pull,brass,0,knob.r+.0018,0,.0032,.0052,.0046,14)
  cyl(pull,brass,0,-knob.r-.0006,0,.0040,.0022,.0026,12)
  for(const o of [line,pull])o.userData.keep=true
  const at=V(),up=V(0,1,0),way=V()
  /** 小木球这一刻在哪。绳子从滑轮边上绷直到它。 */
  function hang(point){
    at.copy(point)
    way.copy(top).sub(at)
    const length=way.length()
    pull.position.copy(at);pull.quaternion.setFromUnitVectors(up,way.normalize())
    const low=at.addScaledVector(way,neck)
    line.position.copy(low).add(top).multiplyScalar(.5)
    line.quaternion.copy(pull.quaternion);line.scale.y=length-neck
    marks.repeat.y=(length-neck)/twist
  }
  hang(rest)
  root.userData.hang=hang
  return root
}
