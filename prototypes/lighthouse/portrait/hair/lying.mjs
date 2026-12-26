// 躺下、睡着、翻身、起身时整头头发怎么弯。还是平时那一副，不剪开，照一张格子一起弯，见 lying/cage.mjs。
// 格子每一刻什么样，是离线照她真实的动作算好存下来的（lying/build/），这里只管放：从弹簧骨手里接过来，放完再还回去。
import * as T from 'three'
import {turns} from '../../motion/life/asleep.mjs'
import {GRID,bearing,count,glsl,level,read,spot} from './lying/cage.mjs'
import {data,fine,fps,middle,most,reels,scale} from './lying/reels.mjs'
const {max,min,floor,sin,cos}=Math
const smooth=T.MathUtils.smoothstep
const {across,down}=GRID
// 从弹簧骨手里接过来、还回去各用几秒，那时头发都离着床。换一趟时从刚才的样子接，用 SWAP 秒。
const EASE=.35,SWAP=.5
// 离头越远越不跟着头的小动作走：高过下巴的全跟，梢头不动。
const LOOSE=[-.6,1]

// —— 存着的格子 ——
// 每一格是 scale.length 个样子按比例加起来的，各用多少排在前面，最后十二个数是那一刻头在哪。
const size=9*count,shapes=scale.length,wide=most.length
const [use,drawn]=(()=>{
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer,rows=wide*max(...Object.values(reels).map(([from,n])=>from+n)),drawn=new Float32Array(size*shapes)
  const shape=(raw,full,first)=>raw.forEach((x,i)=>{drawn[first*size+i]=x/full*scale[first+floor(i/size)]})
  shape(new Int16Array(bytes,2*rows,fine*size),32767,0)
  shape(new Int8Array(bytes,2*(rows+fine*size)),127,fine)
  return [Float32Array.from(new Int16Array(bytes,0,rows),(x,i)=>x/32767*most[i%wide]),drawn]
})()
/** 某一趟到第几秒放完。 */
export const lasts=name=>reels[name][2]+(reels[name][1]-1)/fps
/** 某一趟第 t 秒的格子，写进 to。相邻几格之间走圆滑的线。 */
function moment(name,t,to){
  const [first,n,from]=reels[name],x=max(0,min(n-1,(t-from)*fps)),i=min(n-2,floor(x)),f=x-i,[a,b,c,d]=[-1,0,1,2].map(k=>wide*(first+max(0,min(n-1,i+k))))
  for(let k=0;k<wide;k++){
    const p=use[a+k],q=use[b+k],r=use[c+k],s=use[d+k]
    to[k]=q+.5*f*(r-p+f*(2*p-5*q+4*r-s+f*(3*(q-r)+s-p)))
  }
}
/** 算某一趟的时候，第 t 秒头在哪。动作改了，头发没有重算，这里就和她的头对不上。 */
export function headAt(name,t){
  const all=new Float32Array(wide),to=new T.Matrix4()
  moment(name,t,all)
  for(let c=0;c<4;c++)for(let r=0;r<3;r++)to.elements[4*c+r]=all[shapes+3*c+r]
  return to
}

// 接在骨头带好以后，和弹簧骨摆的样子按 caged 混。
const bent=/* glsl */`
  #include <skinning_vertex>
  #ifdef HAIR_SHADED
    laid=vec4(0.);
  #endif
  if(caged>0.){
    vec3 q,m,away,stood=(modelMatrix*vec4(transformed,1.)).xyz;
    inCage(position,normal,q,m,away);
    transformed=(bindMatrixInverse*vec4(mix(stood,q,caged),1.)).xyz;
    #ifdef HAIR_SHADED
      vNormal=normalize(mat3(viewMatrix)*mix(normalize(mat3(modelMatrix)*objectNormal),m,caged));
      #ifdef FLIP_SIDED
        vNormal=-vNormal;
      #endif
      laid=vec4(away,caged);
    #endif
  }
`
/**
 * long 是整头长发，bow 是扎在上面的蝴蝶结，跟着一起弯，发辫贴着头，不用弯。改的是它们自己的材质，影子也跟着改。
 * 返回的函数每帧调一次，说整头头发是不是全归这里管了，是的话弹簧骨不用再躲床。
 */
export function lying(rig,long,bow){
  const picture=new Float32Array(4*3*count),cage=new T.DataTexture(picture,3*across,down,T.RGBAFormat,T.FloatType),home=new T.Matrix4()
  const caged={value:0},uniforms={cage:{value:cage},cageHome:{value:home},caged}
  for(const material of [long,bow].flatMap(mesh=>[mesh.material,mesh.customDepthMaterial])){
    const before=material.onBeforeCompile,carried='#ifdef HAIR_SHADED\nvarying vec4 laid;\n#endif\n'
    material.defines={...material.defines,HAIR_LAID:''}
    material.onBeforeCompile=function(shader,renderer){
      before.call(this,shader,renderer)
      Object.assign(shader.uniforms,uniforms)
      shader.vertexShader=glsl+carried+shader.vertexShader.replace('#include <skinning_vertex>',bent)
      shader.fragmentShader=carried+shader.fragmentShader
    }
  }
  // 离线量有没有穿过去时用的，和着色器里算法一样。
  const moves=new Float32Array(size),p=new T.Vector3(),q=[0,0,0]
  for(const mesh of [long,bow]){
    const bound=mesh.getVertexPosition,{position}=mesh.geometry.attributes
    mesh.getVertexPosition=(i,to)=>{
      bound.call(mesh,i,to)
      if(!caged.value)return to
      p.fromBufferAttribute(position,i)
      read(p.x,p.y,p.z,middle,moves,q)
      p.applyMatrix4(home)
      return to.applyMatrix4(mesh.matrixWorld).lerp(p.set(p.x+q[0],p.y+q[1],p.z+q[2]),caged.value).applyMatrix4(mesh.bindMatrixInverse)
    }
  }
  // 每个结点站着时在哪，朝外是哪边，跟头的小动作走几成。
  const nodes=Array.from({length:count},(_,k)=>{const i=k%across,j=(k-i)/across;return {at:spot(i,j,middle[k]),x:sin(bearing(i)),z:-cos(bearing(i)),follow:smooth(level(j),...LOOSE)}})
  const was=new T.Matrix4(),[now,shown,pace,kept,drift]=Array.from({length:5},()=>new Float32Array(wide))
  // 把 now 这一格还原出来，交给着色器。存的是比照当时的头多挪多少，头此刻不在那里，差的那一点按 follow 分。
  function lay(){
    moves.fill(0)
    for(let k=0;k<shapes;k++){const c=now[k],o=k*size;for(let i=0;i<size;i++)moves[i]+=c*drawn[o+i]}
    const h=home.elements,e=was.elements
    for(let c=0;c<4;c++)for(let r=0;r<3;r++)e[4*c+r]=now[shapes+3*c+r]
    nodes.forEach(({at:[a,b,c],x,z,follow},k)=>{
      const o=9*k,t=4*(3*k-2*(k%across)),off=1-follow
      for(let r=0;r<3;r++){
        const swing=(e[r]-h[r])*x+(e[8+r]-h[8+r])*z
        moves[o+r]+=off*((e[r]-h[r])*a+(e[4+r]-h[4+r])*b+(e[8+r]-h[8+r])*c+e[12+r]-h[12+r])
        moves[o+3+r]+=off*swing;moves[o+6+r]+=off*swing
        for(let s=0;s<3;s++)picture[t+4*across*s+r]=moves[o+3*s+r]
      }
      picture[t+3]=middle[k]
    })
    cage.needsUpdate=true
  }
  // 此刻该放哪一趟的第几秒。还没坐下、已经站起来的不用放。
  function playing({cover,support,rising,moment}){
    if(!cover||support?.site!=='bed')return
    const at=rising>=0?['leave',rising]:cover.pass?[turns[cover.pass-1],cover.t]:[cover.view?'view':'enter',moment]
    if(at[1]>=reels[at[0]][2]&&at[1]<(at[0]==='leave'?lasts('leave')-EASE:Infinity))return at
  }
  // 上一帧是什么时候，放的是哪一趟的第几秒，那一趟从什么时候放起。held 是从弹簧骨手里接过来几成。
  // shown、pace 是上一帧的样子和它变得多快，kept、drift 是换到这一趟时的。
  let last={},since,held=0
  return (time,seat)=>{
    const due=playing(seat??{})
    // 头一回，或者时间倒着走，当场就接。
    const passed=time>=last.time?time-last.time:Infinity
    held=max(0,min(1,held+(due?1:-1)*passed/EASE))
    caged.value=smooth(held,0,1)
    if(!held){last={time};return false}
    // 还回去的这一小会儿接着往下放。
    const [name,t]=due??[last.at[0],last.at[1]+passed]
    moment(name,t,now)
    if(passed===Infinity||!last.at)since=-Infinity
    else if(name!==last.at[0]){
      since=last.time
      kept.set(shown);drift.set(pace)
    }
    // 刚才的样子顺着原来的劲再走一点，慢慢停住，同时换成新的一趟。
    const u=min(1,(time-since)/SWAP),swap=smooth(u,0,1),glide=SWAP*u*(1-u+u*u/3)
    if(u<1)for(let k=0;k<wide;k++){const x=kept[k]+drift[k]*glide;now[k]=x+(now[k]-x)*swap}
    if(passed)for(let k=0;k<wide;k++)pace[k]=(now[k]-shown[k])/passed
    shown.set(now)
    last={time,at:[name,t]}
    home.multiplyMatrices(rig.bones.Head.matrixWorld,long.skeleton.boneInverses[0])
    lay()
    return held===1
  }
}
