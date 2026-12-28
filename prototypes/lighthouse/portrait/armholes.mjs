// 袖子和衣身、和胳膊接的地方都是敞着的，平时互相遮住，一动就看进去了。照敞着的那圈边接上一截。
// 袖窿：两手举到脖子后面，袖子跟着肩膀抬开一道，看进衣服里头去了：白衬衣、脖子，再往里是空的。补上一片同样的布，跟着衣身走。
// 胳膊：皮肤只做到袖口里面一点，袖口一歪就露出那圈毛边。往袖子里接长一截，跟着上臂走。
import {Vector3} from 'three'
// 袖窿中间往里收这么多，不顶着袖子。模型里的 1 是屋里的 20 厘米。
const DEEP=.04
// 胳膊接到离肩膀这么远，那一头收细到这么多，不碰袖子。
const REACH=.30,SLIM=.9,CLEAN=.65
const point=(at,i)=>new Vector3().fromBufferAttribute(at,i)
/** 敞着的那圈边，从 first 挑的点起绕一圈。same 是每个顶点和谁在同一处。 */
function rimOf({attributes:{position:at},index},first){
  // 折线两边同一点各有一个顶点，先照位置并成一个，剩下只挨着一个三角形的才是真的边。
  const seen=new Map(),same=Array.from({length:at.count},(_,i)=>{
    const key=[at.getX(i),at.getY(i),at.getZ(i)].map(v=>Math.round(v*2000)).join()
    if(!seen.has(key))seen.set(key,i)
    return seen.get(key)
  })
  const edges=new Map()
  for(let t=0;t<index.count;t+=3)for(let k=0;k<3;k++){
    const a=same[index.getX(t+k)],b=same[index.getX(t+(k+1)%3)]
    if(!edges.delete(b+','+a))edges.set(a+','+b,[a,b])
  }
  const after=new Map(edges.values()),rim=[first([...after.keys()])]
  while(after.get(rim.at(-1))!==rim[0])rim.push(after.get(rim.at(-1)))
  return {rim,same}
}
/** 添上一批顶点，颜色和跟着哪根骨头都照 from 里的抄。返回头一个新顶点的号。 */
function grow(geometry,from){
  const {count}=geometry.attributes.position
  for(const [key,old] of Object.entries(geometry.attributes)){
    const {array,itemSize}=old,grown=new array.constructor(array.length+from.length*itemSize)
    grown.set(array)
    from.forEach((i,k)=>{for(let c=0;c<itemSize;c++)grown[array.length+k*itemSize+c]=array[i*itemSize+c]})
    const next=old.clone()
    next.array=grown;next.count=grown.length/itemSize
    geometry.setAttribute(key,next)
  }
  return count
}
/** 在 createRig 以前调用。 */
export function closeArmholes(root){
  for(const name of ['33__左侧衣身','34__右侧衣身']){
    const {geometry}=root.getObjectByName(name),at=geometry.attributes.position,index=[...geometry.index.array]
    // 最靠外的那一点在袖窿上。
    const {rim}=rimOf(geometry,all=>all.reduce((a,b)=>Math.abs(at.getX(b))>Math.abs(at.getX(a))?b:a))
    // 补上的一圈边和正中一点。
    const side=Math.sign(at.getX(rim[0])),middle=rim.reduce((sum,i)=>sum.add(point(at,i)),new Vector3()).divideScalar(rim.length)
    middle.x-=side*DEEP
    const start=grow(geometry,[...rim,rim[0]]),center=start+rim.length,{position,normal}=geometry.attributes
    position.setXYZ(center,...middle)
    for(let i=start;i<=center;i++)normal.setXYZ(i,side,0,0)
    rim.forEach((_,k)=>index.push(start+(k+1)%rim.length,start+k,center))
    geometry.setIndex(index)
  }
  for(const [name,side] of [['31__左臂和手','L'],['30__右臂和手','R']]){
    const {geometry,skeleton}=root.getObjectByName(name),at=geometry.attributes.position,index=[...geometry.index.array]
    const [shoulder,elbow]=['UpperArm','Forearm'].map(bone=>new Vector3().setFromMatrixPosition(skeleton.boneInverses[skeleton.bones.findIndex(b=>b.name===bone+side)].clone().invert()))
    const along=elbow.sub(shoulder).normalize(),{rim,same}=rimOf(geometry,all=>all[0]),n=rim.length
    // 贴图上这片皮肤只有一种颜色，断口边上两圈却沾了红的。那两圈换成另一批顶点，连同接上去的，颜色都从 CLEAN 那儿取。
    const faces=Array.from({length:index.length/3},(_,t)=>index.slice(3*t,3*t+3)),touching=set=>faces.filter(face=>face.some(i=>set.has(same[i])))
    const near=new Set(touching(new Set(rim)).flat().map(i=>same[i])),stained=touching(near),copied=[...new Set(stained.flat())]
    const clean=same.find(i=>Math.abs(point(at,i).sub(shoulder).dot(along)-CLEAN)<.01)
    const start=grow(geometry,[...rim,...rim,...copied]),{position,normal,uv}=geometry.attributes,copy=new Map(copied.map((i,k)=>[i,start+2*n+k]))
    for(let i=start;i<uv.count;i++)uv.setXY(i,uv.getX(clean),uv.getY(clean))
    for(const face of stained)for(const i of face)index.push(copy.get(i))
    const kept=new Set(stained)
    index.splice(0,3*faces.length,...faces.filter(face=>!kept.has(face)).flat())
    // 断口上原来的法线朝哪的都有，一律朝外。
    const from=i=>{const p=point(at,i).sub(shoulder);return p.addScaledVector(along,-p.dot(along))}
    for(const [i,k] of copy)if(near.has(same[i]))normal.setXYZ(k,...from(i).normalize())
    rim.forEach((i,k)=>{
      const out=from(i),j=(k+1)%n
      position.setXYZ(start+n+k,...out.clone().multiplyScalar(SLIM).addScaledVector(along,REACH).add(shoulder))
      out.normalize()
      for(const ring of [start,start+n])normal.setXYZ(ring+k,...out)
      index.push(start+j,start+k,start+n+k,start+j,start+n+k,start+n+j)
    })
    geometry.setIndex(index)
  }
}
