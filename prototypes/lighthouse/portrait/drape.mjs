// 躺下以后，右边鬓角的几绺顺着枕头躺开：碰到枕头以前照旧垂着，碰到以后各朝一个方向平躺，正面朝上，梢头带一点弯。
// 枕头照她仰着睡稳时的样子写死。躺下、翻身、起来的半路上枕面高低不一样，由 motion/life/cushion.mjs 一点一点托着。
import {Matrix4,Quaternion,Vector3} from 'three'
import {model} from '@desk/desktop3d/measure.mjs'
const {PI,cos,max,min,round,sign,sin}=Math
const V=(...p)=>new Vector3(...p),ease=x=>{x=min(1,max(0,x));return x*x*(3-2*x)}
// 头枕好以后，屋里的上面、床边、脚那边各在头的哪个方向。brink 是头边上枕面最高的一处，从那里往床边，枕面越来越低。
const up=V(.432,.584,.687),out=V(-.890,.153,.430),foot=V(.146,-.797,.586),brink=V(-1.209,1.482,.701)
const far=p=>max(0,out.dot(p)-out.dot(brink)),above=p=>up.dot(p)-up.dot(brink)+.26*far(p)+.48*far(p)**2
// 每一绺刚碰到枕头时、到了梢头时往脚那边偏多少度，0 是正往床边。最后一个数是离枕面多高，叠在上面的高一些。
const ways={
  遮耳:[-5,-40,.07],耳下二:[46,77,.02],耳后二:[56,78,.03],耳后一:[48,72,.08],
  耳前一:[53,66,.09],耳前二:[58,84,.07],耳下一:[54,64,0],贴脸:[29,82,.04],
}
/** moves 是右鬓角每个点已经挪开多少，拨到了耳后。这里把 ways 里的几绺改成躺着的样子，长短、宽窄不变。 */
export function drape(locks,moves){
  const v=V(),done=new Map()
  const taken=({from,there,turns},i,at)=>at.clone().sub(from[i]).applyQuaternion(turns[i]).add(there[i])
  for(const lock of locks.filter(({name})=>ways[name]).sort((a,b)=>!!a.stem-!!b.stem)){
    const {name,rows,stem,first,count,mesh:{geometry:{attributes:{position,normal,lockAt}}}}=lock,[start,end,rise]=ways[name]
    const from=rows.map(row=>model(row)),n=rows.length-1,across=count/2/rows.length,middle=i=>first+i*across+(across-1)/2
    // 没碰到枕头以前：贴着脸的一绺原样垂着，别的已经拨到耳后。从别的头发底下长出来的，发根跟着那一绺走。
    const hung=from.map((p,i)=>name==='贴脸'?p:v.fromArray(moves,3*middle(i)).add(p).clone())
    const path=[stem?taken(done.get(stem.lock),stem.row,from[0]):hung[0].clone()]
    let on=n+1
    for(let i=1;i<=n;i++){
      const last=path[i-1],long=from[i].distanceTo(from[i-1]),way=hung[i].clone().sub(hung[i-1]).normalize()
      if(on>n&&above(v.copy(last).addScaledVector(way,long))<rise)on=i
      if(i>=on){
        const turn=(start+(end-start)*((i-on)/(n-on+1))**2)*PI/180
        way.copy(out).multiplyScalar(cos(turn)).addScaledVector(foot,sin(turn)).addScaledVector(up,-(.26+.96*far(last))*cos(turn)).normalize()
      }
      const next=last.clone().addScaledVector(way,long)
      if(i>=on)next.addScaledVector(up,.5*(rise-above(next)))
      path.push(next)
    }
    for(let again=0;again<10;again++)for(let i=1;i<n;i++)path[i].multiplyScalar(.5).addScaledVector(path[i-1],.25).addScaledVector(path[i+1],.25)
    // 一排一排地搬过去。躺平以后正面朝上，横着的那条边和走向垂直，原来斜着的几排才不会错出一个角。
    const there=[path[0]],turns=[],wide=V(1,0,0)
    for(let i=0;i<=n;i++){
      const k=max(1,i),rest=from[k].clone().sub(from[k-1]),long=rest.length(),way=path[k].clone().sub(path[k-1]).normalize(),share=ease((i-on)/9)
      const turn=new Quaternion().setFromUnitVectors(rest.normalize(),way)
      if(share){
        const row=first+i*across
        v.fromBufferAttribute(position,row+across-1).sub(V().fromBufferAttribute(position,row))
        if(v.length()>.001)wide.copy(v).normalize()
        const front=v.fromBufferAttribute(normal,middle(i)).addScaledVector(wide,-v.dot(wide)).normalize().clone(),hand=sign(rest.cross(wide).dot(front))
        const top=up.clone().addScaledVector(way,-up.dot(way)).normalize(),side=top.clone().cross(way).multiplyScalar(hand)
        const was=new Matrix4().makeBasis(wide,front,wide.clone().cross(front)),flat=new Matrix4().makeBasis(side,top,side.clone().cross(top))
        turn.slerp(new Quaternion().setFromRotationMatrix(flat.multiply(was.transpose())),share)
      }
      turns.push(turn)
      if(i)there.push(there[i-1].clone().addScaledVector(way,long))
    }
    done.set(lock,{from,there,turns})
    for(let k=first;k<first+count;k++){
      v.fromBufferAttribute(position,k)
      taken(done.get(lock),round(lockAt.getY(k)*n),v).sub(v).toArray(moves,3*k)
    }
  }
}
