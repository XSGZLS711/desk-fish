// 她头发上的反光、鼓和缝，和两边共用的颜料。搭几块小网格来查，不读模型，没有私有素材也能跑。显卡上画出来什么样不在这里看。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const T=await import('three')
const {shadeActor}=await import('./finish.mjs')
const {paint}=await import('../living-light.mjs')
const {carve}=await import('../portrait/relief.mjs')
const {plait}=await import('../portrait/hair/plait.mjs')
const {comb}=await import('@desk/desktop3d/comb.mjs')
const paints=await import('@desk/desktop3d/paint.mjs')
const {lightDesk}=await import('@desk/desktop3d/lighting.mjs')
const {physical}=T.ShaderLib
const compile=material=>{
  const shader={uniforms:{},vertexShader:physical.vertexShader,fragmentShader:physical.fragmentShader}
  material.onBeforeCompile(shader)
  return shader
}
const times=(text,part)=>text.split(part).length-1

test('头发的反光由每盏灯照出来，头转到哪都跟着，发丝只量在头发上',()=>{
  const root=new T.Group(),bones={Head:new T.Bone(),Hair:new T.Bone()},wear=name=>{
    const mesh=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshPhysicalMaterial({name}))
    mesh.name=name;root.add(mesh)
    return mesh
  }
  root.scale.setScalar(.2)
  root.add(bones.Head,bones.Hair)
  bones.Head.position.set(0,.39,.555)
  const hair=wear('夜蓝 · 长发'),shoe=wear('漆皮 · 蓝紫'),follow=shadeActor({root,bones}),lit=compile(hair.material),{headCenter}=lit.uniforms
  // 引擎自己的灯光循环还在，只换掉每盏灯照到头发上那一步，换在引擎定下来以后才算数。
  assert.equal(times(lit.fragmentShader,'#include <lights_fragment_begin>'),1)
  assert.equal(times(lit.fragmentShader,'#define RE_Direct '),1)
  assert.ok(lit.fragmentShader.indexOf('#include <lights_physical_pars_fragment>')<lit.fragmentShader.indexOf('#define RE_Direct strandLight'))
  assert.equal(times(compile(shoe.material).fragmentShader,'strandLight'),0)
  assert.ok(hair.geometry.attributes.strand&&!shoe.geometry.attributes.strand)
  const at=()=>{root.updateMatrixWorld(true);follow();return headCenter.value.clone().sub(bones.Head.getWorldPosition(new T.Vector3()))}
  // 头的正中在头骨上方二十来厘米。
  const was=at()
  assert.ok(was.y>.15&&was.length()<.25)
  bones.Head.rotation.set(.3,1.2,-.4)
  assert.ok(at().distanceTo(was.applyQuaternion(bones.Head.quaternion))<1e-9)
})

test('屋里和桌面挂件的头发、鳍耳、鞋是同一份颜料，括号配得上。画死的光点只留在桌面上',()=>{
  const desk=new T.Group(),scene=new T.Scene(),stuff={hair:['夜蓝渐变 · 发丝','tress'],fin:['鳍耳 · 水色','fin'],shoe:['漆皮 · 蓝紫','shoe']},worn={}
  for(const kind in stuff)desk.add(worn[kind]=Object.assign(new T.SkinnedMesh(undefined,new T.MeshPhysicalMaterial({name:stuff[kind][0]})),{name:kind}))
  scene.add(desk)
  lightDesk({shadowMap:{},setOpaqueSort(){}},scene,desk)
  for(const kind in stuff){
    const here={uniforms:{},vertexShader:'',fragmentShader:physical.fragmentShader},dye=paints[stuff[kind][1]]
    paint(here,kind)
    const [,name]=dye.match(/vec3 (tressDye|paint\w+)\(/)
    for(const text of [here.fragmentShader,compile(worn[kind].material).fragmentShader]){
      assert.ok(text.includes(dye),kind+' 用的不是同一份颜料')
      assert.ok(times(text,name+'(')>1,name+' 没有用上')
      for(const [a,b] of ['()','{}'])assert.equal(times(text,a),times(text,b),kind)
    }
    assert.ok(times(here.fragmentShader,'finDots(')<2&&!here.fragmentShader.includes('paintHair'))
  }
})

test('一绺一绺的鼓和缝从网格上量得出来，法线往两边多拧一点',()=>{
  // 一片起伏的布，每半格一道鼓，鼓起来的地方 z 高。
  const wave=.02,step=Math.PI*2/.5,wavy=()=>{
    const sheet=new T.PlaneGeometry(2,1,40,20),{position,normal}=sheet.attributes
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),up=new T.Vector3(wave*step*Math.sin(step*x),0,1).normalize()
      position.setZ(i,wave*Math.cos(step*x));normal.setXYZ(i,up.x,up.y,up.z)
    }
    return sheet
  }
  const sheet=wavy(),{position,normal:before}=sheet.attributes
  carve(sheet)
  const {cleft,normal:after}=sheet.attributes
  let steeper=0,slopes=0
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),phase=Math.cos(step*x)
    // 布边上缺一半邻居，不算。
    if(Math.abs(x)>.7||Math.abs(position.getY(i))>.3)continue
    if(phase>.95)assert.ok(cleft.getX(i)<-.3,'鼓的地方 '+cleft.getX(i))
    if(phase<-.95)assert.ok(cleft.getX(i)>.3,'缝里 '+cleft.getX(i))
    assert.ok(Math.abs(Math.hypot(after.getX(i),after.getY(i),after.getZ(i))-1)<1e-5)
    if(Math.abs(phase)<.35){slopes++;steeper+=after.getX(i)/before.getX(i)>1.1}
  }
  assert.ok(slopes>20&&steeper===slopes,`${steeper}/${slopes}`)
  // 原来的眉毛抹平以后，头发上贴着些碎片，自己量不准。照补它的那几个顶点来，补它的也是抹平过的，照样接得上。
  const torn=wavy(),n=position.count,crest=10*41+20,all=torn.attributes
  torn.setAttribute('position',new T.Float32BufferAttribute([...all.position.array,0,.04,.05,.04,-.04,.05,-.04,-.04,.05],3))
  torn.setAttribute('normal',new T.Float32BufferAttribute([...all.normal.array,0,0,1,0,0,1,0,0,1],3))
  torn.setIndex([...torn.index.array,n,n+2,n+1])
  torn.userData.filled=new Map([[n,[[n+1,.6],[crest,.4]]],[n+1,[[n+2,.6],[crest,.4]]],[n+2,[[n+1,.6],[crest,.4]]]])
  carve(torn)
  for(let i=n;i<n+3;i++)assert.ok(Math.abs(torn.attributes.cleft.getX(i)-torn.attributes.cleft.getX(crest))<.02,'碎片上 '+torn.attributes.cleft.getX(i))
  const flat=new T.PlaneGeometry(1,1,20,20)
  carve(flat)
  assert.ok(flat.attributes.cleft.array.every(v=>Math.abs(v)<1e-6)&&flat.attributes.normal.array.every((v,i)=>Math.abs(v-(i%3===2))<1e-6))
})

test('脑后的细辫一股一股分得清：发丝顺着每一股走，朝外的正中鼓，两边是缝',()=>{
  // 两股在后脑勺上绕着走的软绳，一圈多少个点、一共几圈都不一样，两块并在一起，和模型里的排法一样。
  const ropes=[[0,40,14],[Math.PI,31,10]].map(([phase,rows,round])=>{
    const middle=new T.CatmullRomCurve3(Array.from({length:12},(_,k)=>{
      const a=1.5-k/11*1.4,turn=phase+k,r=1.32+.03*Math.sin(2*turn)
      return new T.Vector3(r*Math.sin(a),1.8+.07*Math.sin(turn),.32-r*Math.cos(a))
    }))
    return {middle,rows,round,tube:new T.TubeGeometry(middle,rows,.06,round)}
  }),[a,b]=ropes.map(({tube})=>tube),braid=new T.BufferGeometry(),first=[0,a.attributes.position.count]
  for(const name of ['position','normal'])braid.setAttribute(name,new T.Float32BufferAttribute([...a.attributes[name].array,...b.attributes[name].array],3))
  // 点一圈一圈地排，每一圈头一个三角面跨到下一圈。
  braid.setIndex(ropes.flatMap(({rows,round},k)=>Array.from({length:rows*round},(_,q)=>{const i=first[k]+(q/round|0)*(round+1)+q%round;return [i,i+round+1,i+1,i+1,i+round+1,i+round+2]}).flat()))
  plait(braid);carve(braid);comb(braid)
  const {position,lockAt,strand,cleft}=braid.attributes,at=new T.Vector3(),way=new T.Vector3()
  ropes.forEach(({middle,rows,round},k)=>{
    for(let row=2;row<rows-1;row++)for(let q=0;q<=round;q++){
      const i=first[k]+row*(round+1)+q,core=middle.getPointAt(row/rows),out=core.clone().sub(new T.Vector3(0,1.38,.32)).normalize()
      assert.equal(lockAt.getX(i),k+1)
      assert.ok(Math.abs(lockAt.getY(i)-row/rows)<.001)
      assert.ok(way.fromBufferAttribute(strand,i).dot(middle.getTangentAt(row/rows))>.9,`第 ${k} 股第 ${row} 圈走歪了`)
      const up=at.fromBufferAttribute(position,i).sub(core).normalize().dot(out)
      if(up>.97)assert.ok(cleft.getX(i)<-.3,'朝外的正中 '+cleft.getX(i))
      if(Math.abs(up)<.2)assert.ok(cleft.getX(i)>.4,'两边 '+cleft.getX(i))
    }
  })
})

test('一片头发的边上朝向突然换了，反光也是慢慢过渡，不断成一块方的',()=>{
  // 一张平的，左边下半截有 wide 列朝旁边歪着，上下挨着的两排差六十多度。最边上两列挤在一起，中间全是碎的窄条，和模型上一样。
  const edgeOf=wide=>{
    const sheet=new T.PlaneGeometry(2,1,40,20),{position,normal}=sheet.attributes
    for(let row=0;row<=20;row++){
      position.setX(row*41+1,position.getX(row*41)+.002)
      for(let col=0;row>10&&col<wide;col++)normal.setXYZ(row*41+col,.9,0,.436)
    }
    carve(sheet)
    const edge=Array.from({length:21},(_,row)=>new T.Vector3().fromBufferAttribute(sheet.attributes.normal,row*41))
    const jumps=edge.slice(1).map((now,row)=>now.angleTo(edge[row])*180/Math.PI)
    assert.ok(Math.max(...jumps)<8,jumps.map(Math.round).join(' '))
    return edge[20].angleTo(edge[0])
  }
  // 一大块都歪着，边上也跟着歪，只是过渡放缓了。只有最边上歪，那是没量准，照里面的来。
  assert.ok(edgeOf(16)>.9)
  assert.ok(edgeOf(2)<.3)
})
