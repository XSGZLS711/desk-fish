// 她脸上的影子往哪边落：屋里每盏灯照到脸上多少，合起来是从哪一边来的。灯和头是搭出来的，不读模型，没有私有素材也能跑。
// 影子画成什么样在 apps/widget/test/desktop3d-face.test.mjs 里查。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const T=await import('three')
const {followLamp,lampOn}=await import('../portrait/lamp.mjs')
const {PI,abs}=Math

// 一间只有天光、灯和一颗头的屋子。单位是米，头在正中，脸离地一米二，朝着 +Z。
function room(...lamps) {
  const scene=new T.Scene(),head=new T.Bone()
  head.scale.setScalar(.2)
  head.position.y=1.05
  scene.add(new T.HemisphereLight(0xffffff,0xffffff,.6),head)
  for(const lamp of lamps)scene.add(lamp,...lamp.target?[lamp.target]:[])
  return {scene,head,
    from(turn=0){
      head.rotation.y=turn
      scene.updateMatrixWorld(true)
      return lampOn(scene.children.filter(o=>o.isLight),head.matrixWorld,new T.Vector3())
    }}
}
const at=(lamp,...p)=>{lamp.position.set(...p);return lamp}

test('灯在哪一边，光就从哪一边来。灯关了、她背过身去，这一盏就不算',()=>{
  const lamp=at(new T.PointLight(0xffffff,1,4,1.8),1,1.3,1),{from}=room(lamp),lit=from()
  assert.ok(abs(lit.length()-1)<1e-9&&lit.x>.3&&lit.z>.3&&lit.y>0)
  // 她转过去、灯还在脸前面，方向在屋里不变多少；灯到了脑后，就只剩头顶的天光。
  assert.ok(from(.8).angleTo(lit)<.25)
  assert.ok(from(.8+PI).y>.999)
  lamp.intensity=0
  assert.ok(from().y>.999)
  lamp.intensity=1
  lamp.visible=false
  assert.ok(from().y>.999)
})

test('近的、对准了照的灯算得多，照不到那么远的、从地板返上来的不算',()=>{
  const left=at(new T.PointLight(0xffffff,1,4,1.8),.8,1.2,.8),right=at(new T.PointLight(0xffffff,1,4,1.8),-1.6,1.2,1.6)
  assert.ok(room(left,right).from().x>.2)
  assert.ok(room(at(new T.PointLight(0xffffff,9,1,1.8),2,1.2,2)).from().y>.999,'照不到那么远')
  assert.ok(room(at(new T.DirectionalLight(0xffffff,3),0,-3,.4)).from().y>.999,'地板返上来的')
  // 台灯照着别处时不算，转过来对着她才算。
  const desk=at(new T.SpotLight(0xffffff,3,4,.5,.5,1.5),1.2,1.6,1.2)
  desk.target.position.set(3,0,3)
  assert.ok(room(desk).from().y>.999)
  desk.target.position.set(0,1.2,0)
  assert.ok(room(desk).from().x>.3)
  // 平行光按灯和靶子的连线算，和摆在哪里无关。
  const sun=at(new T.DirectionalLight(0xffffff,3),5,6,5)
  sun.target.position.set(4,5,4)
  const {x,y,z}=room(sun).from()
  assert.ok(abs(x-z)<1e-9&&x>.3&&y>x)
})

test('一盏灯也没有时也给得出方向；灯一开，影子几格里挪过去，不是一下跳过去',()=>{
  const lamp=at(new T.PointLight(0xffffff,3,4,1.8),1,1.2,.4),{scene,head}=room(lamp),rig={bones:{Head:head},lamp:new T.Vector3()}
  const none=lampOn([],head.matrixWorld,new T.Vector3())
  assert.ok(none.length()>.9&&none.y>0&&none.z>0)
  const follow=followLamp(rig,scene),step=1/30
  lamp.visible=false
  scene.updateMatrixWorld(true)
  follow(0)
  assert.ok(rig.lamp.y>.999,'头一帧直接到位')
  lamp.visible=true
  const to=lampOn(scene.children.filter(o=>o.isLight),head.matrixWorld,new T.Vector3()),far=to.angleTo(rig.lamp)
  assert.ok(far>.8)
  let was=rig.lamp.clone(),most=0
  for(let time=step;time<1;time+=step){
    follow(time)
    most=Math.max(most,rig.lamp.angleTo(was))
    was=rig.lamp.clone()
    assert.ok(abs(was.length()-1)<1e-9)
  }
  assert.ok(most<.3*far&&rig.lamp.angleTo(to)<.02,`一格挪了 ${most}，最后还差 ${rig.lamp.angleTo(to)}`)
  // 停在同一刻重画不动，从头重播时直接到位。
  lamp.visible=false
  follow(1)
  const still=rig.lamp.clone()
  follow(1)
  assert.ok(rig.lamp.angleTo(still)<1e-6)
  follow(0)
  assert.ok(rig.lamp.y>.999)
})
