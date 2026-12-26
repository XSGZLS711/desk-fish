// 她身上的描边，和两边共用的颜料。搭几块小网格来查，不读模型，没有私有素材也能跑。显卡上画出来什么样不在这里看。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const T=await import('three')
const {outline}=await import('../portrait/outline.mjs')
const {paint}=await import('../living-light.mjs')
const paints=await import('@desk/desktop3d/paint.mjs')
const {lightDesk}=await import('@desk/desktop3d/lighting.mjs')

// 名字，材质，是哪一样。和真的一样，每样的材质用 studio- 开头的名字认。
function wear(name,stuff,kind){
  const material=new T.MeshStandardMaterial({name:stuff}),mesh=new T.SkinnedMesh(new T.BoxGeometry(),material)
  material.customProgramCacheKey=()=>'studio-'+kind
  mesh.name=name
  mesh.bind(new T.Skeleton([new T.Bone()]),new T.Matrix4())
  return mesh
}
const compile=(material,{uniforms,vertexShader,fragmentShader})=>{
  const shader={uniforms:{...uniforms},vertexShader,fragmentShader}
  material.onBeforeCompile(shader)
  return shader
}

test('只描编了号的大件、头发和脑后的蝴蝶结。线挂在原来那块底下，一起藏起来，一起变形',()=>{
  const root=new T.Group(),drawn=[['02__百褶裙','缎面','woven'],['31__左臂和手','暖瓷','skin'],['长发','夜蓝 · 长发','hair'],['散开·长发','夜蓝 · 散开','hair'],['脑后蝴蝶结','缎面','woven']].map(a=>wear(...a))
  const plain=[['09__脸和颈部','','face'],['36__左眼','','iris'],['头皮','头皮','lining'],['腰带_·_海螺纹','银边','trinket']].map(a=>wear(...a))
  drawn[1].morphTargetInfluences=[0]
  drawn[3].visible=false
  root.add(...drawn,...plain)
  outline(root)
  for(const mesh of plain)assert.equal(mesh.children.length,0,mesh.name)
  for(const mesh of drawn){
    const [edge,...rest]=mesh.children
    assert.ok(edge&&!rest.length,mesh.name)
    assert.ok(edge.geometry===mesh.geometry&&edge.skeleton===mesh.skeleton&&edge.userData.outline)
    assert.equal(edge.material.side,T.BackSide)
    // 程序按名字缓存，和原来那块重名就会用错。
    assert.notEqual(edge.material.customProgramCacheKey(),mesh.material.customProgramCacheKey())
    const {uniforms,vertexShader}=compile(edge.material,T.ShaderLib.physical)
    assert.ok(uniforms.stroke.value>.001&&uniforms.stroke.value<.004&&vertexShader.includes('vec2(projectionMatrix[0][0]'))
  }
  drawn[1].morphTargetInfluences[0]=.7
  assert.equal(drawn[1].children[0].morphTargetInfluences[0],.7)
  // 手指挨在一起时颜色一样，全靠线分开，要比裙子上的细、颜色浅。
  const [skirt,arm]=drawn.map(mesh=>compile(mesh.children[0].material,T.ShaderLib.physical).uniforms)
  assert.ok(arm.stroke.value<skirt.stroke.value&&arm.ink.value.r>skirt.ink.value.r)
})

test('屋里和桌面挂件画头发、鳍耳、鞋用的是同一段颜料，括号配得上',()=>{
  const desk=new T.Group(),scene=new T.Scene(),stuff={hair:'夜蓝渐变 · 发丝',fin:'鳍耳 · 水色',shoe:'漆皮 · 蓝紫'},worn={}
  for(const kind in stuff)desk.add(worn[kind]=Object.assign(new T.SkinnedMesh(undefined,new T.MeshPhysicalMaterial({name:stuff[kind]})),{name:kind}))
  scene.add(desk)
  lightDesk({shadowMap:{},setOpaqueSort(){}},scene,desk)
  for(const kind in stuff){
    const here={uniforms:{},vertexShader:'',fragmentShader:T.ShaderLib.physical.fragmentShader}
    paint(here,kind)
    for(const text of [here.fragmentShader,compile(worn[kind].material,T.ShaderLib.physical).fragmentShader]){
      assert.ok(text.includes(paints[kind]),kind+' 用的不是同一套颜料')
      const name=paints[kind].match(/vec3 (paint\w+)\(/)[1]
      assert.ok(text.split(name+'(').length>2,name+' 没有用上')
      for(const [a,b] of ['()','{}'])assert.equal(text.split(a).length,text.split(b).length,kind)
    }
  }
})
