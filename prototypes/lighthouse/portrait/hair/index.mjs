// 灯塔画室的长发。和桌面挂件是同一头，只是接上了会摆的骨头，脑后多两条细辫、一只蝴蝶结，都在单独一个文件里。
// 刘海、鬓角和呆毛是人物原来的，跟着头走。桌面挂件不经过这里。
// 有两副，样子一样：平时用整片的，坐在飘窗上也是它，见 nook.mjs。坐到床上换成剪成一绺一绺的，见 strands/。
import * as T from 'three'
import {springs} from './springs.mjs'
import {byWindow} from './nook.mjs'
import {createStrands} from './strands/index.mjs'
// 人物模型里原来的那几块：左右长发、内层、耳下两绺和中央细束。
const former=/^(00|01|04|11|14|22)__/
export function attachHair(rig,part,layout){
  if(!part)return
  const {Head}=rig.bones
  const temple=rig.root.getObjectByName('03__中分与左鬓角'),ribbon=rig.root.getObjectByName('23__胸前领结')
  const [long,braids,bow,crown]=['长发','发辫','脑后蝴蝶结','Head'].map(name=>part.getObjectByName(name))
  if(!Head||!temple||!ribbon||!long||!braids||!bow||!crown)throw Error('长发与人物对不上')
  const away=[]
  rig.root.traverse(o=>{if(former.test(o.name))away.push(o)})
  for(const o of away)o.removeFromParent()
  // 头发和刘海同一种颜料，蝴蝶结和胸前的领结同一种料子。坐在飘窗上时要另外改，所以各用各的。
  const same=(from,name)=>Object.assign(from.clone(),{name,onBeforeCompile:from.onBeforeCompile}),dye=name=>same(temple.material,'夜蓝 · '+name)
  part.updateMatrixWorld(true)
  // 三块共用一副骨架。根部那一节换成人物自己的头，十一列发骨也挂过去。
  const {bones,boneInverses}=long.skeleton
  const skeleton=new T.Skeleton(bones.map(b=>b===crown?Head:b),boneInverses)
  for(const b of [...crown.children])Head.add(b)
  for(const [mesh,material] of [[long,dye('长发')],[braids,dye('发辫')],[bow,same(ribbon.material,ribbon.material.name+' · 脑后')]]){
    mesh.bind(skeleton,new T.Matrix4())
    mesh.material=material
    mesh.castShadow=mesh.receiveShadow=true
    mesh.frustumCulled=false
    // 排在身子和家具后面画。先画的话，后来被挡住的那些也要算一遍光，写译稿时每帧多花一毫秒多。
    mesh.renderOrder=.5
    temple.parent.add(mesh)
  }
  const sway=springs(rig,skeleton,long.userData,layout)
  const loose=name=>part.getObjectByName('散开·'+name)
  const lean=byWindow(rig,[long,braids,bow],loose('窗面'))
  const strands=createStrands({
    meshes:{spread:loose('长发'),crown:loose('头顶')},materials:{spread:dye('散开'),crown:dye('头顶')},
    joints:loose('骨节'),bed:loose('床面'),skeleton,parent:temple.parent})
  // 穿哪一副由 strands 定：坐到床上就换上，起身以后等头发离开床沿再换回来。
  let loosened=false,clock
  return {follow(time,seat){
    const near=lean(time-clock)
    clock=time
    sway.follow(time,seat,loosened||near)
    loosened=strands.follow(time,seat)
    long.visible=!loosened
  }}
}
