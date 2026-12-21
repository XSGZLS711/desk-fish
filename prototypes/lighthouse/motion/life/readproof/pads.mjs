// 分开手掌、指尖、承坐面与丝带。座面是合批前的各片网格克隆，书签取合批前独立导出件的同名网格。
import {actor,book,go,V,mm,world,seats,glb,base,fmt,T} from './rig.mjs'
import {surface,hit,distance} from './mesh.mjs'
const bay=(await glb(new URL('studio/models/bay.glb',base))).scene
bay.updateMatrixWorld(true)
const ribbon=bay.getObjectByName('bay_Ribbon'),original=bay.getObjectByName('bay_Book')
const relative=original.matrixWorld.clone().invert().multiply(ribbon.matrixWorld)
const silk=surface(ribbon,'书签')
const floor=seats.filter(m=>/^bay_(SeatCloth0[34567]|DoubleWeave|Herringbone|Selvedge|Seam)/.test(m.name)).map(m=>surface(m,m.name,true))
const arms={L:[],R:[]},sleeves={L:null,R:null}
actor.root.traverseVisible(o=>{
 if(!o.isSkinnedMesh||!/^(30|31|35|38|19|21)__/.test(o.name))return
 const side=/^(31|35|19)/.test(o.name)?'L':'R'
 if(/^(19|21)/.test(o.name))sleeves[side]=surface(o,o.name)
 else arms[side].push(surface(o,o.name))
})
let i=0,pose
const d=(p,a,f)=>distance(p,a,f,.333)
const brief=ob=>ob.p?mm(ob.d)+'@'+ob.joint:'>333'
console.log('年龄秒 髋高mm 左右手至座垫的最近指尖/掌根、至丝带最小距离、丝带相交面数、与对应泡袖交界的上臂分组')
for(const t of process.argv.slice(2).map(Number)){
 while(i/60<=t+.00009)pose=go(i++/60,1/60,21.4)
 ribbon.matrixWorld.copy(book.matrixWorld).multiply(relative)
 silk.refresh()
 const out=[]
 for(const side of ['L','R']){
   const list=arms[side],s=sleeves[side]
   for(const a of [...list,s])a.refresh()
   const tips=d(list,floor,j=>j.includes('0'))
   const palm=d(list,floor,j=>j.startsWith('Hand'))
   const seam=hit(list[0],s)
   const count=list.reduce((x,a)=>x+(hit(a,silk)?.count??0),0)
   out.push(side,brief(tips),brief(palm),brief(d(list,[silk])),count,seam?[...seam.joints].join('/'):'-')
 }
 console.log(pose.age.toFixed(3),mm(world('Hips').y),...out)
}
