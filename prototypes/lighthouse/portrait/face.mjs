// 她在房间里的脸。和桌面挂件是同一张：眉毛、嘴、眼珠、眼皮都由 desktop3d/face.mjs 画，这里只把屋里各个动作的表情交过去。
// 颜色归屋里的光管，见 living-light.mjs。
import * as T from 'three'
import {liven} from '@desk/desktop3d/face.mjs'
import {driftMap} from '@desk/desktop3d/facelight.mjs'
import {tresses} from '@desk/desktop3d/tresses.mjs'
import {smoothBrows} from '@desk/desktop3d/unbrow.mjs'
import {fillCheek} from './cheek.mjs'

// 脸的网格上有几个针眼大的破洞，在外眼角后面和眉心，走近了会露出底下的头发。洞口一圈的点捏到一处，洞就合上了。
// 每个洞的中心和大小，按模型的单位。
const holes=[[.813,.924,.947,.048],[-.817,.930,.951,.055],[.757,.987,1.015,.028],[-.751,.992,1.020,.022],[.559,1.035,1.193,.015],[-.056,.910,1.330,.056]]
function mend({attributes:{position:p}}) {
  for(const [x,y,z,r] of holes) {
    const rim=[]
    for(let i=0;i<p.count;i++)if(Math.hypot(p.getX(i)-x,p.getY(i)-y,p.getZ(i)-z)<r)rim.push(i)
    const middle=[0,1,2].map(k=>rim.reduce((sum,i)=>sum+p.getComponent(i,k),0)/rim.length)
    for(const i of rim)p.setXYZ(i,...middle)
  }
}

export function fitFace(rig) {
  let skin
  rig.root.traverse(o=>{
    if(!o.isSkinnedMesh)return
    smoothBrows(o)
    if(o.name.startsWith('09__'))skin=o
  })
  mend(skin.geometry)
  for(const side of ['右','左'])fillCheek(skin,skin.skeleton.bones.indexOf(rig.bones.Head),side)
  // 刘海和两鬓换成一绺一绺的发片，和桌面挂件是同一份。脸上的影子照它们画，要赶在前面。
  rig.locks=tresses(rig.root)
  // 灯在哪一边，每帧由 lamp.mjs 填进来。
  rig.lamp=new T.Vector3(-.57,.78,.48)
  // 刘海挪开了多少，每帧由 bangs.mjs 填进来，影子跟着它走。
  rig.drift=driftMap()
  const draw=liven(rig.root,rig.bones,rig.lamp,rig.drift),shape=rig.expression
  rig.expression=data=>{
    // 笑弯了的眼也是闭着的，眼皮往上拱。
    const p={...data,delight:Math.max(data.delight,data.face?.arc??0)}
    shape(p)
    draw({...p,joy:p.delight})
  }
}
