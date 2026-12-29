// 画她的时候，一个顶点最多交给显卡十六样数。多一样，那一块就整个画不出来，量位置的检查却一条都不会报。
// 用真的模型把她在屋里的每一块过一遍，数着色器要读几样。不开显卡，引擎自己要的那几样照它拼着色器的办法数。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')

test('她身上每一块，画的时候、投影子的时候，一个顶点带的数都不超过十六样，裙子的褶子也接上了',async()=>{
  const parts={}
  for(const name of ['neck','hair'])parts[name]=(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
  const actor=createMotion({model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts,scene:new T.Scene(),layout,floorY,planWalk}),rows=[]
  const kinds={MeshPhysicalMaterial:'physical',MeshStandardMaterial:'physical',MeshBasicMaterial:'basic',MeshDepthMaterial:'depth'}
  actor.root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const {attributes,morphAttributes}=mesh.geometry
    for(const m of [mesh.material,mesh.customDepthMaterial??[]].flat()){
      const {uniforms,vertexShader,fragmentShader}=T.ShaderLib[kinds[m.type]]??m,shader={uniforms:{...uniforms},vertexShader,fragmentShader}
      m.onBeforeCompile(shader)
      const reads=[...shader.vertexShader.matchAll(/\battribute\s+\w+\s+([^;]+);/g)].flatMap(([,names])=>names.split(',').map(name=>name.trim()))
      // 位置、朝向、贴图上的位置不管用不用都占着，骨头占两样。会变形的还要认顶点是第几个，这个号也占一样。
      reads.push('position','normal','uv','skinIndex','skinWeight',...m.vertexColors?['color']:[],...morphAttributes.position?['gl_VertexID']:[])
      assert.equal(new Set(reads).size,reads.length,mesh.name+' 有一样读了两遍')
      assert.ok(reads.length<=16,`${mesh.name} 的${m.type}要读 ${reads.length} 样：${reads.join(' ')}`)
      rows.push({mesh,m,reads})
    }
    // 记在顶点上的褶子没有读进来，坐下时裙子就不会弯。
    if(attributes.gownAt)assert.ok(rows.some(row=>row.mesh===mesh&&row.m===mesh.material&&row.reads.includes('gownAt')),mesh.name+' 没有接上裙子的网')
  })
  const most=rows.reduce((a,b)=>b.reads.length>a.reads.length?b:a)
  console.log('一共',rows.length,'块，带得最多的是',most.mesh.name,most.reads.length,'样')
  for(const what of ['strand','gownAt'])assert.ok(rows.some(({reads})=>reads.includes(what)),what+' 没有哪一块在读')
})
