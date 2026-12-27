// 屋里哪一边的光照到她脸上最多。脸上的影子往它对面落，见 desktop3d/facelight.mjs，所以灯一开、天一黑、她一转身，影子就跟着换。
// 每盏灯多亮、照多远、照多宽，算法和引擎给家具打光时一样。
import * as T from 'three'
const {smoothstep}=T.MathUtils
const {cos,exp,max}=Math
// 头骨里脸的正中。
const FACE=new T.Vector3(0,.72,.75)
const face=new T.Vector3(),ahead=new T.Vector3(),from=new T.Vector3(),aim=new T.Vector3()

export function lampOn(lamps,head,out) {
  face.copy(FACE).applyMatrix4(head)
  ahead.setFromMatrixColumn(head,2).normalize()
  out.set(0,0,0)
  for(const lamp of lamps) {
    const {r,g,b}=lamp.color
    let bright=lamp.visible?lamp.intensity*(.2126*r+.7152*g+.0722*b):0
    if(!bright)continue
    // 天光是从头顶上罩下来的，四面都有，只算一半。
    if(lamp.isHemisphereLight||lamp.isAmbientLight){out.y+=.5*bright;continue}
    from.setFromMatrixPosition(lamp.matrixWorld)
    if(lamp.target)aim.setFromMatrixPosition(lamp.target.matrixWorld).sub(from).negate().normalize()
    if(lamp.isDirectionalLight)from.copy(aim)
    else {
      const far=from.sub(face).length()
      from.divideScalar(far)
      bright/=max(far**lamp.decay,.01)
      if(lamp.distance)bright*=max(0,1-(far/lamp.distance)**4)**2
      if(lamp.isSpotLight)bright*=smoothstep(aim.dot(from),cos(lamp.angle),cos(lamp.angle*(1-lamp.penumbra)))
    }
    // 从脑后来的照不到脸，地板返上来的是散的，都不算。
    out.addScaledVector(from,bright*smoothstep(from.dot(ahead),-.25,.55)*smoothstep(from.y,-.7,-.2))
  }
  // 一盏灯也没有时，当成光从左上方来。
  return out.lengthSq()>1e-8?out.normalize():out.set(-.57,.78,.48)
}

// rig.lamp 是交给脸用的那个方向，见 portrait/face.mjs。返回的函数每帧摆好姿势以后调一次。
// 她转身时从这盏灯底下转到那盏灯底下，方向一两格就换过去了，影子会闪一下，所以让它慢慢跟上，零点几秒到位。
const LAG=.18
export function followLamp(rig,scene) {
  const to=new T.Vector3()
  let last=-Infinity
  return time=>{
    lampOn(scene.children.filter(o=>o.isLight),rig.bones.Head.matrixWorld,to)
    // 重播时时间往回走，就直接到位。
    rig.lamp.lerp(to,time<last?1:1-exp((last-time)/LAG)).normalize()
    last=time
  }
}
