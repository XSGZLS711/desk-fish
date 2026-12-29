// 她在屋里的两只耳朵。长什么样、转头时怎么落后，和桌面挂件是同一份，见 desktop3d/ears.mjs。这里只管屋里的事：
// 什么时候抬起、垂下，枕到枕头上、身边有东西挡着时怎么收。
import {MathUtils,Matrix4,Vector3} from 'three'
import {moodOf,wagging} from '@desk/desktop3d/ears.mjs'
import {knob} from '../motion/studio/cord.mjs'
const {atan2,hypot,max,sin}=Math,smooth=MathUtils.smoothstep
// 手从耳朵底下过时，抬起这么多弧度让开。
const DODGE=.36
// 仰着枕到枕头上时，头是往右歪一点的，右耳正好压在底下。耳朵软，枕头把它往前顶开，就摊在枕面上，尖朝床边，白边朝上：
// 往前折几成，再抬起多少弧度。不摊开它会整只扎进枕头里。
const SPREAD={fold:1.5,lift:.3}
// 床头灯的拉绳垂在她站的地方旁边，一转身耳尖就扫过去。绳子转到耳朵这一边、离头心不到 near 这么远（模型单位）时，耳朵先往后折，
// 等它过去再放开。from、to 是绳子从多靠前、多靠后开始算，正侧面是 0，往前为正，弧度。
const CORD={near:[2.05,2.35],from:[.15,.75],to:[-1.1,-.55]}

// 要在 fitFace 之后调用，那里先换上新耳朵。
export function swingEars({root,bones}){
  const wag=wagging(root,bones),{skeleton}=root.getObjectByName('03__中分与左鬓角'),inverse=skeleton.boneInverses[skeleton.bones.indexOf(bones.Head)]
  const cord=new Vector3(),model=new Matrix4()
  // 拉绳在头的哪一边、哪个方向，换成那一边的耳朵要折几成。
  const shy=()=>{
    cord.setFromMatrixPosition(bones.Head.matrixWorld)
    if(hypot(cord.x-knob.at[0],cord.z-knob.at[2])>.6)return {L:0,R:0}
    cord.set(knob.at[0],cord.y+.12,knob.at[2]).applyMatrix4(model.multiplyMatrices(bones.Head.matrixWorld,inverse).invert())
    const close=1-smooth(hypot(cord.x,cord.z),...CORD.near)
    const fold=side=>{const turn=atan2(cord.z,side*cord.x);return close*(1-smooth(turn,...CORD.from))*smooth(turn,...CORD.to)}
    return {L:fold(1),R:fold(-1)}
  }
  // 每帧摆好头以后调用。twitch 是动作里叫耳朵扇一下，face 是这一刻的表情，两样都让耳朵抬起或者垂下。站着不动时也轻轻扇着，走起来扇得大一点。
  return (time,{twitch,face,droop=0},{active,look,tuckFin=0,raiseFins=0,foldFin=0})=>{
    const up=.5*moodOf(face)+1.4*twitch+DODGE*raiseFins+sin(8.4*time-.39)*(.012+.03*active)
    // 朝屋里侧过去睡，右耳整只在头底下，改成往后折平。
    const spread=droop*(1-tuckFin),fold=shy()
    wag(time,{L:up+.07*look,R:up-.07*look+SPREAD.lift*spread},{L:max(fold.L,foldFin),R:fold.R+tuckFin-SPREAD.fold*spread})
  }
}
