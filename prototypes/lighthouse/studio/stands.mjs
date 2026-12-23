// 画桌靠海那头的两只小木架，平板和手机平时就靠在上面。东西拿走以后，靠背上露出一颗黄铜星。
// 架子按 activity/places.mjs 里的位置来做，挪了东西，架子跟着挪。局部 +Z 朝墙，原点在东西下沿正下方的桌面上。
import {group,box,tube,twinkle,shade,rounded,mesh} from '../art/kit.mjs'
import {spotOf,home} from '../activity/places.mjs'
const {sin,cos}=Math
// size 是东西的宽、高、厚。靠背比手指伸到背后的地方窄，拿的时候不挡手。
const sizes={tablet:{size:[.25,.197,.025],base:[.150,.112],back:[.092,.118]},phone:{size:[.081,.144,.015],base:[.074,.086],back:[.036,.086]}}
function stand(bench,m,top,item){
  const {at:[x,y,z],yaw,lean}=spotOf(home,item),{size:[,h,t],base:[w,d],back:[bw,bh]}=sizes[item]
  const s=sin(lean),c=cos(lean),low=y-top-h/2*c
  const o=group(bench,x-h/2*s*sin(yaw),top,z-h/2*s*cos(yaw))
  o.rotation.y=yaw
  const floor=low-t/2*s
  const wood=(...a)=>m.pbr.woodUV(box(o,m.walnut,...a),{offset:.2+w})
  wood(0,floor/2,d/2-.031,w,floor,d,.004,2)
  // 前面一道浅沿挡住下边，两枚铜钉。
  wood(0,floor+.0045,-t/2*c-.0062,w,.009,.0085,.0028,2)
  for(const n of [-1,1])mesh(o,rounded(.0062,.0062,.0024,.0012,1),m.brass,n*(w/2-.014),floor+.0045,-t/2*c-.0110)
  // 靠背贴着东西的背面，后面一根斜撑落在底板上。
  const rest=group(o,0,low,0)
  rest.rotation.x=lean
  m.pbr.woodUV(box(rest,m.walnut,0,bh/2+.004,t/2+.0058,bw,bh,.0085,.0040,2),{axis:'y',offset:.41})
  const star=twinkle(rest,m.brass,0,bh*.70,t/2+.0017,bw*.20,.5,5,.0022)
  star.rotation.z=.16
  const py=low+c*bh*.70-s*(t/2+.010),pz=s*bh*.70+c*(t/2+.010),foot=d-.041
  const strut=box(o,m.walnut,0,(py+floor)/2,(pz+foot)/2,.013,Math.hypot(py-floor,pz-foot)+.004,.009,.0025,1)
  strut.rotation.x=Math.atan2(pz-foot,py-floor)
  m.pbr.woodUV(strut,{axis:'y',offset:.13})
  // 手机架后面拖着一根充电线，绕到桌子里侧去。
  if(item==='phone')tube(o,m.cobalt,[[.012,floor*.55,foot+.006],[.018,.0036,foot+.031],[.042,.0032,foot+.062],[.036,.0032,foot+.106],[.004,.0032,foot+.142]],.0023,30,6)
  shade(o,m.shadow,0,.0009,d/2-.033,w*1.32,d*1.42)
  return o
}
// 画桌自己转过方向，先架一层和房间对齐的坐标，跟着画桌一起隐藏、一起点选。
export function attachStands(bench,m,top){
  const o=group(bench)
  o.name='desk_Stands'
  bench.updateWorldMatrix(true,false)
  bench.matrixWorld.clone().invert().decompose(o.position,o.quaternion,o.scale)
  for(const item of ['tablet','phone'])stand(o,m,top,item)
}
