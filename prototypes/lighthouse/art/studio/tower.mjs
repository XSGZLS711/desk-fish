// 塔室内侧。保留实际按钮、明信片夹点、球芯和各段遮挡面。
import * as T from 'three'
import {sprite} from '../kit.mjs'
import {point} from '../details.mjs'
import {openMail} from './mail.mjs'
export function attachTower({parts,m,layout,register},part,staticSet){
  const root=parts.tower
  const node=name=>part(root,'tower_'+name)
  const A=layout.window.angle*Math.PI/180
  const ends=[-A,A,...Array.from({length:12},(_,i)=>A+(i+1)*(Math.PI*2-2*A)/12)]
  function group(name,angle,roof=false,apex=false){
    const obj=node(name)
    register(staticSet(obj),'wall',{azimuth:angle,roof,apex})
  }
  root.traverse(o=>{
    if(!o.isMesh)return
    const mat=o.material
    if(mat.transparent){mat.depthWrite=false;o.userData.passThrough=true}
    if(/^tower_(Amber|WhiteLight)$/.test(mat.name))mat.name='starGlass'
  })
  const floor=staticSet(node('Floor'))
  for(const child of floor.children)if(child.isMesh)child.castShadow=false
  register(floor,'floor')
  for(let i=0;i<ends.length-1;i++){
    const angle=.5*(ends[i]+ends[i+1])-Math.PI
    const ix=String(i).padStart(2,'0')
    group('Wall'+ix,angle)
    group('Vault'+ix,angle,true)
  }
  group('Compass',0,true,true)
  group('Door',layout.door.angle*Math.PI/180)
  const lamp=node('Lantern')
  point(lamp,.046,-.126,.198,0xffab55,.82,1.61)
  sprite(lamp,m.glow,0,.002,.078,.638,.63,0xffa338,.781)
  group('Rack',.076)
  const star=node('StarLight')
  staticSet(node('PressCap'))
  const caseOfStar=node('LanternStar')
  sprite(caseOfStar,m.glow,0,.003,.102,.648,.648,0xffab43,.61)
  point(star,.032,.246,.156,0xffaa50,.81,1.411).name='starLamp'
  register(staticSet(star),'starLight')
  const core=node('OrbWorld')
  core.name='orbWorld'
  staticSet(core)
  register(staticSet(node('Orb')),'orb')
  for(let i=0;i<3;i++)register(staticSet(node('Card'+i)),'artwork')
  register(staticSet(openMail(part,root)),'artwork')
  group('Cabinet',(layout.cabinet.start+layout.cabinet.end)*Math.PI/360)
}
