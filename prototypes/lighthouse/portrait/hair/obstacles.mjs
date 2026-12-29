// 挡住头发的东西：她自己的身子，还有地板、飘窗、床和画桌。单位米，家具按世界坐标算。
import * as T from 'three'
import {VRMSpringBoneCollider as Collider,VRMSpringBoneColliderShapeCapsule as Capsule,VRMSpringBoneColliderShapeSphere as Sphere} from '@desk/spike3d/vendor/three-vrm-springbone.module.js'
import {centre,size} from '../../motion/studio/pillow/nodes.mjs'
import {pillowFree,topAt} from '../../motion/studio/pillow.mjs'
import {SMALL} from '../head.mjs'
const {hypot,max,abs}=Math
const smooth=T.MathUtils.smoothstep
// 身子用几个球和胶囊代替。位置是模型站直时的坐标，和半径一样按模型单位，一个单位合 20 厘米。
// 胳膊比袖子粗一圈：头发是一列一列算的，两列中间空着，胳膊肘要留够地方才不会从中间戳出来。
export const scale=.2
export const parts=[
  ['Head',[0,1.32,.20],null,1.20*SMALL],
  ['Head',[0,.78,.30],null,.98*SMALL],
  ['Spine',[0,.20,.46],[0,-.55,.46],.56],
  ['Hips',[0,-1.00,.42],[0,-1.55,.45],.92],
  ['UpperArmL',[.62,-.02,.49],[1.30,-.27,.56],.35],
  ['UpperArmR',[-.62,-.02,.49],[-1.30,-.27,.56],.35],
  ['ForearmL',[1.38,-.29,.57],[1.86,-.44,.64],.23],
  ['ForearmR',[-1.38,-.29,.57],[-1.86,-.44,.64],.23],
]
// 陷得再深也按这个速度往外挪，不会一帧弹出去。
const speed=1.2
// 交给弹簧骨的几样：她的身子，和画桌的边。头发只是蹭着它们垂下去，一节一节滑过去就行。
export function solids(rig,{desk}){
  let push=0,yielding=0
  const {bones,boneInverses}=rig.root.getObjectByName('03__中分与左鬓角').skeleton
  const add=(parent,shape,reach)=>{
    const measure=shape.calculateCollision
    shape.calculateCollision=(...a)=>max(measure.apply(shape,a),-reach())
    const collider=new Collider(shape)
    parent.add(collider)
    return collider
  }
  const body=parts.map(([name,from,to,r])=>{
    const bone=rig.bones[name],inverse=boneInverses[bones.indexOf(bone)]
    const local=p=>new T.Vector3(...p).applyMatrix4(inverse)
    // 躺下以后头发夹在身子和床中间，铺成什么样由 lying.mjs 定，身子不再推。
    return add(bone,to?new Capsule({offset:local(from),tail:local(to),radius:r*scale}):new Sphere({offset:local(from),radius:r*scale}),()=>yielding)
  })
  // 桌边按世界坐标算，也要挂在她身上：弹簧骨每步只刷新它们共同的上一级，有一个没处挂，身子那几块就全留在原地不跟着走。
  // 头发不搭在桌面上，沿着一道斜坡滑到桌沿外侧，顺着垂下去。桌沿是弯的，中间往里凹，照画室里那张桌子量的。
  const at=(p,t,d,x,y)=>{t.set(x,y,0);return d}
  const brink=add(rig.root,{calculateCollision(_,p,r,t){
    if(abs(p.z)>desk.half)return 1
    const out=p.x-r-.035+2.075-.164*smooth(abs(p.z),0,1),up=p.y-r-desk.y
    return up>.32?1:up>0?at(p,t,.88*out+.47*up,.88,.47):at(p,t,out,1,0)
  }},()=>push)
  return {body,group:[{colliders:body},{colliders:[brink]}],
    ease(dt,amount){push=speed*dt;yielding=push*(1-amount)}}
}
// 台面和侧边之间倒个圆角，头发搭在边上时不会在两个方向之间来回跳。top、edge 是离台面、离侧边多远，朝外的方向拆成侧着的和朝上的两份交给 set。
const round=.05
function ledge(top,edge,set){
  const a=top+round,b=edge+round
  if(a>0&&b>0){const m=hypot(a,b);return set(m-round,b/m,a/m)}
  return top>edge?set(top,0,1):set(edge,1,0)
}
// 头发会搁在上面、靠在上面的几样，由 drape.mjs 让开。每件一个函数：给一点和头发的粗细，返回离面多远，陷进去是负的，朝外的方向写进 t。
// 挨着两个面时各算各的，两边都不会陷进去。
export function furniture({window:win}){
  const set=(t,d,x,y,z)=>{t[0]=x;t[1]=y;t[2]=z;return d}
  const bed=(x,z)=>x>1.30&&z>-1.02&&z<.82
  return [
    // 地板
    (x,y,z,r,t)=>set(t,y-r-.010,0,1,0),
    // 飘窗的坐垫
    (x,y,z,r,t)=>{
      const radius=hypot(x,z)
      if(z>-.9||abs(x)>.79*-z+.1)return 1
      return ledge(y-r-win.y,win.inner-radius-r*.5,(d,out,up)=>set(t,d,-x/radius*out,up,-z/radius*out))
    },
    // 弧窗的玻璃
    (x,y,z,r,t)=>{
      const radius=hypot(x,z)
      return z>-.9?1:set(t,2.43-r*.4-radius,-x/radius,0,-z/radius)
    },
    // 飘窗上的两只靠垫，弧面和 motion/life/cushion.mjs 里用的是同一条。
    (x,y,z,r,t)=>{
      if(z>-1.45||x<-1.25)return 1
      const blue=z+2.178,striped=z+1.807,dy=y-.28
      const b=-.888-.62*blue*blue-.44*dy*dy-.16*smooth(abs(blue),.185,.325)
      const s=-.854-.61*striped*striped-.46*dy*dy-.24*smooth(-striped,.093,.191)
      return set(t,x-r*.5-max(b,s)+.16*smooth(y,.501,.746),1,0,0)
    },
    // 床，连枕头一起
    (x,y,z,r,t)=>bed(x,z)?ledge(y-r*.7-bedTop(x,z),1.45-x,(d,out,up)=>set(t,d,-out,up,0)):1,
    // 叠在床尾的被子，朝着枕头那一面是齐的，靠屋里的一头从床沿上垂下来一点。她躺下、起来那一阵被子摊开着，头发另由 lying.mjs 摆。
    (x,y,z,r,t)=>{
      const front=.505-z,end=1.25-x
      return z<.77?ledge(y-r*.7-.475,max(front,end)-r*.5,(d,out,up)=>front>end?set(t,d,0,up,-out):set(t,d,-out,up,0)):1
    },
    // 床的里侧是塔墙，床头是一块矮板。
    (x,y,z,r,t)=>{
      const radius=hypot(x,z)
      return bed(x,z)?set(t,2.73-r*.5-radius,-x/radius,0,-z/radius):1
    },
    (x,y,z,r,t)=>bed(x,z)?set(t,max(z-r*.5+.915,y-.77),0,0,1):1,
  ]
}
// 床面，连枕头一起，有多高。枕头四周垫一道斜坡：头发从枕头上搭下来本来就悬着一段，发尾滑上去时也不会一下子跳高。
function bedTop(x,z){
  const u=abs(x-centre[0])-size.wide/2,v=abs(z-centre[1])-size.deep/2
  return max(.334+.056*smooth(-hypot(max(0,u),max(0,v)),-.06,0),topAt(pillowFree.top,x,z))
}
