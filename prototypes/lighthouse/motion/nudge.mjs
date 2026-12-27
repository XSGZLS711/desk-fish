// 垫子一颠，搁在上面的玩偶、靠垫、画册跟着晃一下。她躺下以后床垫往她那边斜，玩偶也歪过来一点。
import * as T from 'three'
/** o 绕着自己底下那一点转，不离开垫子。axis 是转轴，在它父级的坐标里，正着转就是往她那边歪。 */
export function nudge(o,axis,{swing=3.2,lean=.045}={}){
  o.updateWorldMatrix(true,true)
  const box=new T.Box3().setFromObject(o),foot=o.parent.worldToLocal(box.getCenter(new T.Vector3()).setY(box.min.y))
  const from=o.position.clone().sub(foot),attitude=o.quaternion.clone(),turn=new T.Quaternion(),spin=new T.Vector3(...axis)
  let tilt=0,drop=0
  return s=>{
    const bob=s?.bob??0,sunk=s?s.load*s.recline:0,a=swing*bob+lean*sunk,b=.45*bob+.006*sunk
    if(a===tilt&&b===drop)return
    tilt=a;drop=b
    turn.setFromAxisAngle(spin,a)
    o.quaternion.copy(turn).multiply(attitude)
    o.position.copy(from).applyQuaternion(turn).add(foot)
    o.position.y-=b
  }
}
