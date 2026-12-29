// 躺下时右边的鬓角要拨到耳后，梢头落在枕头上。往耳后拨的那个形变是举手时用的，贴着脸颊的那几绺会一直收到脑袋里去，
// 这里再补一个，和它合起来正好是躺着的样子，搭在枕头上的几绺怎么躺见 drape.mjs。平时怎么跟着头晃见 bangs.mjs。
import * as T from 'three'
import {SWEPT,carry} from '@desk/desktop3d/tresses.mjs'
import {drape} from './drape.mjs'
const smooth=T.MathUtils.smoothstep
// 躺好时往耳后拨的那个用了几成，见 life/bed.mjs。
const share=.64
// 躺好时每一处挪开多少：靠外的往后收，靠着脸颊的收得多一点。
function laid({x,y}){
  const inner=1-smooth(Math.abs(x),.56,.785),low=1-smooth(y,.75,1.35)
  return new T.Vector3(-.081-.029*inner,-.03*inner,-.432-.138*inner).multiplyScalar(low)
}
export function swingTemples(rig){
  const lock=rig.root.getObjectByName('07__右鬓角'),{attributes:{position:{count}},morphAttributes:{position:bends}}=lock.geometry,paint=rig.expression
  const own=rig.locks.filter(({mesh})=>mesh===lock),moves=carry(own,count,laid)
  drape(own,moves)
  const fall=new T.BufferAttribute(moves.map((v,i)=>v-share*bends[0].array[i]),3)
  fall.name=SWEPT+' · 垂落'
  const at=bends.push(fall)-1
  lock.updateMorphTargets()
  rig.expression=a=>{
    paint(a)
    lock.morphTargetInfluences[at]=a.droop??0
  }
}
