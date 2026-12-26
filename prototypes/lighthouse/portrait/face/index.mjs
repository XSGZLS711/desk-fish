// 她在房间里的脸。嘴和眉毛用桌面挂件那一套画法，接到画室自己的皮肤和眼睛上，明暗仍归屋里的光。
// 单位和 desktop3d/portrait.mjs 一样：x 从鼻梁起，y 从头顶往下，200 个单位是模型里的 1。左右都是她自己的左右。
import * as T from 'three'
import {browLine,mouth,plain,withMouth} from '@desk/desktop3d/features.mjs'

const {max,min,hypot}=Math
const clamp=T.MathUtils.clamp
// 越往上越使不上劲，怎么加也过不了 most。
const soft=(x,most)=>most*Math.tanh(x/most)
// 眉峰平时在上眼皮上方三十来个单位，最粗的地方半宽四个单位出头。
const REST=480,BOLD=4
// 屋里的镜头能凑得很近，嘴的线画细一点，到嘴角收尖。
const lips={ink:1.65,taper:.6,lines:[[.5,.17,.22],[.68,.27,.31]],deep:[[.58,.2,.25],[.8,.33,.37]]}

const strokes=()=>({
 lipSize:{value:new T.Vector4(24,8,0,0)},lipShape:{value:new T.Vector4()},lipMore:{value:new T.Vector2()},
 flush:{value:0},brows:{value:new T.Vector4()},
 look:{value:new T.Vector2()},pupil:{value:1},shine:{value:1},
})

// 皮肤：换上挂件的嘴，眉毛直接画在额头上，跟着皮肤一起受光、落影子。
export const skin=text=>withMouth(browLine+text,lips)
export const brow=`
 vec2 arch=browAt(original.xy,${REST.toFixed(1)},${BOLD.toFixed(1)});
 float edge=max(.6,.6*fwidth(original.y));
 pigment=mix(pigment,vec3(.29,.21,.44),.96*(1.-smoothstep(arch.y-edge,arch.y+edge,arch.x)));
`

// 刘海盖住的那一截透出一半来。往镜头这边挪一点再比远近，头发挡不住，举到脸前的手挡得住。侧过去看就淡掉。
function ghost(value,height) {
 const at=[],up=[],index=[],cols=16,rows=10
 for(const side of [1,-1]){
  const first=at.length/3
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
   const x=side*T.MathUtils.lerp(30,144,i/cols),y=T.MathUtils.lerp(430,500,j/rows),[z,sx,sy]=height(x,y),l=hypot(sx,sy,1)
   at.push(x/200,(701-y)/200,(z+1.5)/200);up.push(-sx/l,sy/l,1/l)
   if(i<cols&&j<rows){
    const a=first+j*(cols+1)+i,b=a+cols+1
    index.push(a,b,a+1,b,b+1,a+1)
   }
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(at,3))
 g.setAttribute('normal',new T.Float32BufferAttribute(up,3))
 g.setIndex(index)
 const mesh=new T.Mesh(g,new T.ShaderMaterial({
  uniforms:{brows:value.brows},transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`
   varying vec2 at;
   varying float facing;
   void main(){
    at=vec2(position.x*200.,701.-position.y*200.);
    vec4 seen=modelViewMatrix*vec4(position,1.),near=projectionMatrix*(seen+vec4(0.,0.,.34*length(modelViewMatrix[2].xyz),0.));
    facing=dot(normalize(mat3(modelViewMatrix)*normal),normalize(-seen.xyz));
    gl_Position=projectionMatrix*seen;
    gl_Position.z=near.z/near.w*gl_Position.w;
   }`,
  fragmentShader:`
   varying vec2 at;
   varying float facing;
   ${browLine}
   void main(){
    vec2 arch=browAt(at,${REST.toFixed(1)},${BOLD.toFixed(1)});
    float edge=max(.6,.6*fwidth(at.y)),ink=.5*(1.-smoothstep(arch.y-edge,arch.y+edge,arch.x))*smoothstep(.2,.55,facing);
    if(ink<.004)discard;
    gl_FragColor=vec4(.007,.004,.018,ink);
   }`,
 }))
 mesh.name='透过刘海的眉毛'
 mesh.frustumCulled=false
 mesh.userData.passThrough=true
 mesh.raycast=()=>{}
 return mesh
}

// 眨一只眼要左右分开动。原来的五个形态键照旧管两只，后面各添一份只动她右边的，写右边比左边多几成。
export function halves(mesh) {
 const g=mesh.geometry,P=g.attributes.position,names=Object.keys(mesh.morphTargetDictionary)
 for(const list of [g.morphAttributes.position,g.morphAttributes.normal]){
  if(!list||list.length>names.length)continue
  for(const both of [...list]){
   const right=both.clone()
   for(let i=0;i<P.count;i++)if(P.getX(i)>0)right.setXYZ(i,0,0,0)
   list.push(right)
  }
 }
 mesh.updateMorphTargets()
 mesh.morphTargetDictionary=Object.fromEntries([...names,...names.map(name=>name+'R')].map((name,i)=>[name,i]))
}

// head 是脸皮那块网格，height 是额头的弧面。
export function createFace(head,bone,height) {
 const value=strokes(),veil=ghost(value,height),i=head.skeleton.bones.indexOf(bone)
 veil.matrixAutoUpdate=false
 veil.matrix.copy(head.skeleton.boneInverses[i]).multiply(head.bindMatrix)
 bone.add(veil)
 // p 是动作里的表情，f 是另外加在脸上的，见 features.mjs 的 plain。
 function draw(p,f) {
  // 专心时只是抿着嘴，嘴角不耷拉下去。
  mouth(value,{...p,intent:.55*(p.intent??0),yawn:p.bed?.yawn},f)
  // 比挂件上的小一圈才秀气，张得再大也不碰到下巴。咧开时上沿放平些，两角不往上钩。
  const size=value.lipSize.value,round=T.MathUtils.smoothstep(size.w,.2,.62)
  const open=soft(size.z,34),tall=max(open,10*round)
  // 圆口就圆成一个小 o，不停在半圆半方，也不压扁、不拉长。
  size.x=T.MathUtils.lerp(max(.88*size.x,6),clamp(.88*size.x,.42*tall,.68*tall+2),round)
  // 嘴越窄，嘴角翘得、撇得也越少，不然会尖成一个 V，或者像顶小帐篷。
  size.y=soft(size.y,clamp(size.y>0?1.1*size.x-6:.6*size.x,4,17))*(1-.34*T.MathUtils.smoothstep(open,2,15)*(1-round))
  size.z=tall
  size.w=round
  value.flush.value=clamp(f.flush,0,1)
  // 眼珠再偏也不能钻到眼皮底下去。
  const gaze=p.gaze??0,far=max(1,hypot((f.lookX+gaze)/21,f.lookY/12))
  value.look.value.set((f.lookX+gaze)/far-gaze,f.lookY/far)
  value.pupil.value=1+f.pupil
  value.shine.value=1+f.shine
  const {notice=0,delight=0,laugh=0,down=0,intent=0,knit=0}=p
  // intent 是用力，眉头往下压。knit 是发愁，眉头往上提。
  const raise=13*notice+5*delight+4*laugh-3*down-6*intent,press=.7*intent-1.5*knit
  // 抬得再高也有一半露在刘海底下，压得再低也不碰到眼皮。
  value.brows.value.set(soft(raise+f.browL,13),soft(raise+f.browR,13),soft(press+f.knitL,1.3),soft(press+f.knitR,1.3))
 }
 return {value,draw}
}
export const wear=face=>face?{...plain,...face}:plain
