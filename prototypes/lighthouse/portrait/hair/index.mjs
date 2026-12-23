// 灯塔画室的长发。刘海、鬓角和呆毛是人物原来的，其余换成单独一个文件里的半扎：
// 背后的发面、两侧的大卷、耳下两绺和脑后的蝴蝶结。桌面挂件不经过这里。
import * as T from 'three'
import {springs} from './springs.mjs'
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
  const strands=name=>{
    const m=temple.material.clone()
    m.name=name
    m.onBeforeCompile=temple.material.onBeforeCompile
    return m
  }
  // 发面的颜色由 paint.mjs 画，底色留白，只用来量这里受多少光。
  const satin=strands('缎发 · 半扎')
  satin.vertexColors=false
  satin.color.set(0xffffff)
  part.updateMatrixWorld(true)
  // 三块共用一副骨架。根部那一节换成人物自己的头，十一列发骨也挂过去。
  const {bones,boneInverses}=long.skeleton
  const skeleton=new T.Skeleton(bones.map(b=>b===crown?Head:b),boneInverses)
  for(const b of [...crown.children])Head.add(b)
  for(const [mesh,material] of [[long,satin],[locks,strands('侧发 · 夜蓝')],[bow,ribbon.material]]){
    mesh.bind(skeleton,new T.Matrix4())
    mesh.material=material
    mesh.castShadow=mesh.receiveShadow=true
    mesh.frustumCulled=false
    // 排在身子和家具后面画。先画的话，后来被挡住的那些也要算一遍光，写译稿时每帧多花一毫秒多。
    mesh.renderOrder=.5
    temple.parent.add(mesh)
  }
  return springs(rig,skeleton,long.userData,layout)
}
