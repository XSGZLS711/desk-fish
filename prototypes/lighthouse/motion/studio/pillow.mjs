// 枕头。头枕下去会凹，两边鼓起来托着脸，头抬起来再慢慢鼓回去。每一刻什么样是离线照她真实的动作用软填充算好的（pillow/build/），这里照动作的进度取出来。
// 看得见的还是床舱母工程里那只枕头，四面的荷叶边、滚边都缝在算好的枕头上一起动。
import * as T from 'three'
import {all as every,smoothNormals} from '../normals.mjs'
import {between,playing,splice} from '../life/reel.mjs'
import {dimmed,presser} from '../support.mjs'
import {at,cols,count,rows} from './pillow/nodes.mjs'
import {data,fine,fps,high,most,reels,scale} from './pillow/shape.mjs'
const {max,min,floor,ceil,exp,abs,hypot,sqrt}=Math
const size=3*count,wide=scale.length
const [use,rest,drawn]=(()=>{
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer,long=wide*max(...Object.values(reels).map(([from,n])=>from+n)),drawn=new Float32Array(size*wide)
  const shape=(raw,full,first)=>raw.forEach((x,i)=>{drawn[first*size+i]=x/full*scale[first+floor(i/size)]})
  shape(new Int16Array(bytes,2*(long+size),fine*size),32767,0)
  shape(new Int8Array(bytes,2*(long+size+fine*size)),127,fine)
  return [Float32Array.from(new Int16Array(bytes,0,long),(x,i)=>x/32767*most[i%wide]),Float32Array.from(new Int16Array(bytes,2*long,size),x=>x/32767*high),drawn]
})()
// 从上往下看枕头有多高，两厘米一格，没有枕头的地方是 0。头发的梢头、鳍耳照这张图搭在枕头上。
export const plot={x:1.46,z:-.68,step:.02,columns:42,rows:31}
/** 枕头上面在屋里 (x,z) 处多高，map 是 pillowNow 给的那张图。 */
export function topAt(map,x,z){
  const {columns,rows}=plot,u=(x-plot.x)/plot.step,w=(z-plot.z)/plot.step
  if(u<0||w<0||u>=columns-1||w>=rows-1)return 0
  const p=floor(u),q=floor(w),c=u-p,e=w-q,k=q*columns+p
  return (map[k]*(1-c)+map[k+1]*c)*(1-e)+(map[k+columns]*(1-c)+map[k+columns+1]*c)*e
}
/** 着色器里的同一张图。 */
export const topGLSL=/* glsl */`
uniform sampler2D pillowTop;
float pillowAt(vec2 p){
 vec2 q=(p-vec2(${plot.x},${plot.z}))/${plot.step.toFixed(3)},i=floor(q),f=q-i;
 if(q.x<0.||q.y<0.||q.x>=${(plot.columns-1).toFixed(1)}||q.y>=${(plot.rows-1).toFixed(1)})return 0.;
 ivec2 k=ivec2(i);
 vec2 a=vec2(texelFetch(pillowTop,k,0).r,texelFetch(pillowTop,k+ivec2(1,0),0).r),b=vec2(texelFetch(pillowTop,k+ivec2(0,1),0).r,texelFetch(pillowTop,k+ivec2(1,1),0).r);
 vec2 c=mix(a,b,f.y);
 return mix(c.x,c.y,f.x);
}
`
function mapped(x,map){
  map.fill(0)
  for(let i=0;i<cols-1;i++)for(let j=0;j<rows-1;j++){
    const p=3*(i*rows+j),q=p+3*rows,r=q+3,s=p+3
    for(const [a,b,c] of [[p,q,r],[p,r,s]]){
      const ax=(x[a]-plot.x)/plot.step,az=(x[a+2]-plot.z)/plot.step,bx=(x[b]-plot.x)/plot.step-ax,bz=(x[b+2]-plot.z)/plot.step-az,cx=(x[c]-plot.x)/plot.step-ax,cz=(x[c+2]-plot.z)/plot.step-az,area=bx*cz-cx*bz
      if(abs(area)<1e-9)continue
      for(let n=max(0,ceil(az+min(0,bz,cz)));n<=min(plot.rows-1,az+max(0,bz,cz));n++)for(let m=max(0,ceil(ax+min(0,bx,cx)));m<=min(plot.columns-1,ax+max(0,bx,cx));m++){
        const u=((m-ax)*cz-cx*(n-az))/area,w=(bx*(n-az)-(m-ax)*bz)/area
        if(u<-.001||w<-.001||u+w>1.001)continue
        const y=x[a+1]+u*(x[b+1]-x[a+1])+w*(x[c+1]-x[a+1]),k=n*plot.columns+m
        if(y>map[k])map[k]=y
      }
    }
  }
}
const free=(()=>{const top=new Float32Array(plot.columns*plot.rows);mapped(rest,top);return {x:rest,top}})()
/** 没人枕时的样子。x 是每个点在屋里哪儿，照 nodes.mjs 的次序排，top 是从上往下看有多高。 */
export const pillowFree=free
/** 返回的函数每帧调一次，说枕头此刻什么样，写法同 pillowFree。没有变就还是上一回那一份。 */
export function pillowNow(){
  const join=splice(wide),now=new Float32Array(wide),shown=new Float32Array(wide)
  let kept=free
  return (time,seat)=>{
    const due=playing(seat)
    if(due)between(use,wide,reels[due[0]],fps,due[1],now);else now.fill(0)
    join(time,due?.[0]??'none',now)
    if(now.every((c,k)=>c===shown[k]))return kept
    shown.set(now)
    if(now.every(c=>abs(c)<1e-7))return kept=free
    const x=rest.slice(),top=new Float32Array(free.top.length)
    for(let k=0;k<wide;k++){const c=now[k],o=k*size;if(c)for(let i=0;i<size;i++)x[i]+=c*drawn[o+i]}
    mapped(x,top)
    return kept={x,top}
  }
}
/** 某一趟第 t 秒什么样，查对用。 */
export function pillowIn(name,t){
  const c=new Float32Array(wide),x=rest.slice()
  between(use,wide,reels[name],fps,t,c)
  for(let k=0;k<wide;k++)for(let i=0;i<size;i++)x[i]+=c[k]*drawn[k*size+i]
  return x
}

// —— 压出来的褶子 ——
// 头一压，枕套从坑边往四周绷出几道褶子，深浅、长短、疏密都不一样，头抬起来就慢慢没了。一道褶子比格子还窄，所以画在材质上。
const FOLDS=13
const foldGLSL=/* glsl */`
uniform vec4 hollow;
uniform float pulled;
varying vec3 onPillow;
// 这一处的褶子有多深，0 是平的，1 是最深的那道的谷底。
float folds(vec2 p){
 vec2 q=(p-hollow.xy)/hollow.zw;
 float r=length(q),around=atan(q.y,q.x)/6.2831853*${FOLDS}.+.22*sin(2.3*r+1.7*q.x),n=floor(around),deep=0.;
 for(float k=-1.;k<=1.;k++){
  float id=mod(n+k,${FOLDS}.),a=fract(sin(id*12.99+4.1)*437.58),b=fract(a*71.3+.17),c=fract(b*37.7+.39);
  float off=(around-n-k-.2-.6*a)*r*.5*(hollow.z+hollow.w)*${(2*Math.PI/FOLDS).toFixed(4)},wide=.0045+.004*c+.003*r;
  deep+=(.35+.65*b)*exp(-off*off/(wide*wide))*smoothstep(.55,.9,r)*(1.-smoothstep(1.05+.5*c,1.75+1.1*c,r));
 }
 return min(deep,1.);
}
`
function creased(material,uniforms){
  material.customProgramCacheKey=()=>'pillow-folds'
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='varying vec3 onPillow;\n'+shader.vertexShader.replace('#include <project_vertex>','onPillow=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+foldGLSL)
      .replace('#include <color_fragment>','#include <color_fragment>\n// 坑里暗，出了坑沿就亮回来。\nif(pulled>0.)diffuseColor.rgb*=(1.-vec3(.40,.44,.42)*pulled*folds(onPillow.xz))*(1.-vec3(.42,.46,.43)*pulled*(1.-smoothstep(.70,1.30,length((onPillow.xz-hollow.xy)/hollow.zw))));')
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        if(pulled>0.){
          const float e=.0015;
          vec2 slope=pulled*.008/e*vec2(folds(onPillow.xz+vec2(e,0.))-folds(onPillow.xz-vec2(e,0.)),folds(onPillow.xz+vec2(0.,e))-folds(onPillow.xz-vec2(0.,e)))*.5;
          vec3 up=inverseTransformDirection(normal,viewMatrix),tilt=vec3(slope.x,0.,slope.y);
          normal=normalize((viewMatrix*vec4(up+tilt-up*dot(up,tilt),0.)).xyz);
        }`)
  }
}
/** 坑在屋里哪儿、多大（x、z 两个方向）、绷得多紧，从枕头此刻的样子里量。 */
function sunk(x,uniforms){
  let all=0,cx=0,cz=0,most=0
  for(let k=0;k<3*cols*rows;k+=3){const d=max(0,rest[k+1]-x[k+1]-.012);all+=d;cx+=d*x[k];cz+=d*x[k+2];most=max(most,d)}
  uniforms.pulled.value=min(1,most/.07)
  if(!all)return
  cx/=all;cz/=all
  let sx=0,sz=0
  for(let k=0;k<3*cols*rows;k+=3){const d=max(0,rest[k+1]-x[k+1]-.012);sx+=d*(x[k]-cx)**2;sz+=d*(x[k+2]-cz)**2}
  uniforms.hollow.value.set(cx,cz,max(.05,2*sqrt(sx/all)),max(.05,2*sqrt(sz/all)))
}

// —— 把模型里的枕头缝上去 ——
// 枕面、枕底在模型里都是 43×37 的格子，从靠墙那边往屋里、从床头往脚那边数。
const LONG=43,DEEP=37
// 三次样条要用到的四个点和各自的份量。
function spline(x,n){
  const i=min(n-2,max(0,floor(x))),f=x-i
  return [[i-1,-.5*f+f*f-.5*f**3],[i,1-2.5*f*f+1.5*f**3],[i+1,.5*f+2*f*f-1.5*f**3],[i+2,-.5*f*f+.5*f**3]].map(([k,w])=>[min(n-1,max(0,k)),w])
}
export function sewn(group){
  group.userData.keep=true
  group.updateWorldMatrix(true,true)
  const part=name=>group.getObjectByName('bed_'+name),face=part('PillowFace'),v=new T.Vector3()
  if([face,part('PillowBack')].some(m=>m?.geometry.attributes.position.count!==LONG*DEEP))throw Error('枕头的格子变了')
  const world=mesh=>mesh.geometry.attributes.position.clone().applyMatrix4(mesh.matrixWorld)
  const old=world(face),seam=[]
  // 模型里的缝一起一伏，像抽着线。换了形状也留着，往里两三格慢慢平。
  for(let i=0;i<LONG;i++)for(let j=0;j<DEEP;j++)if(!i||!j||i===LONG-1||j===DEEP-1)seam.push({i,j,x:old.getX(i*DEEP+j),y:old.getY(i*DEEP+j),z:old.getZ(i*DEEP+j)})
  const level=seam.reduce((sum,s)=>sum+s.y,0)/seam.length
  const wave=(i,j)=>{let d=Infinity,y=0;for(const s of seam){const e=hypot(s.i-i,s.j-j);if(e<d){d=e;y=s.y-level}}return y*exp(-d/2.2)}
  // 照格子里的位置取四个乘四个点，below 取下面那一张。里面有没存的点就画不出来。
  function stitch(i,j,below){
    const a=spline((1-i/(LONG-1))*(cols-1),cols),b=spline(j/(DEEP-1)*(rows-1),rows),from=[],share=[]
    for(const [p,m] of a)for(const [q,n] of b){const k=at(p,q,below);if(k<0){if(abs(m*n)>1e-9)return null;continue}from.push(3*k);share.push(m*n)}
    while(from.length<16){from.push(0);share.push(0)}
    return {from,share}
  }
  const pieces=[],uniforms={hollow:{value:new T.Vector4(0,0,1,1)},pulled:{value:0}}
  function piece(mesh,spots){
    const geo=mesh.geometry,n=spots.length,index=geo.index.array.filter((_,f,all)=>{const t=f-f%3;return [0,1,2].every(c=>spots[all[t+c]])})
    geo.setIndex([...index])
    mesh.castShadow=mesh.receiveShadow=true
    mesh.material=mesh.material.clone();mesh.material.vertexColors=true
    if(!geo.attributes.color)geo.setAttribute('color',new T.BufferAttribute(new Float32Array(3*n).fill(1),3))
    if(mesh===face)creased(mesh.material,uniforms)
    pieces.push({mesh,geo,index:geo.index.array,back:mesh.matrixWorld.clone().invert(),base:geo.attributes.color.array.slice(),
      from:Int32Array.from(spots.flatMap(s=>s?.from??Array(16).fill(0))),share:Float32Array.from(spots.flatMap(s=>s?.share??Array(16).fill(0))),
      off:Float32Array.from(spots.flatMap(s=>s?.off??[0,0,0])),faces:every(geo.index.count/3),points:every(n),place:new Float32Array(3*n)})
  }
  for(const [mesh,below] of [[face,false],[part('PillowBack'),true]])
    piece(mesh,Array.from({length:LONG*DEEP},(_,k)=>{const i=floor(k/DEEP),j=k%DEEP,s=stitch(i,j,below);return s&&{...s,off:[0,wave(i,j),0]}}))
  // 滚边和荷叶边沿着缝走，记下离缝上最近的一处差多少。
  const round=[...seam.filter(s=>!s.j),...seam.filter(s=>s.i===LONG-1&&s.j),...seam.filter(s=>s.j===DEEP-1&&s.i<LONG-1).reverse(),...seam.filter(s=>!s.i&&s.j&&s.j<DEEP-1).reverse()]
  for(const mesh of group.children.filter(o=>o.isMesh&&/Case(Pipe|Tape)/.test(o.name))){
    const p=world(mesh)
    piece(mesh,Array.from({length:p.count},(_,k)=>{
      v.fromBufferAttribute(p,k)
      let best,near=Infinity
      round.forEach((a,n)=>{
        const b=round[(n+1)%round.length],dx=b.x-a.x,dz=b.z-a.z,t=min(1,max(0,((v.x-a.x)*dx+(v.z-a.z)*dz)/(dx*dx+dz*dz))),d=hypot(v.x-a.x-t*dx,v.z-a.z-t*dz)
        if(d<near){near=d;best={i:a.i+t*(b.i-a.i),j:a.j+t*(b.j-a.j),off:[v.x-a.x-t*dx,v.y-level,v.z-a.z-t*dz]}}
      })
      return {...stitch(best.i,best.j,false),off:best.off}
    }))
  }
  let shown,pressed
  // 离头近的地方暗下去，像真的挨着。
  function shade(press){
    const on=presser(press??[],.05,.6)
    for(const {geo,base,place} of pieces){
      const c=geo.attributes.color,to=c.array
      for(let k=0;k<place.length;k+=3){
        on.at(place[k],place[k+1],place[k+2])
        dimmed(on.shadow,base,to,k)
      }
      c.needsUpdate=true
    }
  }
  /** pillow 是 pillowNow 给的，press 是她身上压着床的几截。 */
  return (pillow=free,press)=>{
    const moved=pillow!==shown,same=press&&pressed&&press.length===pressed.length&&press.every((c,i)=>['ax','ay','az','bx','by','bz'].every(k=>abs(c[k]-pressed[i][k])<.003))
    if(moved){
      shown=pillow
      const {x}=pillow
      sunk(x,uniforms)
      for(const {geo,index,back,from,share,off,faces,points,place} of pieces){
        const p=geo.attributes.position,n=geo.attributes.normal,to=p.array
        for(let k=0,s=0;k<to.length;k+=3){
          let a=off[k],b=off[k+1],c=off[k+2]
          for(const end=s+16;s<end;s++){const f=from[s],w=share[s];a+=w*x[f];b+=w*x[f+1];c+=w*x[f+2]}
          place[k]=a;place[k+1]=b;place[k+2]=c
          v.set(a,b,c).applyMatrix4(back).toArray(to,k)
        }
        smoothNormals(n.array,to,index,faces,points)
        p.needsUpdate=n.needsUpdate=true
        geo.computeBoundingSphere()
      }
    }
    if(moved||!same&&(press||pressed)){shade(press);pressed=press?.map(c=>({...c}))}
  }
}
