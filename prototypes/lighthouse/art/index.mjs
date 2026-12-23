// 生产入口只接收完整的 Blender 原件包。建模前对照由验收目录单独持有。
import {attachDesk} from '../studio/desk.mjs'
import {attachStudio,part} from './studio/index.mjs'
import {bounce} from './light.mjs'
import {lantern} from './lantern.mjs'
import {begin} from './kit.mjs'
import {harbor} from './harbor.mjs'
export async function createArt(ctx){
  for(const zone of ['bay','tower','coast','desk','bed','plush']){
    if(!ctx.parts?.[zone])throw Error('缺少灯塔画室分区 '+zone)
  }
  const {parts,m}=ctx
  begin(1171)
  const work=attachDesk(ctx)
  const rooms=attachStudio(ctx)
  begin(543)
  const sea=harbor(ctx)
  begin(781)
  const lamp=part(parts.desk,'desk_Projector')
  const light=lantern(ctx,lamp,part(lamp,'desk_Hot').material)
  const tick=[sea,work?.update,rooms.update,light,bounce(m)].filter(Boolean)
  return {laptop:work.laptop,update(frame){for(const f of tick)f(frame)}}
}
