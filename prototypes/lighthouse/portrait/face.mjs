// 她在房间里的脸。和桌面挂件是同一张：眉毛、嘴、眼珠、眼皮都由 desktop3d/face.mjs 画，这里只把屋里各个动作的表情交过去。
// 颜色归屋里的光管，见 living-light.mjs。
import * as T from 'three'
import {growEars} from '@desk/desktop3d/ears.mjs'
import {liven} from '@desk/desktop3d/face.mjs'
import {driftMap} from '@desk/desktop3d/facelight.mjs'
import {reshape} from '@desk/desktop3d/likeness.mjs'
import {closePinholes} from '@desk/desktop3d/pinholes.mjs'
import {tresses} from '@desk/desktop3d/tresses.mjs'
import {smoothBrows} from '@desk/desktop3d/unbrow.mjs'

export function fitFace(rig) {
  let skin
  rig.root.traverse(o=>{
    if(!o.isSkinnedMesh)return
    smoothBrows(o)
    if(o.name.startsWith('09__'))skin=o
  })
  closePinholes(skin.geometry)
  // 脸型、眼睛和耳朵照视频里的大肥鱼改过。针眼是照模型上的位置找的，所以先合针眼。
  reshape(rig.root)
  growEars(rig.root)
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
