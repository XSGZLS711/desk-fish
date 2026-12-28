// 画室以米计，+Y 向上，−Z 侧是海，+Z 是入口。相机、动画、碰撞共用这些位置。
import {contact} from "./activity/coordinates.mjs"
export const layout = {
  contact,
  radius: 2.80, eaves: 2.16, roof: 2.98,
  rug: {x:0,z:0,r:1.04,y:.008},
  window: {angle:38,inner:1.62,outer:2.79,y:.20},
  desk: {x:-2.08,z:0,y:.405,half:1.06,depth:.50},
  stool: {x:-1.78,z:.06,r:.170,y:.20,legCenter:.170,ring:.155,walkMargin:.394},
  bed: {x:2.03,z:-.055,width:1.16,length:1.69,y:.32},
  door: {angle:30,width:1.40},
  // 菜箱的朝向（度）、离塔心的距离、竖向比例。落地高度由岛面实测。
  garden: [[244,3.97,1.32],[258.5,4.1,1.54],[273,4.25,1.62]],
  cabinet: {start:-58,end:-23,inner:2.38,outer:2.76,y:.52},
  plush: {x:.30,z:2.13,y:.305,r:.182,outer:.257,walkMargin:.289},
  lamp: [-2.305,.699,-.76],
  whale: [-1.994,2.415,-1.685],
  star: [-1.718,2.581,-1.584],
  start: {x:.50,z:.10,yaw:-.32},
  spots: {
    plush: {x:-.212,z:1.93,yaw:1.56,face:true},
    window:{x:.03,z:-1.16,yaw:-2.79,face:true},
    gaze:{x:.31,z:.34,yaw:-2.39,face:true},
    desk:{x:-1.32,z:-.44,yaw:-1.42,face:true},
    bed:{x:.79,z:-.33,yaw:1.44,face:true},
  }
}
