// 额前的刘海跟着头晃，和桌面挂件是同一份，见 desktop3d/bangs.mjs。落在脸上的影子跟着它挪。
import {MathUtils} from 'three'
import {swaying} from '@desk/desktop3d/bangs.mjs'

// 要在 fitFace 之后调用，那里先把模型上的旧眉毛抹平。
export function swingBangs({root,bones,drift}){
  const sway=swaying(root,bones),shade=sway.moved(drift.places),{data}=drift.image
  const byte=d=>MathUtils.clamp(Math.round(128+2*d),0,255)
  return time=>{
    sway(time)
    shade((i,across,down)=>{data[2*i]=byte(across);data[2*i+1]=byte(down)})
    drift.needsUpdate=true
  }
}
