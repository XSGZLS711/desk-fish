// 发面怎么跟着线弯。每一缕的线每帧写进一张小贴图，发面上的点照自己挨着的那一处摆，再托在床面外面。
// 发面上每一点带着这些数，由 build/strands.py 算好：
//   _still   离线多远（横、外、顺），挨着线上哪一处
//   _stilln  法线，第四个数是第几绺
import * as T from 'three'
import {glsl} from './surfaces.mjs'
const {max,min,round}=Math
// 离线多远存成十六位整数，满格是这么多米。build/strands.py 里是同一个数。
const REACH=.3
// 点选时离线这么近就算碰到。后脑勺当成一个球，在头那一节的坐标里量。
const TOUCH=.02,SKULL={middle:[0,1.25,.2],radius:.24}

// 引擎照骨头带皮的那几段照用，只是每个点只跟一块“骨头”：线上这一处的位置和三个方向。lines 里一行一缕：先是各点的位置，
// 两头各多一个，再是各点横着的方向。
const onLine=rows=>/* glsl */`
  #define skinWeight vec4(1.,0.,0.,0.)
  attribute vec4 _still,_stilln;
  uniform highp sampler2D lines;
  mat4 onLine(){
    float at=_still.w*16.;
    int c=int(_stilln.w*127.+.5);
    int k=int(min(floor(at),${rows-2}.));
    float f=at-float(k);
    vec3 a=texelFetch(lines,ivec2(k,c),0).xyz,b=texelFetch(lines,ivec2(k+1,c),0).xyz,d=texelFetch(lines,ivec2(k+2,c),0).xyz,e=texelFetch(lines,ivec2(k+3,c),0).xyz;
    vec3 u=d-a,v=2.*a-5.*b+4.*d-e,w=3.*(b-d)+e-a;
    vec3 t=normalize(u+f*(2.*v+3.*f*w));
    vec3 s=mix(texelFetch(lines,ivec2(k+${rows+2},c),0).xyz,texelFetch(lines,ivec2(k+${rows+3},c),0).xyz,f);
    s=normalize(s-t*dot(s,t));
    return mat4(vec4(s,0.),vec4(cross(t,s),0.),vec4(t,0.),vec4(b+.5*f*(u+f*(v+f*w)),1.));
  }
`
const placed=/* glsl */`
  mat4 boneMatX=onLine(),boneMatY=mat4(0.),boneMatZ=boneMatY,boneMatW=boneMatY;
`
const held=/* glsl */`
  #include <skinning_vertex>
  transformed=(bindMatrixInverse*vec4(over((modelMatrix*vec4(transformed,1.)).xyz),1.)).xyz;
`
// 两块各自怎么改。lit 只在要算光的时候用。
const kinds={
  // 剪开的发面。
  spread:{
    head:onLine,
    lit:/* glsl */`
      objectNormal=_stilln.xyz;
    `,
    offset:/* glsl */`
      transformed=_still.xyz*${REACH};
    `},
  // 头顶不铺开，跟着头。
  crown:{head:()=>'uniform float gather;\n',bones:/* glsl */`
      #include <skinbase_vertex>
      mat4 home=getBoneMatrix(0.)*gather;
      boneMatX=boneMatX*(1.-gather)+home;boneMatY=boneMatY*(1.-gather)+home;boneMatZ=boneMatZ*(1.-gather)+home;boneMatW=boneMatW*(1.-gather)+home;
    `},
}
function edit(shader,kind,rows,uniforms){
  const {head,bones,lit,offset}=kinds[kind],v=shader.vertexShader
  // 影子用的着色器也有法线那一段，只在挤压面时才编译，不能写进去。
  const shaded=lit&&v.includes('<beginnormal_vertex>')&&!v.includes('USE_DISPLACEMENTMAP')
  Object.assign(shader.uniforms,uniforms)
  shader.vertexShader=glsl+head(rows)+v
    .replace('#include <skinbase_vertex>',bones??placed+(shaded?lit:''))
    .replace('#include <begin_vertex>','#include <begin_vertex>\n'+(offset??''))
    .replace('#include <skinning_vertex>',held)
}

// 头一回画要现编着色器，还要把网格搬到显卡上，画面会顿一下。所以一进房间就用同样的材质和网格先画一个看不见的点，连影子一起，
// 画过就拿掉。等她坐下，换上就能画。
function rehearse(mesh){
  const {name,material,skeleton,bindMatrix,customDepthMaterial,boundingSphere}=mesh,dot=new T.SkinnedMesh(new T.BufferGeometry(),material)
  Object.assign(dot.geometry.attributes,mesh.geometry.attributes)
  dot.geometry.setIndex([0,0,0])
  dot.bind(skeleton,bindMatrix)
  Object.assign(dot,{name:name+' · 先画一遍',customDepthMaterial,boundingSphere,castShadow:true,receiveShadow:true,frustumCulled:false,raycast(){}})
  // 有的地方会先换一种材质只画远近，要等上过颜色才算画过。
  dot.onAfterRender=(renderer,scene,camera,geometry,material)=>{if(material===dot.material)dot.removeFromParent()}
  mesh.parent.add(dot)
}

// meshes 和 materials 按 kinds 里的名字给。bed 是床面。
export function dress({meshes,materials,skeleton,parent,rows,chains,bed}){
  const wide=2*rows+2,table=new Float32Array(4*wide*chains),lines=new T.DataTexture(table,wide,chains,T.RGBAFormat,T.FloatType)
  const uniforms={lines:{value:lines},gather:{value:0},...bed.uniforms}
  const worn=Object.keys(kinds).map((kind,i)=>{
    const {name,geometry}=meshes[kind],material=materials[kind],depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.BackSide})
    for(const m of [material,depth]){
      const before=m.onBeforeCompile
      // 引擎拿材质的种类认着色器，改法不同的要分得开。
      m.defines={...m.defines,STRANDS:i}
      m.onBeforeCompile=function(shader,renderer){before.call(this,shader,renderer);edit(shader,kind,rows,uniforms)}
    }
    const mesh=new T.SkinnedMesh(geometry,material)
    mesh.bind(skeleton,new T.Matrix4())
    Object.assign(mesh,{name,customDepthMaterial:depth,castShadow:true,receiveShadow:true,frustumCulled:false,visible:false,renderOrder:.5})
    // 引擎想知道网格多大时会把每个点都算一遍，这里用不着。
    mesh.boundingSphere=new T.Sphere()
    mesh.computeBoundingSphere=()=>{}
    mesh.raycast=kind==='spread'?touched:()=>{}
    mesh.getVertexPosition=(i,to)=>place(kind,mesh,i,to)
    parent.add(mesh)
    rehearse(mesh)
    return mesh
  })
  const [spread]=worn,home=new T.Matrix4(),V=()=>new T.Vector3(),a=V(),b=V(),near=V()

  // 点选。光线从哪一缕的线旁边经过，或者碰到后脑勺，就算碰到，不逐个三角形算。
  function touched({ray},hits){
    const hit=r=>hits.push({distance:max(0,ray.origin.distanceTo(near)-r),point:near.clone(),object:spread})
    for(let c=0;c<chains;c++)for(let k=1;k<rows;k++){
      const o=4*(wide*c+k)
      if(ray.distanceSqToSegment(a.fromArray(table,o),b.fromArray(table,o+4),null,near)<TOUCH**2)hit(TOUCH)
    }
    near.set(...SKULL.middle).applyMatrix4(home.fromArray(skeleton.boneMatrices))
    if(ray.distanceSqToPoint(near)<SKULL.radius**2)hit(SKULL.radius)
  }

  // 发面上第 i 点现在在哪，和顶点着色器同一套算法。离线量有没有穿过去时用。
  const on=V(),along=V(),across=V(),off=V(),spot=[0,0,0]
  function place(kind,mesh,i,to){
    const g=mesh.geometry.attributes,gather=uniforms.gather.value
    if(kind==='crown'){
      T.SkinnedMesh.prototype.getVertexPosition.call(mesh,i,to).applyMatrix4(mesh.matrixWorld)
      to.lerp(a.fromBufferAttribute(g.position,i).applyMatrix4(home.fromArray(skeleton.boneMatrices)),gather)
    }else{
      const row=4*wide*round(127*g._stilln.getW(i))
      const at=16*g._still.getW(i),k=min(at|0,rows-2),f=at-k,p=row+4*k,q=p+4*(rows+2)
      on.set(0,0,0);along.set(0,0,0)
      const place=[-f+2*f*f-f**3,2-5*f*f+3*f**3,f+4*f*f-3*f**3,f**3-f*f],slope=[-1+4*f-3*f*f,9*f*f-10*f,1+8*f-9*f*f,3*f*f-2*f]
      for(let r=0;r<4;r++){a.fromArray(table,p+4*r);on.addScaledVector(a,place[r]/2);along.addScaledVector(a,slope[r])}
      along.normalize()
      across.fromArray(table,q).lerp(a.fromArray(table,q+4),f)
      across.addScaledVector(along,-across.dot(along)).normalize()
      off.fromBufferAttribute(g._still,i).multiplyScalar(REACH)
      to.copy(on).addScaledVector(across,off.x).addScaledVector(a.crossVectors(along,across),off.y).addScaledVector(along,off.z)
    }
    bed.lift(to.toArray(spot),0)
    return to.fromArray(spot).applyMatrix4(mesh.bindMatrixInverse)
  }

  return {table,wide,uniforms,
    show(yes){for(const m of worn)m.visible=yes},
    // 头顶有几成只跟着头。
    gather(share){uniforms.gather.value=share}}
}
