// 她睡熟以后头上一个一个飘起来的 z。隔多久一个、多大、怎么飘，和图案、颜色都照桌面上她睡觉时的那一套。
// 在屋里它们真的浮在枕头上方，朝着镜头，被床帘挡住的就看不见。
import * as T from 'three'
import {marksAt,printed} from '@desk/desktop3d/marks.mjs'
// 桌面上刚冒出来时在画面的哪里，对着屋里的哪一点。往右飘的，在屋里朝床尾飘。
const FROM=[1.18,2.02],AT=[1.79,.73,-.31]
// 桌面上的一格，在屋里飘这么多米，画这么大。
const DRIFT=.27,SIZE=.2
export function snooze(scene){
  const map=typeof document==='undefined'?null:printed('zed','sea'),air=new T.Group()
  air.name='zzz'
  // 三个一开始就备好，和屋里别的一起编着色器，头一回冒出来不会顿一下。
  const pool=Array.from({length:3},()=>new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false})))
  for(const one of pool){one.visible=false;air.add(one)}
  scene.add(air)
  /** now 是这一串飘了几秒（t）、有多浓（much），醒着时没有。 */
  return now=>{
    const list=now?.much>0?marksAt('sleep',now.t):[]
    pool.forEach((one,i)=>{
      const mark=list[i]
      one.visible=!!mark
      if(!mark)return
      const {x,y,size,turn,alpha}=mark
      one.position.set(AT[0],AT[1]+DRIFT*(y-FROM[1]),AT[2]+DRIFT*(x-FROM[0]))
      // 图案四周留了边，放大到长边正好是 size。
      one.scale.setScalar(SIZE*size*32/26)
      one.material.rotation=turn
      one.material.opacity=alpha*now.much
    })
  }
}
