// 头皮。她的脑袋是空的，头发和脸只是一层壳：右边的鬓角一拨到耳后，从太阳穴的缝里就看穿到窗外的海了。
// 贴着这层壳的里面垫一层，跟着头走，颜色是头发底下最暗的那一档，两眼背后是皮肤的颜色。
import * as T from 'three'
const {PI,acos,atan2,max,min,round}=Math
// 从头里面这一点往四面八方量，到壳有多远。单位是模型里的 1。
const CENTER=new T.Vector3(0,1.05,-.32)
const AROUND=48,DOWN=26
// 垫在壳里面多深。脸会鼓腮、眨眼，两侧还往里收过，要多让一点。
const HAIR=.045,FACE=.10
// 脖子那边是敞开的，往下不超过这么多。
const OPEN=.62
// 耳朵往下的后半边，头发拢起来、躺下时会一直贴到脖子上。垫到比中心低这么多就收平，不然会从头发里顶出来。
const FLOOR=.30
export function addScalp(rig){
  const shell=[]
  rig.root.traverse(o=>{if(o.isSkinnedMesh&&/^(03|07|09|27)__|^长发$|脸颊$/.test(o.name))shell.push(o)})
  const reach=new Float32Array(AROUND*(DOWN+1)).fill(Infinity)
  const cell=(i,j)=>(i+AROUND)%AROUND+AROUND*max(0,min(DOWN,j))
  const v=new T.Vector3(),d=new T.Vector3(),toHead=new T.Matrix4()
  for(const {name,geometry,skeleton,bindMatrix} of shell){
    const at=geometry.attributes.position,depth=/^09__|脸颊$/.test(name)?FACE:HAIR
    // 右边的鬓角有两个位置，垂着的和拨到耳后的，都不能戳穿。
    const aside=name.startsWith('07__')?geometry.morphAttributes.position[0]:null
    toHead.multiplyMatrices(skeleton.boneInverses[skeleton.bones.indexOf(rig.bones.Head)],bindMatrix)
    for(const swept of aside?[null,aside]:[null])for(let i=0;i<at.count;i++){
      v.fromBufferAttribute(at,i)
      if(swept)v.add(d.fromBufferAttribute(swept,i))
      v.applyMatrix4(toHead).sub(CENTER)
      const far=v.length(),k=cell(round(atan2(v.z,-v.x)/(2*PI)*AROUND),round(acos(v.y/far)/PI*DOWN))
      reach[k]=min(reach[k],far-depth)
    }
  }
  const pass=f=>{
    const old=reach.slice()
    for(let j=0;j<=DOWN;j++)for(let i=0;i<AROUND;i++)
      reach[cell(i,j)]=f([[0,0],[1,0],[-1,0],[0,1],[0,-1]].map(([a,b])=>old[cell(i+a,j+b)]))
  }
  // 没量到的方向照旁边的补，再往里收到附近最浅的，抹匀。
  while(reach.includes(Infinity))pass(near=>near[0]<Infinity?near[0]:min(...near))
  pass(near=>min(...near))
  for(let n=0;n<3;n++)pass(near=>near.reduce((a,b)=>a+b)/near.length)
  const {skeleton,bindMatrix,parent}=shell[0],head=skeleton.bones.indexOf(rig.bones.Head)
  const lining=new T.SphereGeometry(1,AROUND,DOWN),p=lining.attributes.position
  toHead.multiplyMatrices(skeleton.boneInverses[head],bindMatrix).invert()
  for(let k=0;k<p.count;k++){
    v.fromBufferAttribute(p,k)
    const most=T.MathUtils.lerp(9,OPEN,T.MathUtils.smoothstep(-v.y,.45,.8))
    const flat=v.y<0?(FLOOR+1.2*T.MathUtils.smoothstep(v.z,-.1,.35))/-v.y:9
    v.multiplyScalar(min(most,flat,reach[cell(k%(AROUND+1),Math.floor(k/(AROUND+1)))])).add(CENTER).applyMatrix4(toHead)
    p.setXYZ(k,v.x,v.y,v.z)
  }
  lining.setAttribute('skinIndex',new T.BufferAttribute(new Uint16Array(p.count*4).map((_,i)=>i%4?0:head),4))
  lining.setAttribute('skinWeight',new T.BufferAttribute(new Float32Array(p.count*4).map((_,i)=>i%4?0:1),4))
  // 两眼背后的那一片画成皮肤。眼角和眼皮之间有一道细缝，眯眼时露得出来，露出来的不能是头发的深色。额头和两鬓还是头发底下的暗色。
  const {smoothstep}=T.MathUtils,skin=new Float32Array(p.count*3)
  for(let k=0;k<p.count;k++){
    const x=Math.abs(p.getX(k)),y=p.getY(k),z=p.getZ(k)
    skin.fill(smoothstep(z,.7,.85)*(1-smoothstep(x,.45,.7))*(1-smoothstep(y,.85,1.02)),3*k,3*k+3)
  }
  lining.setAttribute('color',new T.BufferAttribute(skin,3))
  const material=new T.MeshBasicMaterial({name:'头皮',vertexColors:true})
  // 颜色在 living-light.mjs，顶点上的数是有几成算皮肤。
  material.customProgramCacheKey=()=>'scalp-lining'
  const scalp=new T.SkinnedMesh(lining,material)
  scalp.name='头皮'
  scalp.bind(skeleton,bindMatrix)
  scalp.frustumCulled=false
  scalp.renderOrder=.5
  parent.add(scalp)
}
