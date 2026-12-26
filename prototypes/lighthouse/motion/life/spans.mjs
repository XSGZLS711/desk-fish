// 一个动作演多久，灯在第几秒变，半路叫停要多久才收好。看明信片时手里拿着东西，要先放回去，别的动作放下手就行。
import * as artwork from './postcard.mjs'
import * as bedLight from './pull.mjs'
import * as starLight from './press.mjs'
export const release=.42
const acts={artwork,bedLight,starLight}
export const acted=g=>g?.name==='notice'&&g.variant in acts
export const leaving=g=>acted(g)&&g.until!=null?acts[g.variant].leaving(g.until-g.at):release
/** 快演完时才叫停的，等手放好了才算完。 */
export function lasting(g,usual){
  if(!acted(g))return usual
  const {seconds}=acts[g.variant],stopped=g.until==null?seconds:g.until-g.at
  return stopped<seconds?Math.max(seconds,stopped+leaving(g)):seconds
}
/** 手真的碰到开关、灯该变的那一刻是第几秒。 */
export const contact=variant=>acts[variant]?.fires??1.175
/** 半路叫停的，手上那一下要是已经用上力，灯照样变。 */
export const landed=g=>g.until===undefined||!!acts[g.variant]?.fired?.(g)
