// 挡住头发的东西：她自己的身子，还有地板、飘窗、床和画桌。单位米，家具按世界坐标算。
import * as T from 'three'
import {VRMSpringBoneCollider as Collider,VRMSpringBoneColliderShapeCapsule as Capsule,VRMSpringBoneColliderShapeSphere as Sphere} from '@desk/spike3d/vendor/three-vrm-springbone.module.js'
const {hypot,max,min,abs}=Math
const smooth=T.MathUtils.smoothstep
// 身子用几个球和胶囊代替。位置是模型站直时的坐标，和半径一样按模型单位，一个单位合 20 厘米。
const scale=.2
const body=[
  ['Head',[0,1.32,.20],null,1.20],
  ['Head',[0,.78,.30],null,.98],
  ['Spine',[0,.20,.46],[0,-.55,.46],.56],
  ['Hips',[0,-1.00,.42],[0,-1.55,.45],.92],
  ['UpperArmL',[.62,-.02,.49],[1.30,-.27,.56],.27],
  ['UpperArmR',[-.62,-.02,.49],[-1.30,-.27,.56],.27],
  ['ForearmL',[1.38,-.29,.57],[1.86,-.44,.64],.19],
  ['ForearmR',[-1.38,-.29,.57],[-1.86,-.44,.64],.19],
]
// 陷得再深也按这个速度往外挪，不会一帧弹出去。
const speed=1.2
// columns 是每列头发的方位角，正后方为零，往她左手边为正。躺下时左手边靠墙。
export function obstacles(rig,layout,columns){
  // 一步里最多往外挪多远。lying 从零到一是躺下的程度，那时靠墙的几列收进被子，身子不推它们，换被子兜住。
  const reach={always:0,standing:0,lying:0}
  const gentle=(shape,when='always')=>{
    const measure=shape.calculateCollision
    shape.calculateCollision=(...a)=>max(measure.apply(shape,a),-reach[when])
    return new Collider(shape)
  }
  const {bones,boneInverses}=rig.root.getObjectByName('03__中分与左鬓角').skeleton
  const wrap=when=>body.map(([name,from,to,r])=>{
    const bone=rig.bones[name],inverse=boneInverses[bones.indexOf(bone)]
    const local=p=>new T.Vector3(...p).applyMatrix4(inverse)
    const shape=to?new Capsule({offset:local(from),tail:local(to),radius:r*scale}):new Sphere({offset:local(from),radius:r*scale})
    const collider=gentle(shape,when)
    bone.add(collider)
    return collider
  })
  const whole=wrap('always'),upright=wrap('standing')
  // 家具的每个面各算各的，挨着两个面时两边都不会陷进去。返回离面的距离，朝外的方向写进 t。
  const surface=(distance,when)=>gentle({calculateCollision:(_,p,r,t)=>distance(p.x,p.y,p.z,r,t)},when)
  const faces=furniture(layout)
  const [floor,seat,glass,cushions,wall,board,quilt,table,brink]=['floor','seat','glass','cushions','wall','board','quilt','table','brink'].map(k=>surface(faces[k]))
  const tuck=surface(faces.tuck,'lying')
  const groups=columns.map(q=>{
    const inside=q>=0
    // 靠墙的几列越靠外垫得越高，躺下时一层压着一层，不会互相穿出来。
    const mattress=surface(faces.mattress(inside?.045*min(1,q/90):0))
    // 耳下两绺短，够不着桌沿，搭在桌面上就行。其余的滑到桌沿外侧。
    return [{colliders:inside?upright:whole},{colliders:[floor,seat,glass,cushions,wall,board,inside?tuck:quilt,mattress,abs(q)>100?table:brink]}]
  })
  return {groups,ease(dt,lying){
    reach.always=speed*dt
    reach.standing=reach.always*(1-lying)
    reach.lying=reach.always*lying
  }}
}
function furniture({window:win,desk}){
  const set=(t,d,x,y,z)=>{t.set(x,y,z);return d}
  // 台面和侧边之间倒个圆角，头发搭在边上时不会在两个方向之间来回跳。x、z 是侧边朝外的方向。
  const round=.05
  const ledge=(t,top,edge,x,z)=>{
    const a=top+round,b=edge+round
    if(a>0&&b>0){const m=hypot(a,b);return set(t,m-round,b/m*x,a/m,b/m*z)}
    return top>edge?set(t,top,0,1,0):set(t,edge,x,0,z)
  }
  const front=desk.x+desk.depth/2
  return {
    floor:(x,y,z,r,t)=>set(t,y-r-.010,0,1,0),
    seat(x,y,z,r,t){
      const radius=hypot(x,z)
      if(z>-.9||abs(x)>.79*-z+.1)return 1
      return ledge(t,y-r-win.y,win.inner-radius-r*.5,-x/radius,-z/radius)
    },
    glass(x,y,z,r,t){
      const radius=hypot(x,z)
      if(z>-.9)return 1
      return set(t,2.43-r*.4-radius,-x/radius,0,-z/radius)
    },
    // 飘窗上的两只靠垫，弧面和 motion/life/cushion.mjs 里用的是同一条。
    cushions(x,y,z,r,t){
      if(z>-1.45||x<-1.25)return 1
      const blue=z+2.178,striped=z+1.807,dy=y-.28
      const b=-.888-.62*blue*blue-.44*dy*dy-.16*smooth(abs(blue),.185,.325)
      const s=-.854-.61*striped*striped-.46*dy*dy-.24*smooth(-striped,.093,.191)
      return set(t,x-r*.5-max(b,s)+.16*smooth(y,.501,.746),1,0,0)
    },
    mattress:lift=>(x,y,z,r,t)=>{
      if(x<1.38||z<-.93||z>.82)return 1
      const u=(x-1.897)/.33,v=(z+.546)/.254
      const pillow=max(0,1-u*u)*max(0,1-v*v)
      const height=max(.334,pillow>0?.361+.094*pillow**.46:0)
      return ledge(t,y-r*.7-height-lift,1.45-x,-1,0)
    },
    // 床的里侧是塔墙，床头是一块矮板。
    wall:(x,y,z,r,t)=>x<1.30||z<-1.02||z>.82?1:set(t,2.50-x-r*.5,-1,0,0),
    board:(x,y,z,r,t)=>x<1.30||z<-1.02||z>.82?1:set(t,max(z-r*.5+.915,y-.77),0,0,1),
    // 盖好的被子靠墙那条边，头发从外侧绕过去，高过被面就搭在上头。
    quilt:(x,y,z,r,t)=>x<2.12||z>.82?1:set(t,max(x-r*.5-2.325,y-.56,-.20-z),1,0,0),
    // 靠墙那几列收在被子底下。被边越往外越薄，头发拢在里面才盖得住，被口外面留一段喇叭口。
    tuck(x,y,z,r,t){
      if(x<1.9||y>.7||z>.82)return 1
      const m=hypot(1,.45)
      return set(t,(2.125+.45*max(0,-.17-z)-x-r*.35)/m,-1/m,0,z<-.17?-.45/m:0)
    },
    table:(x,y,z,r,t)=>abs(z)>desk.half||y<desk.y-.06?1:ledge(t,y-r-desk.y,x-r-front,1,0),
    // 坐画桌时长发不搭在桌面上，沿着一道斜坡滑到桌沿外侧，顺着垂下去。
    brink(x,y,z,r,t){
      if(abs(z)>desk.half)return 1
      const out=x-r-.035-front,up=y-r-desk.y
      return up>.32?1:up>0?set(t,.88*out+.47*up,.88,.47,0):set(t,out,1,0,0)
    },
  }
}
