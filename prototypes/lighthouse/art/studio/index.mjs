// Blender 可编辑部件在入场后只合并同材质、同遮挡、同交互层。动作始终在对应原件上执行。
import {leaning} from '../../motion/support.mjs'
import {upholstery} from '../../motion/upholstery.mjs'
import {buoyed,footing,plump,puff,ride} from '../../motion/plump.mjs'
import {attachTower} from './tower.mjs'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

export function part(root,tag){
  const o=root.getObjectByName(tag)
  if(!o)throw new Error('缺少 Blender 原件 '+tag)
  return o
}
export function staticSet(root,{glass=false,shade=true}={}){
  const sets=new Map(),local=new T.Matrix4()
  root.updateWorldMatrix(true,true)
  const inv=new T.Matrix4().copy(root.matrixWorld).invert()
  function walk(o){
    if(o!==root&&o.userData.keep)return
    if(o.isMesh){
      o.castShadow=shade&&!o.material.transparent
      o.receiveShadow=shade&&!o.material.transparent
      if(!o.material.transparent||glass){
        const key=o.material.uuid+'-'+Object.keys(o.geometry.attributes).sort().join(',')
        if(!sets.has(key))sets.set(key,[])
        sets.get(key).push(o)
      }
    }
    for(const child of o.children)walk(child)
  }
  walk(root)
  for(const set of sets.values()){
    if(set.length===1)continue
    const geometries=set.map(o=>{
      const geo=o.geometry
      if(!geo.index)geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i))
      geo.applyMatrix4(local.multiplyMatrices(inv,o.matrixWorld))
      return geo
    })
    const combined=mergeGeometries(geometries)
    if(!combined)throw Error('静态几何无法合并 '+root.name)
    const lead=set[0],o=new T.Mesh(combined,lead.material)
    o.name=root.name+'_'+o.material.name
    o.castShadow=lead.castShadow;o.receiveShadow=lead.receiveShadow
    for(const item of set){item.removeFromParent();item.geometry.dispose()}
    root.add(o)
  }
  root.userData.keep=true
  return root
}
// 大窗两边柱子的原件只做到离地 17 厘米，脚下漏光，也看得见外面的海。把几根长料的下端接到地面。
function plant(post){
  for(const o of post.children){
    if(!/_(Heartwood|Facing|RoundedBead)(_\d+)?$/.test(o.name))continue
    const p=o.geometry.attributes.position
    const drop=o.position.y+new T.Box3().setFromBufferAttribute(p).min.y
    for(let i=0;i<p.count;i++)if(p.getY(i)<0)p.setY(i,p.getY(i)-drop)
  }
}
/** 飘窗的坐垫、搭毯和四只靠垫。垫子做鼓，靠垫跟着垫高。返回的函数每帧拿她这时的样子来调。 */
export function softSeat(bay){
  const get=name=>part(bay,'bay_'+name),pads=Array.from({length:8},(_,i)=>puff(get('Pad0'+i))),throwOver=puff(get('StripedThrow'))
  for(const name of ['IndigoRest','SailorRest','SeaRest','SmallRest'])get(name).position.y+=buoyed(.196)
  // 她坐得到的是靠左的四块。背后两只靠垫除了跟着垫子歪，还会被她的背压进去。
  const spring=plump('window',[...pads.slice(4),throwOver].map(o=>staticSet(o))),rests=['IndigoRest','SailorRest'].map(name=>staticSet(get(name)))
  const press=upholstery('window',[['indigo',rests[0]],['sailor',rests[1]]]),riding=rests.map(o=>ride(o,1.4))
  return pose=>{
    press(pose);spring(pose)
    const s=pose?.support?.site==='window'?pose.support:null
    // 她的背一靠上来，靠垫就给顶住了，不再往她那边歪。
    const free=s?1-Math.max(leaning('indigo',s),leaning('sailor',s)):1
    for(const move of riding)move(s?.swell,free)
  }
}
function reading({parts,register,layout}){
  const bay=parts.bay
  const sash=part(bay,'bay_Sash')
  for(const name of ['bay_Jamb','bay_Jamb_002'])plant(part(bay,name))
  const rain=part(bay,'bay_RainPane')
  rain.userData.keep=true
  const glass=part(bay,'bay_Glazing')
  staticSet(glass,{glass:true,shade:false})
  glass.traverse(o=>{
    if(!o.isMesh)return
    o.material.side=T.FrontSide
    o.material.depthWrite=false
    o.userData.passThrough=true
  })
  register(staticSet(sash),'wall',{azimuth:Math.PI})
  const seat=part(bay,'bay_Seat')
  const soft=softSeat(bay)
  register(staticSet(seat),'window')
  const book=part(bay,'bay_Book')
  book.position.y=layout.contact.book.hinge[1]
  const rest=book.position.clone(),attitude=book.quaternion.clone(),{under}=footing(book)
  const leaves=['bay_Recto','bay_Verso'].map(name=>{
    const leaf=part(bay,name)
    leaf.userData.keep=true;leaf.frustumCulled=false
    leaf.castShadow=leaf.receiveShadow=true
    const pos=leaf.geometry.attributes.position,uv=leaf.geometry.attributes.uv
    const arc=Array.from({length:pos.count},(_,i)=>[pos.getX(i),pos.getY(i),pos.getZ(i),Math.abs(pos.getX(i))/(.231*layout.contact.book.width/.474),1-uv.getY(i)])
    return {leaf,arc}
  })
  register(staticSet(book),'book')
  let phase=-1
  return ({pose})=>{
    soft(pose)
    // 画册还摊在垫子上时，她一坐下来跟着沉、跟着颠。手碰着了就照手里的来。
    const hold=pose?.book,left=hold?1-(pose.touch??0):1,{sag,turn}=under(pose?.support?.site==='window'?pose.support.swell:null)
    book.position.copy(hold?.position??rest);book.position.y-=left*sag
    book.quaternion.identity().slerp(turn,left).multiply(hold?.quaternion??attitude)
    const t=(hold?.turn??0)*Math.PI
    if(t===phase)return
    phase=t
    for(const {leaf,arc} of leaves){
      const p=leaf.geometry.attributes.position
      const swing=Math.sin(t)
      for(let i=0;i<arc.length;i++){
        const [x,y,z,u,v]=arc[i]
        const w=t+swing*(.143*(1-u)+.091*(v-.51))
        p.setXYZ(i,x*Math.cos(w),y+.206*u*Math.sin(w),z+.002*u*(1-Math.cos(w))*layout.contact.book.depth/.227)
      }
      p.needsUpdate=true
      leaf.geometry.computeVertexNormals()
      leaf.geometry.computeBoundingSphere()
    }
  }
}
export function attachStudio(ctx){
  const updates=[]
  if(ctx.parts?.bay)updates.push(reading(ctx))
  if(ctx.parts?.tower)attachTower(ctx,part,staticSet)
  return {update(frame){for(const step of updates)step(frame)}}
}
