// 灯塔画室的长发。刘海、鬓角和呆毛是人物原来的，其余换成单独一个文件里的半扎：
// 背后的发面、两侧的大卷、耳下两绺和脑后的蝴蝶结。桌面挂件不经过这里。
// 有两副，样子一样：站着、走着、坐在画桌前用整片的，坐在飘窗、床上用拆成一缕一缕的。
import * as T from 'three'
import {springs} from './springs.mjs'
import {createStrands} from './strands/index.mjs'
// 人物模型里被换下的几块：左右长发、内层、耳下两绺和中央细束。
const former=/^(00|01|04|11|14|22)__/
export function attachHair(rig,part,layout){
  if(!part)return
  const {Head}=rig.bones
  const temple=rig.root.getObjectByName('03__中分与左鬓角'),ribbon=rig.root.getObjectByName('23__胸前领结')
  const [long,locks,bow,crown]=['半扎长发','半扎两侧','脑后蝴蝶结','Head'].map(name=>part.getObjectByName(name))
  if(!Head||!temple||!ribbon||!long||!locks||!bow||!crown)throw Error('半扎的头发与人物对不上')
  const away=[]
  rig.root.traverse(o=>{if(former.test(o.name))away.push(o)})
  for(const o of away)o.removeFromParent()
  const dye=name=>{
    const m=temple.material.clone()
    m.name=name
    m.onBeforeCompile=temple.material.onBeforeCompile
    return m
  }
  // 发面的颜色由 paint.mjs 画，底色留白，只用来量这里受多少光。
  const satin=name=>{
    const m=dye('缎发 · '+name)
    m.vertexColors=false
    m.color.set(0xffffff)
    return m
  }
  part.updateMatrixWorld(true)
  // 三块共用一副骨架。根部那一节换成人物自己的头，十一列发骨也挂过去。
  const {bones,boneInverses}=long.skeleton
  const skeleton=new T.Skeleton(bones.map(b=>b===crown?Head:b),boneInverses)
  for(const b of [...crown.children])Head.add(b)
  for(const [mesh,material] of [[long,satin('半扎')],[locks,dye('侧发 · 夜蓝')],[bow,ribbon.material]]){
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
  const strands=createStrands({
    meshes:{spread:loose('长发'),ears:loose('侧发'),inner:loose('里层'),crown:loose('头顶')},
    materials:{spread:satin('散开'),ears:dye('侧发 · 散开'),inner:satin('里层'),crown:satin('头顶')},
    joints:loose('骨节'),bed:loose('床面'),nook:loose('窗面'),skeleton,parent:temple.parent})
  // 穿哪一副由 strands 定：坐下就换上，起身以后等头发离开床沿、窗台再换回来。
  let loosened=false
  return {follow(time,seat){
    sway.follow(time,seat,loosened)
    loosened=strands.follow(time,seat)
    long.visible=locks.visible=!loosened
  }}
}
