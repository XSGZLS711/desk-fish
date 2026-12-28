// 刘海和两鬓一绺一绺地跟着头晃，和桌面挂件是同一份，见 desktop3d/dangle.mjs。落在脸上的影子跟着它挪。
import {MathUtils} from 'three'
import {swaying} from '@desk/desktop3d/dangle.mjs'

// 要在 fitFace 之后调用，那里先把模型上的头发换成一绺一绺的发片。
export function swingBangs({root,bones,locks,drift}){
  const sway=swaying(root,bones,locks),shade=sway.moved(drift.places),{data}=drift.image
  const byte=d=>MathUtils.clamp(Math.round(128+2*d),0,255)
  // steady 是鬓角稳住几成：躺下前两只手伸到它后面拢头发，或者脸边就是柜门。
  return (time,steady)=>{
    sway(time,false,steady)
    shade((i,across,down)=>{data[2*i]=byte(across);data[2*i+1]=byte(down)})
    drift.needsUpdate=true
  }
}
