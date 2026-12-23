// 先画深度的那一遍。用假的引擎记下两遍各画了哪些、用的什么材质。显卡上画出来一不一样不在这里看。
import test from 'node:test'
import assert from 'node:assert/strict'
import './motion/alias.mjs'
const T=await import('three')
const {depthFirst}=await import('./depth-first.mjs')

function stage(things) {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),passes=[]
  scene.background=new T.Color(.1,.2,.3)
  for(const [name,o] of Object.entries(things)){o.name=name;scene.add(o)}
  const renderer={autoClear:true,setRenderTarget(){},render(){
    const drawn=new Map()
    scene.traverseVisible(o=>{if((o.isMesh||o.isSprite)&&o.layers.test(camera.layers)&&o.material.visible!==false)drawn.set(o.name,o.material)})
    passes.push({drawn,clears:renderer.autoClear,background:scene.background})
  }}
  return {scene,camera,passes,renderer,paint:depthFirst(renderer,scene,camera)}
}
const mesh=(material,Kind=T.Mesh)=>new Kind(new T.BoxGeometry(),material)
const stuff=options=>new T.MeshStandardMaterial(options)

test('只替实心的东西先画远近，透明的、有镂空的、藏起来的、自己会挪位置的都不替',()=>{
  const odd=mesh(stuff())
  odd.customDepthMaterial=new T.MeshDepthMaterial()
  const things={
    柜子:mesh(stuff()),双面的帘子:mesh(stuff({side:T.DoubleSide})),一排书:new T.InstancedMesh(new T.BoxGeometry(),stuff(),3),
    两种漆的盒子:mesh([stuff(),stuff()]),
    玻璃:mesh(stuff({transparent:true})),海:mesh(new T.ShaderMaterial()),光晕:new T.Sprite(new T.SpriteMaterial()),
    镂空的叶子:mesh(stuff({alphaTest:.5})),贴在墙上的影子:mesh(stuff({depthWrite:false})),一面透一面不透:mesh([stuff(),stuff({transparent:true})]),
    正反不一样的盒子:mesh([stuff(),stuff({side:T.DoubleSide})]),藏起来的材质:mesh(stuff({visible:false})),会让开的裙子:odd,
  }
  const {passes,paint,scene}=stage(things),was=Object.values(things).map(o=>o.material)
  paint()
  const [first,then]=passes
  assert.deepEqual([...first.drawn.keys()],['柜子','双面的帘子','一排书','两种漆的盒子'])
  for(const [name,m] of first.drawn){
    assert.equal(m.colorWrite,false)
    assert.ok(m.polygonOffset&&m.polygonOffsetFactor>0&&m.polygonOffsetUnits>0,'要往后推，不能往前')
    assert.equal(m.side,[things[name].material].flat()[0].side)
  }
  // 第二遍原样画，接着第一遍的深度，不清空。
  assert.deepEqual([...then.drawn.keys()],Object.keys(things).filter(name=>name!=='藏起来的材质'))
  assert.deepEqual([first.clears,then.clears,then.background],[true,false,null])
  assert.deepEqual(Object.values(things).map(o=>o.material),was)
  assert.equal(scene.background.r,.1)
})

test('骨骼带着走的借用原来的顶点着色器，只去掉上色；材质换过样子就重新借',()=>{
  const m=stuff({side:T.DoubleSide})
  m.onBeforeCompile=shader=>{shader.vertexShader+=' 让开凳子';shader.uniforms.stool=1}
  m.customProgramCacheKey=()=>'裙子'
  const {passes,paint}=stage({裙子:mesh(m,T.SkinnedMesh)})
  const borrowed=()=>{passes.length=0;paint();return passes[0].drawn.get('裙子')}
  const twin=borrowed(),shader={vertexShader:'原来的',fragmentShader:'上色',uniforms:{}}
  twin.onBeforeCompile(shader)
  assert.deepEqual([shader.vertexShader,shader.uniforms.stool],['原来的 让开凳子',1])
  assert.ok(!shader.fragmentShader.includes('上色'))
  assert.notEqual(twin.customProgramCacheKey(),m.customProgramCacheKey())
  assert.deepEqual([twin.side,twin.colorWrite],[T.DoubleSide,false])
  assert.equal(borrowed(),twin)
  m.needsUpdate=true
  assert.notEqual(borrowed(),twin)
})

test('只画相机看得到的图层，画到一半出错也把材质还回去',()=>{
  const near=mesh(stuff()),far=mesh(stuff()),{passes,paint,renderer,camera}=stage({近:near,远:far}),was=[near.material,far.material]
  far.layers.set(3);camera.layers.set(3)
  paint()
  assert.deepEqual(passes.map(p=>[...p.drawn.keys()]),[['远'],['远']])
  renderer.render=()=>{throw Error('显卡没了')}
  assert.throws(()=>paint(),/显卡没了/)
  assert.deepEqual([near.material,far.material],was)
  assert.ok(renderer.autoClear)
})
