// 躺下时长发从正中分开，往两边拨，不压在身子底下。
import * as T from 'three'
// 每一节该指的方向，从头朝脚量起，往外为正，单位度。
// 靠屋子这边铺过枕头，搭下床沿。最外一列用 outer，挨着分缝的用 under，中间的几列取中。
const near={outer:[52,82,92,92,88,80,72],under:[72,92,98,96,90,82,74]}
// 靠墙那边窄，铺不开，几列都往身子那边收一点，发尾盖在被子底下。
const far={
  0:[5,4,3,2,1,0,0],24:[6,0,-3,-5,-6,-6,-6],48:[4,-5,-10,-13,-14,-14,-14],
  72:[2,-12,-20,-24,-26,-26,-24],90:[0,-14,-24,-30,-32,-32,-28],108:[2,-12,-22,-30,-34,-34,-32],
}
const V=(...a)=>new T.Vector3(...a)
// 从走向和朝外的一面搭出坐标架。
function frame(along,out){
  const side=V().crossVectors(along,out).normalize()
  return new T.Matrix4().makeBasis(along,V().crossVectors(side,along).normalize(),side)
}
// axes 是每一节站直时的走向，按列排，每列从发根到发梢。返回每一节在上一节之后还要多转多少。
export function parting(axes,columns,rows){
  return columns.flatMap((q,c)=>{
    const side=q<0?-1:1,outer=T.MathUtils.smoothstep(-q,45,88),turn=T.MathUtils.degToRad(q)
    const face=V(Math.sin(turn),0,-Math.cos(turn)),before=new T.Quaternion()
    return Array.from({length:rows},(_,k)=>{
      const angle=T.MathUtils.degToRad(q<0?near.under[k]+(near.outer[k]-near.under[k])*outer:far[q][k])
      // 发根还朝着原来那一面，两节以后转成平躺，朝天的是她正面那一侧。
      const up=face.clone().lerp(V(0,0,1),T.MathUtils.smoothstep(k,-1,2)).normalize()
      const lie=frame(V(side*Math.sin(angle),-Math.cos(angle),0),up).multiply(frame(axes[c*rows+k],face).transpose())
      const whole=new T.Quaternion().setFromRotationMatrix(lie),more=before.clone().invert().multiply(whole)
      before.copy(whole)
      return more
    })
  })
}
