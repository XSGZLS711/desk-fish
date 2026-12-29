// 灯塔里的两只耳朵、蝴蝶结和呆毛：上床探身时不戳进床尾的帘子，仰着睡时摊在枕头上，侧过去时压在下面的那只往后折平。
// 耳朵长什么样、跟着心情怎么动，和桌面挂件是同一份，在 apps/widget/test/desktop3d-ears.test.mjs 里查；拉绳在 touch.test.mjs 里查。
import test from 'node:test'
import assert from 'node:assert/strict'
import {surface,hit,distance} from '../motion/life/readproof/mesh.mjs'
import {reach} from './probe.mjs'
import {T,stage} from '../motion/studio/pillow/build/stage.mjs'
const mm=x=>(1000*x).toFixed(0)+' 毫米',named=(scene,pattern)=>scene.skins(pattern).map(m=>surface(m,m.name.replace(/^\d+__/,'')))

for(const [which,name] of [['enter','上床睡觉'],['view','抱着平板上床']])test(name+'，探身拉被子时头发、耳朵和呆毛都不戳进床尾的帘子，呆毛也不穿头箍',async()=>{
  const scene=await stage(which),head=named(scene,/^(03|07|13|15|16|17|18|27|42|43)__/),tuft=head.find(s=>/头顶卷发/.test(s.label)),band=head.filter(s=>/发带|蝴蝶结|鳍耳/.test(s.label)),curtain=[]
  scene.bed.traverse(o=>{if(o.isMesh&&/Suite/.test(o.name+o.parent?.name))curtain.push(surface(o,'帘子',true))})
  assert.ok(head.length===10&&tuft&&curtain.length,'有一块网格没找到')
  let nearest=Infinity,looked=0
  for(let t=6.7;t<8.3;t+=1/12){
    scene.to(t);scene.look();looked++
    for(const s of head)s.refresh()
    for(const s of head)for(const c of curtain)assert.equal(hit(s,c)?.count??0,0,`${t.toFixed(2)} 秒${s.label}戳进了帘子`)
    for(const s of band)assert.equal(hit(tuft,s)?.count??0,0,`${t.toFixed(2)} 秒呆毛穿过${s.label}`)
    nearest=Math.min(nearest,distance([tuft],curtain,null,.2).d)
  }
  console.log(name,'看了',looked,'格，呆毛离帘子最近',mm(nearest))
  // 她每次站的地方、朝的方向差一点，要留出余地。真的从帘子跟前过，不是离得老远。
  assert.ok(nearest>.02&&nearest<.15,mm(nearest))
})

test('仰着睡时靠床边的那只耳朵摊在枕头上，从屋里看过去，尖从头发底下露出来',async()=>{
  const scene=await stage('enter')
  scene.to(20);scene.look()
  // 平常看床的那个镜头在这里。眼前挡着的：枕头、头发、脸、头箍和蝴蝶结。
  const eye=new T.Vector3(.08,1.26,.07),[ear]=scene.skins(/^16__/),{position,plume}=ear.geometry.attributes
  const cover=[...named(scene,/^(03|07|09|13|18|27|43)__|^长发|^发辫/),...scene.cloth(/^bed_Pillow/).map(o=>surface(o,o.name))],p=new T.Vector3(),way=new T.Vector3()
  assert.ok(cover.length>8,'有一块网格没找到')
  ear.skeleton.update()
  let seen=0,all=0
  // 只看朝前的一面，耳根往外的那一大截，根上本来就在头发里。
  for(let i=0;i<position.count;i++)if(plume.getX(i)>.35&&plume.getW(i)){
    ear.getVertexPosition(i,p).applyMatrix4(ear.matrixWorld)
    way.subVectors(eye,p).normalize();all++
    // 贴着枕面的点往镜头这边挪两毫米再看，不让它自己躺着的那一层挡住。
    if(reach(cover,p.addScaledVector(way,.002),way)===Infinity)seen++
  }
  console.log('右耳露出来',seen,'/',all)
  assert.ok(all>200&&seen>.4*all,`右耳只露出来 ${seen} / ${all}`)
})
