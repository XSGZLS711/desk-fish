// 仅装配 Blender 实物、调整亮度与桌面的软接触阴影。灯罩、笔、笔座保留原始枢轴。
import {plump,stuff} from '../motion/plump.mjs'
import * as T from 'three'
import {staticSet,part} from '../art/studio/index.mjs'
import {tableContact} from '../art/workbench/contact.mjs'
import {papers} from '../art/workbench/papers.mjs'
import {shade} from '../art/kit.mjs'
import {attachStands} from './stands.mjs'
/** 画凳上的垫子连着侧面的缝线、滚边单独成一组，做鼓。 */
export function padded(stool){
  const pad=new T.Group(),cushion=part(stool,'desk_Cushion'),trims=stool.children.filter(o=>/^desk_(LockStitch(_\d+)?|Welting_00[23])$/.test(o.name))
  stool.updateWorldMatrix(true,true)
  stuff(cushion,trims)
  stool.add(pad);pad.name='desk_Pad';pad.add(cushion,...trims)
  return staticSet(pad)
}
export function attachDesk({parts,scene,layout,register,m}){
  const root=parts.desk,find=key=>part(root,'desk_'+key)
  const bench=find('Bench'),stool=find('Stool'),lamp=find('Projector'),hot=find('Hot')
  const upper=root.getObjectByName('desk_Gallery')
  const touched=new Set()
  root.traverse(o=>{
    if(!o.isMesh)return
    o.castShadow=o.receiveShadow=true
    if(touched.has(o.material))return
    const mat=o.material
    touched.add(mat)
    if(mat.metalness>.48)mat.envMapIntensity=1.13
    else if(mat.roughness>.82)mat.envMapIntensity=.63
    else mat.envMapIntensity=.76
  })
  hot.material=new T.MeshBasicMaterial({color:0xffba76,name:'desk_Hot'})
  hot.castShadow=hot.receiveShadow=false
  hot.userData.keep=true
  const press=plump('desk',[padded(stool)])
  // 笔记本随桌子合并成一整块，先记下它占的地方，点到这一块就是点它。
  const laptop=new T.Box3().setFromObject(find('Laptop')).expandByScalar(.004)
  // 画着鲸鱼的纸往桌子里侧挪，面前让给写译稿的本子。
  const {whale}=papers,sheet=find('Sheet')
  sheet.position.set(whale.x+.06,sheet.position.y,whale.z-.304);sheet.rotation.y=whale.yaw
  staticSet(lamp);staticSet(bench);staticSet(stool)
  if(upper)register(staticSet(upper),'wall',{azimuth:-Math.PI/2})
  const contact=new T.Group()
  bench.add(contact)
  // 复用同尺寸桌面遮蔽纹理，独立于笔尖与正在生成的墨迹。
  contact.scale.z=-1
  tableContact(contact,layout.desk.y)
  shade(stool,m.shadow,0,.002,0,.592,.592)
  for(const x of [-.765,.765])shade(bench,m.shadow,x,.0012,.12,.747,.675)
  attachStands(bench,m,layout.desk.y)
  register(bench,'desk')
  register(stool,'stool')
  return {laptop,update:({pose})=>press(pose)}
}
