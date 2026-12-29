// 坐在飘窗上的时候，背后是两只靠垫，一侧是窗，底下是坐垫。头发照站着时的样子垂着，碰到哪一面就往旁边让。
// 整头头发连同发辫、蝴蝶结当成一块来挪：挪多少只看在哪里，不看跟着哪根骨头，挨着的一起让，不会互相穿过去。
// 发梢的卷不变形，收短的是上面直的一段。
// 着色器里和这里各有一份，算法一样，离线量有没有穿过去时用这里的。坐垫、靠垫的形状由 build/ 从画室里量好，存在模型里，家具挪了要重做。
// 量的是模型里原来的垫子。做鼓以后的高低、她坐下去塌了多少，照 motion/springy.mjs 的加上去；靠垫跟着垫高。
import * as T from 'three'
import {springs} from '../../motion/springy.mjs'
import {buoyed} from '../../motion/plump.mjs'
const {hypot,max,min,exp,abs,SQRT2}=Math
const smooth=T.MathUtils.smoothstep
const f=x=>x.toFixed(4)
// 她离塔心多远时算是在飘窗跟前，头发离塔心多远才算进了飘窗。
const NEAR=[.95,1.15],INSIDE=[1.60,1.68]
// 发梢离坐垫至少多远。坐垫边上鼓起来的一圈不算，最高只当成这么高。
const HOVER=.02,FLAT=.215
// 发根那一层在头上多高，往下这么多米以内贴着头，不动。最底下这么高的一截是发梢的卷，整个抬起来。
const ROOT=[0,1.45,.2],TIGHT=.04,CURL=.16
// 再往上这么多米开始肯让，往下这么多米让足。后脑勺的头发离着头皮，往后一靠就压下去一点。
const YIELD=[-.04,.10]
// 离靠垫、离窗这么近就开始让，越近让得越多，不会一下子顶上去。
const PAD=.08,GLASS=.05,GAP=.0135
// 靠垫四周的坡，横着每走一米退多少米。头发从靠垫旁边到靠垫前面是慢慢过去的。
const SLOPE=1.2
// 抬起来多少，用这么多秒跟上。
const LATE=.025

// 坐垫按 (x,z) 量的高度，靠垫按 (z,y) 量的前面在哪，存成一张图。
function surfaces({geometry,userData:{columns,pad,back:{y:foot,...back}}}){
  back.y=foot+buoyed(.196)
  const faces=geometry.attributes._faces.array,rows=faces.length/2/columns,seat=new Float32Array(columns*rows),wall=new Float32Array(columns*rows)
  for(let i=0;i<seat.length;i++){seat[i]=faces[2*i];wall[i]=max(-3,faces[2*i+1])}
  const drop=SLOPE*back.step
  for(const way of [1,-1])for(let n=0;n<wall.length;n++){
    const k=way>0?n:wall.length-1-n,i=k%columns,j=(k-i)/columns
    const from=(u,v,d)=>{if(u>=0&&u<columns&&v>=0&&v<rows)wall[k]=max(wall[k],wall[v*columns+u]-d)}
    from(i-way,j,drop);from(i,j-way,drop);from(i-way,j-way,drop*SQRT2);from(i+way,j-way,drop*SQRT2)
  }
  const clamp=(x,most)=>max(0,min(most-1.001,x))
  function read(from,u,v){
    u=clamp(u,columns);v=clamp(v,rows)
    const i=u|0,j=v|0,a=u-i,b=v-j,k=j*columns+i
    return (from[k]*(1-a)+from[k+1]*a)*(1-b)+(from[k+columns]*(1-a)+from[k+columns+1]*a)*b
  }
  const picture=new T.DataTexture(Uint16Array.from(wall,T.DataUtils.toHalfFloat),columns,rows,T.RedFormat,T.HalfFloatType)
  picture.minFilter=picture.magFilter=T.LinearFilter
  picture.needsUpdate=true
  return {
    seat:(x,z)=>read(seat,(x-pad.x)/pad.step,(z-pad.z)/pad.step),
    cushions:(y,z)=>read(wall,(z-back.z)/back.step,(y-back.y)/back.step)+GAP,
    uniforms:{cushionWall:{value:picture},cushionGrid:{value:new T.Vector4(back.z-.5*back.step,back.y-.5*back.step,1/(columns*back.step),1/(rows*back.step))}}}
}

const glsl=/* glsl */`
  uniform sampler2D cushionWall;
  uniform vec4 cushionGrid;
  // 发根的高度，抬起来多少，中间那段多长分之一，在不在飘窗跟前。
  uniform vec4 hanging;
  float soften(float d,float m){return d<m?m*exp((d-m)/m):d;}
  vec3 giveWay(vec3 p){
    float down=hanging.x-p.y,loose=smoothstep(${f(YIELD[0])},${f(YIELD[1])},down);
    #ifdef HAIR_OUTSIDE
      loose=1.;
    #endif
    vec3 q=p;
    q.y+=hanging.y*smoothstep(0.,1.,down*hanging.z);
    float wall=texture2D(cushionWall,(vec2(p.z,q.y)-cushionGrid.xy)*cushionGrid.zw).x+${f(GAP)};
    q.x+=loose*(wall+soften(q.x-wall,${f(PAD)})-q.x);
    float far=length(q.xz),pane=2.50+.12*smoothstep(.27,.66,q.y);
    q.xz*=1.-loose*(far-pane+soften(pane-far,${f(GLASS)}))/far;
    return mix(p,q,hanging.w);
  }
`
// 接在骨头带好以后。法线照挪过以后的面重新算：沿着面走两小步，看落到哪里。
const moved=/* glsl */`
  #include <skinning_vertex>
  if(hanging.w>0.){
    vec3 p=(modelMatrix*vec4(transformed,1.)).xyz,q=giveWay(p);
    #ifdef HAIR_SHADED
      vec3 n=normalize(mat3(modelMatrix)*objectNormal),a=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),b=cross(n,a);
      vNormal=normalize(mat3(viewMatrix)*cross(giveWay(p+.004*a)-q,giveWay(p+.004*b)-q));
      #ifdef FLIP_SIDED
        vNormal=-vNormal;
      #endif
      // 发丝也一样，顺着它走一小步。
      #ifdef HAIR_STRANDS
        strandWay.xyz=mat3(viewMatrix)*normalize(giveWay(p+.004*normalize(mat3(modelMatrix)*strandTo))-q);
      #endif
    #endif
    transformed=(bindMatrixInverse*vec4(q,1.)).xyz;
  }
`
// faces 是窗面，meshes 是长发、发辫、脑后的蝴蝶结和两只耳朵，头一块是长发。改的是它们自己的材质，影子也跟着改。
export function byWindow(rig,meshes,faces){
  const [long]=meshes
  const {seat,cushions,uniforms}=surfaces(faces),head=rig.bones.Head,hanging=new T.Vector4()
  uniforms.hanging={value:hanging}
  function yields(material,defines){
    const before=material.onBeforeCompile
    material.defines={...material.defines,...defines}
    material.onBeforeCompile=function(shader,renderer){
      before.call(this,shader,renderer)
      Object.assign(shader.uniforms,uniforms)
      shader.vertexShader=glsl+shader.vertexShader.replace('#include <skinning_vertex>',moved)
    }
  }
  for(const mesh of meshes){
    // 发辫和蝴蝶结在头发外面，头往后仰时夹在头和靠垫中间，多高都要让。
    const outside=mesh===long?{}:{HAIR_OUTSIDE:''}
    mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.BackSide})
    yields(mesh.customDepthMaterial,outside)
    yields(mesh.material,{...outside,HAIR_SHADED:''})
  }
  // 垂得低的几处，隔几点取一点，看最低到哪里。
  const {position}=long.geometry.attributes,low=[]
  for(let i=0;i<position.count;i++)if(position.getY(i)<-.7)low.push(i)
  const tips=low.filter((_,i)=>i%24===0)
  const bound=T.SkinnedMesh.prototype.getVertexPosition,root=new T.Vector3(),p=new T.Vector3(),crown=new T.Matrix4()
  const soften=(d,m)=>d<m?m*exp((d-m)/m):d
  function giveWay(p,outside){
    const down=hanging.x-p.y,loose=outside?1:smooth(down,...YIELD),y=p.y+hanging.y*smooth(down*hanging.z,0,1)
    const wall=cushions(y,p.z),x=p.x+loose*(wall+soften(p.x-wall,PAD)-p.x)
    const far=hypot(x,p.z),pane=2.50+.12*smooth(y,.27,.66),k=1-loose*(far-pane+soften(pane-far,GLASS))/far
    return p.lerp(root.set(x*k,y,p.z*k),hanging.w)
  }
  for(const mesh of meshes)mesh.getVertexPosition=(i,to)=>{
    bound.call(mesh,i,to)
    return hanging.w?giveWay(to.applyMatrix4(mesh.matrixWorld),mesh!==long).applyMatrix4(mesh.bindMatrixInverse):to
  }
  let up=0
  const empty=springs('window')
  // swell 是这时的垫子，没坐上去时不给。返回她是不是在飘窗跟前。这时靠垫、窗子都由这里让，弹簧骨不用管。
  return (dt,swell=empty)=>{
    const {position:{x,z}}=rig.root
    hanging.w=z<0&&abs(x)<-z?smooth(hypot(x,z),...NEAR):0
    if(!hanging.w){up=0;return false}
    crown.multiplyMatrices(head.matrixWorld,long.skeleton.boneInverses[0])
    const from=root.set(...ROOT).applyMatrix4(crown).y-TIGHT
    let least=9,want=0
    // 最低的一处比坐垫低多少，就收上来多少。
    for(const i of tips){
      bound.call(long,i,p).applyMatrix4(long.matrixWorld)
      const r=hypot(p.x,p.z),pull=min(1,2.5/r),x=max(p.x,-.86)*pull,z=p.z*pull,d=min(FLAT,seat(x,z))+swell.at(x,z)+HOVER-p.y
      least=min(least,p.y)
      want=max(want,smooth(r,...INSIDE)*(d<0?0:d<HOVER?d*d/(2*HOVER):d-HOVER/2))
    }
    up+=(want-up)*(dt>=0&&dt<=.6?1-exp(-dt/LATE):1)
    hanging.set(from,up,1/max(.05,from-least-CURL),hanging.w)
    return true
  }
}
