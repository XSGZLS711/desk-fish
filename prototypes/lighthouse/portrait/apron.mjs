// 弯腰时围裙下半截照样往下垂。原模型的围裙整片跟着髋走，胯一往前倒它就往腿上贴，底下的蓝裙还垂着，会从花边里顶出来。
// 这里在髋上多接一根骨头，把围裙从腰往下慢慢交给它，松得和百褶裙前片一样快。平时它和髋一起动，样子不变。
// 转多少由 motion/index.mjs 每一格给，名字是 Apron。
import * as T from 'three'
const smooth=T.MathUtils.smoothstep
// 百褶裙前片在这个高度有几成跟着裙骨。只和高度有关，照原模型的蒙皮权重量的。
const loose=y=>.86*smooth(-y,.68,1.76)
/** 在 createRig 以前调用，新骨头才会和别的骨头一起记下站直时的位置。小兜要先缝好，它和小鲸鱼跟着同一片布垂。 */
export function hangApron(root){
  const {skeleton}=root.getObjectByName('06__围裙与白腰带'),{bones,boneInverses}=skeleton
  const at=name=>bones.findIndex(b=>b.name===name),hips=at('Hips'),sides=[at('SkirtL'),at('SkirtR')]
  // 支点和左右两根裙骨一样高，在正中。
  const bone=new T.Bone(),own=bones.length
  bone.name='Apron'
  bone.position.addVectors(...sides.map(i=>bones[i].position)).multiplyScalar(.5)
  bones[hips].add(bone)
  bone.updateMatrix()
  bone.updateWorldMatrix(true,false)
  bones.push(bone)
  boneInverses.push(bone.matrix.clone().invert().multiply(boneInverses[hips]))
  skeleton.init()
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/^(06__|围裙_)/.test(mesh.name))return
    const {position,skinIndex:joint,skinWeight:weight}=mesh.geometry.attributes
    for(let i=0;i<position.count;i++){
      const slots=[0,1,2,3],of=n=>slots.filter(k=>joint.getComponent(i,k)===n&&weight.getComponent(i,k)>0)
      const [from]=of(hips),free=slots.find(k=>!weight.getComponent(i,k))
      if(from===undefined||free===undefined)continue
      const already=sides.flatMap(of).reduce((sum,k)=>sum+weight.getComponent(i,k),0),held=weight.getComponent(i,from)
      const move=Math.min(held,loose(position.getY(i))-already)
      if(move<=0)continue
      weight.setComponent(i,from,held-move)
      joint.setComponent(i,free,own)
      weight.setComponent(i,free,move)
    }
    joint.needsUpdate=weight.needsUpdate=true
  })
}
