// 衣身两边的袖窿是敞着的，平时给泡袖遮住。两手举到脖子后面，袖子跟着肩膀抬开一道，就看进衣服里头去了：白衬衣、脖子，再往里是空的。
// 照袖窿的边补上一片同样的布，跟着衣身走。
import {Vector3} from 'three'
// 中间往里收这么多，不顶着袖子。模型里的 1 是屋里的 20 厘米。
const DEEP=.04
/** 在 createRig 以前调用。 */
export function closeArmholes(root){
  for(const name of ['33__左侧衣身','34__右侧衣身']){
    const {geometry}=root.getObjectByName(name),{position:at}=geometry.attributes,index=[...geometry.index.array]
    // 折线两边同一点各有一个顶点，先照位置并成一个，剩下只挨着一个三角形的才是真的边。
    const first=new Map(),same=Array.from({length:at.count},(_,i)=>{
      const key=[at.getX(i),at.getY(i),at.getZ(i)].map(v=>Math.round(v*2000)).join()
      if(!first.has(key))first.set(key,i)
      return first.get(key)
    })
    const edges=new Map()
    for(let t=0;t<index.length;t+=3)for(let k=0;k<3;k++){
      const a=same[index[t+k]],b=same[index[t+(k+1)%3]]
      if(!edges.delete(b+','+a))edges.set(a+','+b,[a,b])
    }
    // 最靠外的那一点在袖窿上，从它起绕一圈。
    const after=new Map(edges.values()),rim=[[...after.keys()].reduce((a,b)=>Math.abs(at.getX(b))>Math.abs(at.getX(a))?b:a)]
    while(after.get(rim.at(-1))!==rim[0])rim.push(after.get(rim.at(-1)))
    // 补上的一圈边和正中一点，颜色和跟着哪根骨头都照边上的抄。
    const side=Math.sign(at.getX(rim[0])),middle=rim.reduce((sum,i)=>sum.add(new Vector3().fromBufferAttribute(at,i)),new Vector3()).divideScalar(rim.length)
    middle.x-=side*DEEP
    const from=[...rim,rim[0]],center=at.count+rim.length
    for(const [key,old] of Object.entries(geometry.attributes)){
      const {array,itemSize}=old,grown=new array.constructor(array.length+from.length*itemSize)
      grown.set(array)
      from.forEach((i,k)=>{for(let c=0;c<itemSize;c++)grown[array.length+k*itemSize+c]=array[i*itemSize+c]})
      const next=old.clone()
      next.array=grown;next.count=grown.length/itemSize
      geometry.setAttribute(key,next)
    }
    const {position,normal}=geometry.attributes
    position.setXYZ(center,...middle)
    for(let k=0;k<from.length;k++)normal.setXYZ(at.count+k,side,0,0)
    rim.forEach((_,k)=>index.push(at.count+(k+1)%rim.length,at.count+k,center))
    geometry.setIndex(index)
  }
}
