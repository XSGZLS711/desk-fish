// 选定目标时记住来路。路程再短也不会中途切回另一种步态，改道时才重新判断。
export function travelMood(name,from,to) {
  if(name!=='plush'||!to)return undefined
  // 看见门边小鲸，只有远处开阔的路段才小跑过去。近处保持轻步靠近。
  return Math.hypot(from.x-to.x,from.z-to.z)>1.68?'run':'curious'
}
