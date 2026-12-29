// 站在屋里时，她的头和身子看着和桌面挂件里是一个比例。两边都用真的模型、真的镜头，把头顶、下巴、鞋底投到画面上量。
// 用户看过装好的两边以后说「挂件看起来还好，但是房间里的他看起来头身比有点奇怪」，在小样里挑了「头小半成」（2026-12-29）。
import test from 'node:test'
import assert from 'node:assert/strict'
import {T,glb,vertices} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {studioCamera}=await import('../camera.mjs')
const {deskView}=await import('@desk/desktop3d/view.mjs')
const person=()=>glb('docs/blender/tripo/standing/jiujiu-h35.glb')

// 画面上从头顶到下巴，是从下巴到鞋底的几成。发带、耳朵和呆毛不算。
function share(root,camera){
  const seen={top:-Infinity,chin:Infinity,sole:Infinity},p=new T.Vector3()
  root.updateMatrixWorld(true);camera.updateMatrixWorld(true)
  root.traverse(o=>{
    const part=/^(03|07|27)__/.test(o.name)?'top':/^09__/.test(o.name)?'chin':/鞋/.test(o.name)?'sole':null
    if(!part||!o.isSkinnedMesh)return
    const rest=o.geometry.attributes.position
    vertices(o,(v,_,i)=>{
      // 脸和脖子是一块，只要下巴那一片。
      if(part==='chin'&&rest.getZ(i)<.85)return
      const y=p.copy(v).project(camera).y
      seen[part]=part==='top'?Math.max(seen.top,y):Math.min(seen[part],y)
    })
  })
  return (seen.top-seen.chin)/(seen.chin-seen.sole)
}

test('站在屋里时，头和身子的比例看着和桌面挂件里一样',async()=>{
  const parts={}
  for(const name of ['neck','hair'])parts[name]=(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
  const actor=createMotion({model:await person(),parts,scene:new T.Scene(),layout,planWalk,floorY})
  let pose
  for(let i=0;i<30;i++)pose=actor.update({time:i/30,dt:1/30,target:null,cameraPosition:new T.Vector3(0,1,3)})
  const lens=new T.PerspectiveCamera(48,1,.025,160),photo=studioCamera(lens,[],[],new T.Group())
  photo.frame(1/30,960/640,pose)
  const room=share(actor.root,lens),desk=share((await person()).scene,deskView())
  assert.ok(Math.abs(room/desk-1)<.02,`房间里头是身子的 ${(100*room).toFixed(1)}%，挂件里是 ${(100*desk).toFixed(1)}%`)
})
