// 生活动作和控制器共用演出秒数。这里只放数据，打开立体小屋之前不需要载入三维库。
export const lifeDurations = { stretch: 5, window: 7, plush: 5, bed: 4 }
export const lifeRelease = .42
// 被戳一下的回应，叠在当下的动作上，不移动双脚。
export const pokeDuration = 1.5

// 最后一步站稳时才面对景物。看窗从书桌和床头几之间望出去，鲸鱼坐在门旁的软墩上。
export const lifeTargets = {
  window: { x: -.10, z: -.08, yaw: Math.PI, face: true },
  plush: { x: 1.36, z: 2.04, yaw: 1.20, face: true },
  bed: { x: .84, z: 1.30, yaw: Math.PI, face: true },
}
