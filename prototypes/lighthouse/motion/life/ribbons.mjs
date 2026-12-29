// 腰后蝴蝶结垂下来的两条飘带。站着、走着时跟着胯；坐下时裙子朝外撑开、铺在垫子上，飘带搭在裙子外面跟着斜过去，
// 不从裙子里穿过去，也不扎进垫子。每条分三截：结系在腰上，跟着胯；耳朵挂在结上，带子接在耳朵下面，各是硬的一截，
// 只绕着接头转，不会扯开，也不会揉皱。身边撑着胳膊和手的时候，顺着裙子往身后挪开，搭在胳膊后面。
import * as T from 'three'
import {weave} from './gown.mjs'
const {cos,exp,floor,log,max,min,round,sin,sqrt,atan2}=Math
const smooth=T.MathUtils.smoothstep,V=(...p)=>new T.Vector3(...p),M=()=>new T.Matrix4(),UNIT=.2
// 耳朵、带子底下各是裙子网上从第几行到第几行。
const spans=[[1,4.4],[4.4,7.8]]
// 离裙子这么高，褶子尖戳不到；带子铺平以后正中离裙子这么高。单位都是一格二十厘米。
const CLEAR=.010/UNIT,FLAT=.018/UNIT
// 上臂、小臂、手，各从哪根骨头到哪根，有多粗。
const LIMBS=[['UpperArm','Forearm',.036],['Forearm','Hand',.032],['Hand','Middle02',.030]].map(([from,to,r])=>[from,to,r/UNIT])
// 跟上裙子要多久；裙子落定以后，过这么久飘带也停稳了。单位秒。
const LAG=.08,HUSH=.8
// 一截每秒最多转这么多弧度。胳膊蹭过去时，往哪边躲会忽然改主意，不拦着就一格里翻一个面。
const SPIN=9
// 一截底下的裙子横着、竖着各取几个点。
const WIDE=7,LONG=5,SPREAD=(.022/UNIT)**2
// 比最近的那个点还远出这么多的，掺进来不到千分之二，不算。
const FAINT=-log(.002)*SPREAD
const spot={},left=V(),a=V(),b=V()
// 飘带往旁边挪开时，结那里不动，越往下挪得越多。
const away=row=>(row-1)/6.5
const turned=(p,{elements:e},to)=>to.set(e[0]*p.x+e[4]*p.y+e[8]*p.z,e[1]*p.x+e[5]*p.y+e[9]*p.z,e[2]*p.x+e[6]*p.y+e[10]*p.z)
/** 裙子上一小块：grid 记下每个点在哪、朝哪边，都换到胯的坐标里。line 是飘带正中走在第几列，net 是裙子的网，aside 是整条挪开几列。写出整块朝哪边 out。 */
function patch(net,line,[top,low],free,grid,out,aside=0){
  out.set(0,0,0)
  for(let k=0;k<WIDE*LONG;k++){
    const row=top+(low-top)*floor(k/WIDE)/(LONG-1),o=grid[k]??={at:V(),face:V()}
    weave(net,line(row)+aside*away(row)+k%WIDE-(WIDE-1)/2,row,spot)
    o.at.set(spot.x,spot.y,spot.z).applyMatrix4(free);turned(o.face.set(spot.nx,spot.ny,spot.nz),free,o.face)
    out.add(o.face)
  }
  return out.normalize()
}
// 一截朝哪边（aim），宽的一面朝哪边（face），合成一套方向。
function frame(aim,face,to){
  face.addScaledVector(aim,-face.dot(aim)).normalize();left.crossVectors(face,aim)
  return to.makeBasis(left,aim,face)
}
export function ribbons(rig,{near,plain,net}){
  const still=plain.map((x,i)=>i%4<3?x/UNIT:x),all=[],same=M()
  rig.root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/^(08|26)__/.test(mesh.name))return
    const {position}=mesh.geometry.attributes,n=position.count,points=Array.from({length:n},(_,i)=>V().fromBufferAttribute(position,i)),spots=points.map(p=>near(p.clone().multiplyScalar(UNIT)))
    const middle=ok=>{const c=V();let k=0;points.forEach((p,i)=>{if(ok(p,spots[i])){c.add(p);k++}});return c.divideScalar(k)}
    // 正中那条线：第几行走在第几列。
    const hung=spots.filter(({v})=>v>1),row=hung.reduce((s,{v})=>s+v,0)/hung.length,column=hung.reduce((s,{u})=>s+u,0)/hung.length
    const lean=hung.reduce((s,{u,v})=>s+(u-column)*(v-row),0)/hung.reduce((s,{v})=>s+(v-row)**2,0),line=v=>column+lean*(v-row)
    const side=mesh.name.startsWith('08')?'L':'R'
    const share=new Float32Array(4*n),joint=new Uint16Array(4*n)
    points.forEach((p,i)=>{const hang=smooth(-p.y*UNIT,.126,.156),tail=smooth(spots[i].v,3.6,5.2);share.set([1-hang,hang*(1-tail),hang*tail,0],4*i);joint.set([0,1,2,0],4*i)})
    // 两个接头和带子的尾巴尖。
    const ends=[middle(p=>Math.abs(-p.y*UNIT-.141)<.007),middle((p,{v})=>Math.abs(v-4.4)<.3),middle((p,{v})=>v>7.2)]
    const parts=spans.map((span,k)=>{
      const [from,to]=[ends[k],ends[k+1]],aim=to.clone().sub(from),size=aim.length(),grid=[],face=patch(still,line,span,same,grid,V())
      aim.divideScalar(size)
      const rest=frame(aim,face,M()),back=rest.clone().transpose(),mine=[...points.keys()].filter(i=>share[4*i+k+1]>.5),flat=mine.map(i=>points[i].clone().sub(from).applyMatrix4(back))
      // 带子竖着斜在裙子外面。铺平时绕着自己转过去，宽的那一面贴着裙子。
      let ll=0,nn=0,ln=0;const x=flat.reduce((s,p)=>s+p.x,0)/flat.length,z=flat.reduce((s,p)=>s+p.z,0)/flat.length
      for(const p of flat){ll+=(p.x-x)**2;nn+=(p.z-z)**2;ln+=(p.x-x)*(p.z-z)}
      const bone=new T.Bone();bone.name=(k?'Tail':'Bow')+side;bone.matrixAutoUpdate=false;rig.root.add(bone)
      // 每一厘米半见方里留一个点，拿来量离裙子、离胳膊多远。
      const feel=[...new Map(flat.map(p=>[p.toArray().map(c=>round(c*UNIT/.015)).join(),p])).values()]
      // 整截装在一个球里，胳膊离球远的时候不用一个点一个点地量。
      const core=feel.reduce((s,p)=>s.add(p),V()).divideScalar(feel.length),bulk=max(...feel.map(p=>p.distanceTo(core)))+.001
      return {span,line,from,size,back,feel,core,bulk,grid,bone,row:k?7.5:4.4,off:near(to.clone().multiplyScalar(UNIT)).off/UNIT,roll:k?.5*atan2(2*ln,ll-nn):0,level:face.y,aim:aim.clone(),face:face.clone(),spun:new T.Quaternion(),still:{aim,face}}
    })
    const {skeleton}=mesh,hips=skeleton.bones.indexOf(rig.bones.Hips),inverse=skeleton.boneInverses[hips],none=mesh.bindMatrix.clone().invert()
    mesh.geometry.setAttribute('skinIndex',new T.BufferAttribute(joint,4));mesh.geometry.setAttribute('skinWeight',new T.BufferAttribute(share,4))
    mesh.bind(new T.Skeleton([rig.bones.Hips,...parts.map(o=>o.bone)],[inverse.clone(),none,none]),mesh.bindMatrix)
    all.push({parts,back:side==='L'?1:-1,inverse:inverse.clone().multiply(mesh.bindMatrix),arm:LIMBS.map(([from,to,r])=>({r,from:rig.bones[from+side],to:rig.bones[to+side],a:V(),b:V(),a0:V(),b0:V()}))})
  })
  const root=M(),held=M(),free=M(),now=M(),turn=M(),out=V(),up=V(),mean=V(),aim=V(),face=V(),hinge=V(),end=V(),p=V(),under=V(),slope=V(),way=V(),spin=new T.Quaternion()
  // 离 p 最近的那片裙子：附近几个点照远近掺，位置写进 under，朝向写进 slope。
  const far=new Float64Array(WIDE*LONG)
  function beneath(p,grid){
    let least=Infinity,sum=0
    for(let k=0;k<far.length;k++){far[k]=p.distanceToSquared(grid[k].at);least=min(least,far[k])}
    under.set(0,0,0);slope.set(0,0,0)
    for(let k=0;k<far.length;k++){
      if(far[k]-least>FAINT)continue
      const w=exp((least-far[k])/SPREAD),o=grid[k]
      sum+=w;under.addScaledVector(o.at,w);slope.addScaledVector(o.face,w)
    }
    under.divideScalar(sum);slope.normalize()
  }
  // 这一截绕着接头朝 way 那边转过去 angle。
  function swing(aim,face,way,angle){
    const c=cos(angle)-1,s=sin(angle)
    b.copy(aim)
    for(const x of [face,aim]){const u=x.dot(b),w=x.dot(way);x.addScaledVector(b,c*u-s*w).addScaledVector(way,s*u+c*w)}
  }
  // 这一截陷进胳膊里多少，每个点的都加起来。turned 用的那套方向在 now 里。
  function sunk(o,hinge,arm){
    let deep=0
    for(const {a:p0,b:p1,r} of arm){
      a.subVectors(p1,p0)
      const l=a.lengthSq()
      turned(o.core,now,p).add(hinge).sub(p0)
      if(p.addScaledVector(a,-max(0,min(1,p.dot(a)/l))).length()>r+o.bulk)continue
      for(const q of o.feel){
        turned(q,now,p).add(hinge).sub(p0)
        const d=p.addScaledVector(a,-max(0,min(1,p.dot(a)/l))).lengthSq()
        if(d<r*r)deep+=r-sqrt(d)
      }
    }
    return deep
  }
  // 从 0 往上找，头一个陷得几乎最少的地方。
  function least(deep,step,many){
    const all=Array.from({length:many+1},(_,k)=>deep(k*step)),floor=min(...all)+.06,k=all.findIndex(d=>d<=floor)
    if(!k)return 0
    let low=(k-1)*step,high=k*step
    for(let n=0;n<4;n++){const middle=(low+high)/2;if(deep(middle)<=floor)high=middle;else low=middle}
    return high
  }
  // 这一截照 now 的朝向接到 hinge 上，most 是这一格最多转多少。下一截的接头跟着写进 hinge。
  function hang(o,next,most){
    spin.setFromRotationMatrix(now)
    const far=o.spun.angleTo(spin)
    if(far>most)now.makeRotationFromQuaternion(o.spun.slerp(spin,most/far));else o.spun.copy(spin)
    now.setPosition(p.copy(hinge).sub(turned(o.from,now,a)))
    hinge.copy(next.from).applyMatrix4(now)
    o.bone.matrix.multiplyMatrices(held,now);o.bone.updateMatrixWorld(true)
  }
  let last=-Infinity,rest=0
  /** 每帧调一次。on 是裙子此刻照布弯几成，time 是她的钟，settled 是裙子落定了、这一格没有动。 */
  return (on,time,settled=false)=>{
    const gone=time-last,smoothly=gone>=0&&gone<.25,ease=smoothly?1-exp(-gone/LAG):1,most=smoothly?SPIN*gone:Infinity
    last=time
    rest=settled&&on===1?rest+gone:0
    root.copy(rig.root.matrixWorld).invert()
    for(const {parts,inverse,arm,back} of all){
      // 下面都在胯的坐标里算：站着时每一截就在模型里原来的地方。
      held.multiplyMatrices(root,rig.bones.Hips.matrixWorld).multiply(inverse)
      if(!on){
        hinge.copy(parts[0].from)
        for(const o of parts){o.aim.copy(o.still.aim);o.face.copy(o.still.face);now.identity();hang(o,parts[1],most)}
        continue
      }
      free.copy(held).invert();now.multiplyMatrices(free,root)
      for(const o of arm){o.from.getWorldPosition(o.a).applyMatrix4(now);o.to.getWorldPosition(o.b).applyMatrix4(now)}
      turned(up.set(0,1,0),free,up)
      // 照裙子上挪开 aside 列的地方，这一截该朝哪边。
      const seek=(o,aside,out,hinge)=>{
        weave(net,o.line(o.row)+back*aside*away(o.row),o.row,spot)
        const level=smooth(out.dot(up),o.level+.05,.9)
        end.set(spot.x,spot.y,spot.z).applyMatrix4(free).addScaledVector(out,o.roll?o.off+(FLAT-o.off)*level:o.off).sub(hinge).normalize()
        // 从站着的样子转到搭在裙子上的样子。
        aim.lerpVectors(o.still.aim,end,on).normalize();face.lerpVectors(o.still.face,out,on).normalize()
        return o.roll*level*on
      }
      // 裙子揉成一团、翻过去的时候，还朝身后、朝上。
      const steady=(o,out)=>{mean.copy(o.still.face).add(up).normalize();return out.addScaledVector(mean,2*(1-smooth(out.dot(mean),-.2,.4))).normalize()}
      const reach=parts.some(o=>arm.some(limb=>{a.subVectors(limb.b,limb.a);p.subVectors(parts[0].from,limb.a);return p.addScaledVector(a,-max(0,min(1,p.dot(a)/a.lengthSq()))).length()<limb.r+parts[0].size+parts[1].size+.2}))
      // 裙子落定以后飘带跟上来就停在那儿了，胳膊够不着，或者没挪过一毫米，就不用再算。
      if(rest>HUSH&&(!reach||arm.every(o=>o.a.distanceTo(o.a0)+o.b.distanceTo(o.b0)<.001/UNIT)))continue
      for(const o of arm){o.a0.copy(o.a);o.b0.copy(o.b)}
      const aside=reach?least(k=>{
        let deep=0
        hinge.copy(parts[0].from)
        for(const o of parts){
          weave(net,o.line(o.row-1)+back*k*away(o.row-1),o.row-1,spot)
          const by=seek(o,k,steady(o,turned(out.set(spot.nx,spot.ny,spot.nz),free,out)),hinge)
          frame(aim,face,now).multiply(turn.makeRotationY(by));deep+=sunk(o,hinge,arm);hinge.addScaledVector(aim,o.size)
        }
        return deep
      },1,10):0
      hinge.copy(parts[0].from)
      for(const o of parts){
        patch(net,o.line,o.span,free,o.grid,out,back*aside)
        const by=seek(o,aside,steady(o,out),hinge)
        // 裙子落得快，它慢半拍跟上。
        o.aim.lerp(aim,ease).normalize();o.face.lerp(face,ease)
        aim.copy(o.aim);face.copy(o.face)
        for(let n=0;n<2;n++){
          // 往外抬到不陷进裙子里。
          frame(aim,face,now).multiply(turn.makeRotationY(by))
          let angle=0
          for(const q of o.feel){
            beneath(turned(q,now,p).add(hinge),o.grid)
            const high=p.sub(under).dot(slope),facing=slope.dot(face)
            angle=max(angle,(CLEAR-high)*smooth(facing,.2,.6)/max(.5,facing)/max(q.y,.4*o.size))
          }
          swing(aim,face,way.copy(face),on*min(.6,angle))
        }
        // 胳膊挪得快，还挨着就再往身后让一点。
        if(reach){
          const from=aim.clone(),was=face.clone()
          way.crossVectors(face,aim).multiplyScalar(back)
          const angle=least(k=>{aim.copy(from);face.copy(was);swing(aim,face,way,k);frame(aim,face,now).multiply(turn.makeRotationY(by));return sunk(o,hinge,arm)},.1,10)
          aim.copy(from);face.copy(was);swing(aim,face,way,angle)
        }
        frame(aim,face,now).multiply(turn.makeRotationY(by)).multiply(o.back)
        hang(o,parts[1],most)
      }
    }
  }
}
