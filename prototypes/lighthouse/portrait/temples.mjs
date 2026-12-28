// 躺下时右边的鬓角要拨到耳后。拨过去的那个形变只管到 |x| 大于 .56 的地方，梢头不跟着，会被扯直，支在脸颊上指着眼睛，这里再补一个。
// 平时怎么跟着头晃见 bangs.mjs，背后的长发见 portrait/hair。
import * as T from 'three'
const smooth=T.MathUtils.smoothstep
export function swingTemples(rig){
  const lock=rig.root.getObjectByName('07__右鬓角'),{attributes:{position:p},morphAttributes:{position:bends}}=lock.geometry
  const fall=new T.BufferAttribute(new Float32Array(3*p.count),3),paint=rig.expression
  fall.name='灯塔 · 垂落'
  for(let i=0;i<p.count;i++){
    const tip=(1-smooth(Math.abs(p.getX(i)),.56,.785))*(1-smooth(p.getY(i),.75,1.35))
    fall.setXYZ(i,-.11*tip,-.03*tip,-.57*tip)
  }
  const at=bends.push(fall)-1
  lock.updateMorphTargets()
  rig.expression=a=>{
    paint(a)
    lock.morphTargetInfluences[at]=a.droop??0
  }
}
