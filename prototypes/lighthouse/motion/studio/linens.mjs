// 所有裁片来自床舱母工程。保持原纹理、实厚和包边，给折起的被头增加沿铺面展开与呼吸的位移。
import * as T from 'three'
import {upholstery} from '../upholstery.mjs'
import {quiltWarp} from './quilt.mjs'
import {all,smoothNormals} from '../normals.mjs'
import {batch,shade,sprite} from '../../art/kit.mjs'
import {point} from '../../art/details.mjs'
import {hangCord} from './cord.mjs'
const {sin,cos,abs,exp,PI,sqrt}=Math
const smooth=T.MathUtils.smoothstep
const bell=(x,s)=>exp(-x*x/(s*s))
function folded(quilt,layout){
  const cuts=[]
  for(const piece of quilt.children){
    if(!piece.isMesh)continue
    const kind=piece.name.slice('bed_Fold_'.length)
    const geo=piece.geometry
    const {uv,position:p,normal:n}=geo.attributes
    const vertices=p.array.slice()
    const coords=new Float32Array(p.count*4)
    for(let i=0;i<p.count;i++){
      const a=uv.getX(i)/1.25,b=(1-uv.getY(i))/1.125
      const u=kind==='Turn'?a*.144:kind==='HeadHem'?0:kind==='FootHem'?1:a
      const v=kind==='FarHem'?0:kind==='NearHem'?1:b
      coords[4*i]=u;coords[4*i+1]=v;coords[4*i+2]=bell(u,.516);coords[4*i+3]=1-smooth(abs(v*2-1),.647,1)
    }
    // 原生模型床尾的叠被压缝与侧边共用支点。打断、翻身和拉被均使用无累积的初始坐标。
    piece.frustumCulled=false
    const index=geo.index.array
    cuts.push({geo,p,n,uv:uv.array,coords,vertices,kind,index,faces:all(index.length/3),points:all(p.count)})
  }
  if(cuts.length!==7)throw Error('缺少床尾裁片')
  quilt.userData.keep=true
  let before=''
  return ({weight=0,breath=0,side=0,peel=0,low=0}={})=>{
    const state=[weight,breath,side,peel,low].join(':')
    if(state===before)return
    before=state
    const bend=quiltWarp({weight,side,breath,peel,low}),vtx=new T.Vector3()
    for(const {geo,p,n,uv,coords,vertices,kind,index,faces,points} of cuts){
      const xyz=p.array
      for(let i=0;i<points.length;i++){
        const j=i*4,k=i*3
        bend(vtx,vertices[k],vertices[k+1],vertices[k+2],coords[j],coords[j+1],uv[2*i]/1.25,uv[2*i+1]/1.125,coords[j+2],coords[j+3],kind)
        xyz[k]=vtx.x;xyz[k+1]=vtx.y;xyz[k+2]=vtx.z
      }
      smoothNormals(n.array,xyz,index,faces,points)
      p.needsUpdate=n.needsUpdate=true
      geo.computeBoundingSphere()
    }
  }
}
export function dressBed({parts,layout,register,m}){
  const node=k=>parts.bed.getObjectByName('bed_'+k)
  const suite=node('Suite'),light=node('Light'),rug=node('Carpet')
  const port=node('SeaWindow'),glass=node('Bulb').material
  // 多层塔墙一同开孔时直接看见外景，不在孔内铺面。封闭展示件才带独立的玻璃面。
  if(port){
    // 玻璃局部 +X 向床尾，+Y 向上。用真实窗框法线的水平角和同一个海天着色器。
    const heading=Math.PI/2-.273
    const {uv,position}=port.geometry.attributes
    for(let i=0;i<uv.count;i++){
      const a=heading+Math.atan(position.getX(i)/.49)
      const h=(position.getY(i)+.018)/.88
      uv.setXY(i,.5+.565*a,.427+1.75*h)
    }
    uv.needsUpdate=true
    port.castShadow=port.receiveShadow=false;port.userData.keep=true
  }
  // 可读旧分区预览，防止老款夜景遮片在室内反射采样前遮住新海面。
  const chart=node('NightChart')
  if(chart){chart.userData.keep=true;chart.visible=false}
  // 把压影烘在单独的床单顶点上，贴着软枕和小鲸鱼轮廓，不增加悬空贴片。
  const sheet=node('FittedSheet')
  const pts=sheet.geometry.attributes.position
  const occlusion=new T.BufferAttribute(new Float32Array(pts.count*3),3)
  for(let i=0;i<pts.count;i++){
    const x=pts.getX(i),z=pts.getZ(i)
    let c=1
    for(const [a,b,w,h,strength] of [[-.514,.104,.221,.297,.67],[-.521,-.382,.151,.138,.73],
      [.365,-.381,.126,.055,.80],[.577,-.382,.116,.095,.85],[.703,.128,.163,.481,.44]]){
      c*=1-strength*bell(x-a,w)*bell(z-b,h)
    }
    occlusion.setXYZ(i,c,c**1.058,c**1.147)
  }
  sheet.geometry.setAttribute('color',occlusion)
  sheet.material=sheet.material.clone()
  sheet.material.vertexColors=true
  const press=upholstery('bed',[['bed',node('FeatherBed')],['pillow',node('HeadRest')]])
  const cover=folded(node('Quilt'),layout)
  glass.name='bedGlass';glass.emissive.setHex(0xffe1ad);glass.emissiveIntensity=1.68
  glass.color.setHex(0xffecd6)
  for(const name of ['Bulb','Diffuser'])node(name).castShadow=false
  // 舷窗着色器由海面建立，晚于床组装配。保留挂点，第一帧取实际海面和天气。
  if(m?.oak){
    const family={bed_Cherry:m.oak,bed_Rosewood:m.walnut,bed_Maple:m.honey,bed_StainedBlue:m.ink}
    suite.traverse(o=>{
      const finish=family[o.material?.name]
      if(finish)o.material=finish
    })
  }
  if(m?.glow)sprite(light,m.glow,0,-.129,.061,.61,.51,0xffaa42,.62)
  point(light,.115,-.178,.14,0xffb564,.58,1.47).name='readingLamp'
  if(m?.shadow){
    shade(suite,m.shadow,0,.002,.529,2.301,.769)
    shade(suite,m.shadow,-.11,.0021,.561,1.946,.411)
  }
  rug.traverse(o=>{if(o.isMesh)o.castShadow=false})
  const fibers=node('Loops').material
  fibers.bumpMap=fibers.map;fibers.bumpScale=.007
  if(fibers.map)fibers.map.anisotropy=4
  const cord=hangCord(parts.bed,suite)
  register(batch(light),'bedLight')
  register(cord,'bedLight')
  register(batch(suite),'bed')
  register(batch(rug),'floor')
  const move=({pose})=>{
    if(port&&m?.porthole&&port.material!==m.porthole){
      port.material=m.porthole
    }
    press(pose);cover(pose?.cover)
  }
  move({})
  return move
}
