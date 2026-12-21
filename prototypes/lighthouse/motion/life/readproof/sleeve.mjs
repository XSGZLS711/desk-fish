// 同侧泡袖与肩肘皮肤，按三角形边面相交与双向最近顶点记录。最近距离为顶点到对方三角面的上界。
import {actor,go,mm,fmt,wrist} from './rig.mjs'
import {surface,hit,distance} from './mesh.mjs'
const list={}
actor.root.traverseVisible(m=>{if(m.isSkinnedMesh&&/^(19|21|30|31)/.test(m.name))list[m.name.slice(0,2)]=surface(m,m.name)})
let i=0
for(const mark of process.argv.slice(2).map(Number)){
 while(i/60<=mark+.00009)go(i++/60,1/60,21.4)
 const a=list['30'],b=list['21']
 a.refresh();b.refresh()
 const h=hit(a,b)
 const d1=distance([a],[b]),d2=distance([b],[a])
 const near=d1.d<d2.d?d1:d2
 console.log(((i-1)/60).toFixed(3),h?.count??0,h?[...h.joints].join('/'):'无交',mm(near.d),fmt(near.p),fmt(near.q),fmt(wrist('R').e))
}
