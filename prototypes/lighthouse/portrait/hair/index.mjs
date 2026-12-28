// 灯塔画室的长发。和桌面挂件是同一头，只是接上了会摆的骨头，脑后多两条细辫、一只蝴蝶结，都在单独一个文件里。
// 刘海、鬓角和呆毛是人物原来的，跟着头走。桌面挂件不经过这里。
// 平时由弹簧骨推着摆，坐在飘窗上怎么让开靠垫见 nook.mjs，上了床怎么铺、怎么跟着翻身见 lying.mjs。
import * as T from 'three'
import {tuck} from '@desk/desktop3d/ears.mjs'
import {springs} from './springs.mjs'
import {byWindow} from './nook.mjs'
import {lying} from './lying.mjs'
import {plait} from './plait.mjs'
// 人物模型里原来的那几块：左右长发、内层、耳下两绺和中央细束。
const former=/^(00|01|04|11|14|22)__/
// 站着不动时，发尾自己漂开这么多米。
const drift=.055
export function attachHair(rig,part,layout){
  if(!part)return
  const {Head}=rig.bones
  const temple=rig.root.getObjectByName('03__中分与左鬓角'),ribbon=rig.root.getObjectByName('23__胸前领结')
  const [long,braids,bow,crown]=['长发','发辫','脑后蝴蝶结','Head'].map(name=>part.getObjectByName(name))
  if(!Head||!temple||!ribbon||!long||!braids||!bow||!crown)throw Error('长发与人物对不上')
  const away=[]
  rig.root.traverse(o=>{if(former.test(o.name))away.push(o)})
  for(const o of away)o.removeFromParent()
  // 耳朵旁边的头发收到耳朵后面去，和桌面挂件一样。
  tuck(long.geometry)
  plait(braids.geometry)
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
  // 坐在飘窗上往后靠，右耳会扎进身后的靠垫里，跟着头发一起让。左右两只原来合用一份材料，要各改各的，就各用各的。
  const ears=[]
  rig.root.traverse(o=>{if(/^(16|17)__/.test(o.name))ears.push(o)})
  for(const ear of ears)ear.material=same(ear.material,ear.material.name)
  const sway=springs(rig,skeleton,long.userData,layout,drift)
  const lean=byWindow(rig,[long,braids,bow,...ears],part.getObjectByName('让开·窗面')),bed=lying(rig,long,bow)
  let clock,laid=false
  return {follow(time,seat){
    const near=lean(time-clock,seat?.support?.swell)
    clock=time
    sway.follow(time,seat,laid||near)
    laid=bed(time,seat)
  }}
}
