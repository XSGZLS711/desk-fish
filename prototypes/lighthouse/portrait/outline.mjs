// 描边。和桌面挂件一样，沿着轮廓往外撑开一线，只画背面。形状借她自己的材质来画，所以坐下时裙子让开凳子、靠在飘窗上时头发让开靠垫，线也跟着让。
import * as T from 'three'
import {lineOf} from '@desk/desktop3d/paint.mjs'
import {borrow} from '../depth-first.mjs'
import {marks} from '../optics.mjs'
// 模型里的 1 是屋里的多少米。
const SCALE=.2
// 往后推这么多米，衣服上挨得近的几层才不会互相描出来。
const BACK=.005
const drawn=/* glsl */`
  #include <project_vertex>
  gl_Position.xy-=normalize(vNormal).xy*stroke*vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
  float back=mvPosition.z-${BACK};
  gl_Position.z=(projectionMatrix[2][2]*back+projectionMatrix[3][2])/-back*gl_Position.w;`
const flat=/* glsl */`
  uniform vec3 ink;
  void main(){
    gl_FragColor=vec4(ink,${marks.cloth});
    #include <colorspace_fragment>
  }`
// 和挂件描的一样：身上编了号的大件，除了脸和眼睛，加上后来接的头发和蝴蝶结。扣子、珠子、围裙上绣的小鲸鱼太小，描了反而脏。
const drawable=(mesh,kind)=>kind==='hair'||/^(\d\d__|脑后蝴蝶结)/.test(mesh.name)&&kind!=='face'&&kind!=='iris'
export function outline(root){
  const lines=new Map(),found=[]
  root.traverse(mesh=>{
    if(mesh.isSkinnedMesh&&drawable(mesh,mesh.material.customProgramCacheKey().split('-')[1]))found.push(mesh)
  })
  for(const mesh of found){
    const m=mesh.material,{kind,width,color}=lineOf(mesh),key=m.uuid+kind
    if(!lines.has(key))lines.set(key,borrow(m,'line',{side:T.BackSide},flat,shader=>{
      Object.assign(shader.uniforms,{stroke:{value:width*SCALE},ink:{value:new T.Color(color)}})
      shader.vertexShader='uniform float stroke;\n'+shader.vertexShader.replace('#include <project_vertex>',drawn)
    }))
    const edge=new T.SkinnedMesh(mesh.geometry,lines.get(key))
    edge.bind(mesh.skeleton,mesh.bindMatrix)
    Object.assign(edge,{name:'轮廓 · '+mesh.name,frustumCulled:mesh.frustumCulled,renderOrder:1,raycast(){}})
    if(mesh.morphTargetInfluences)edge.morphTargetInfluences=mesh.morphTargetInfluences
    // 引擎排先后要知道有多大，用原来那块量好的。
    edge.computeBoundingSphere=()=>{
      if(!mesh.boundingSphere)mesh.computeBoundingSphere()
      edge.boundingSphere=mesh.boundingSphere
    }
    edge.userData.outline=true
    // 挂在原来那块底下，那块藏起来时线也跟着藏。
    mesh.add(edge)
  }
}
