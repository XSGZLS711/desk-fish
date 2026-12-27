// 从同站手动复选重新落座，及已改变主意转去第三处的反例。相机、命中测试由整屋另测。
// 用被测角色真实骨骼、原时间步和纸笔，主入口只模拟重选命令、手动保持与返回的一次性交接。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../../motion/model-test.mjs'
import {layout} from '../../layout.mjs'
import {floorY,planWalk} from '../../navigation.mjs'
const {createMotion}=await import('../../motion/index.mjs')
const stops={bed:2.36,window:2.39,desk:2.54}
const other={x:.1,z:.07}
const transitions=[
 ['window',7.5,7.8],['window',18.65,19.35],['bed',11,11.23],['desk',9.81,10.1],
 // 手已经松开一半才改主意。床上躺到一半的倒着坐起来，躺稳了的先醒一醒，两种都试。
 ['window',7.5,13.05],['bed',11,18.4],['bed',14,23.7],['desk',9.81,16.42],
 ['window',7.5,13.05,13.16],['bed',11,11.2,17.5],['desk',9.81,10.1,13.3],
 ['window',7.5,14.3,null,true],['bed',11,21.8,null,true],['desk',9.81,17.6,null,true],
 ['window',.58,.72,null,true],['bed',.72,.96,null,true],['desk',.92,1.08,null,true]
]
for(const [i,[site,cut,again,third,normal]] of transitions.entries()){
 if(process.env.ONLY&&!process.env.ONLY.split(',').includes(String(i)))continue
 test([site,cut,again,third?'改第三站':normal?'正常寻路':'就地重新坐下'].join(' '),async()=>{
   const spot=layout.spots[site],model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
   const scene=new T.Scene()
   const actor=createMotion({model,layout:{...layout,start:spot},scene,floorY,planWalk})
   const bones=['Hips','Head','FootL','FootR','HandL','HandR','HairEnd','Index03R'].map(k=>actor.root.getObjectByName(k))
   const pen=scene.getObjectByName('星星铅笔'),dock=pen.position.clone()
   const style={bed:'sleepy',window:'curious',desk:'daily'}[site]
   const gesture=(at,resume=false)=>({at,resume,name:site,hold:site!=='desk',variant:resume?'rain':'read'})
   let g=gesture(0),w,joined=0,seated=false,reset=false,previous,peak=0,angle=0,distance=0,maxSlip=0
   const hz=Number(process.env.HZ??60)
   for(let tick=0;tick<52*hz;tick++){
     const t=tick/hz
     if(t>=cut&&!joined)g.until=cut
     if(joined&&t-g.at>10.35)g.until??=t
     const command=third&&t>=third?other:t<cut||t>=again&&!reset?spot:reset?other:null
     const reenter=t>=again&&!joined&&command===spot?site:null
     w=actor.update({time:t,target:command,gesture:t>=g.until+.42?null:g,reenter,style})
     if(t<cut)continue
     const pos=bones.map(b=>b.getWorldPosition(new T.Vector3())),q=bones[0].getWorldQuaternion(new T.Quaternion())
     if(previous&&(!joined||t<joined+1.3)){
       const deltas=pos.map((p,j)=>p.distanceTo(previous.pos[j]))
       angle=Math.max(angle,q.angleTo(previous.q))
       peak=Math.max(peak,...deltas)
       if(t>=again&&w.seated===false&&Math.min(pos[2].y,pos[3].y)<.103)maxSlip=Math.max(maxSlip,Math.min(deltas[2],deltas[3]))
     }
     previous={pos,q}
     if(w.reenter){
       assert.equal(w.reenter.site,site)
       assert.equal(w.reenter.offset,stops[site])
       assert.ok(!normal&&!third&&!joined&&reenter===site)
       assert.equal(w.seated,false)
       assert.equal(w.returning,false,'可以重新坐下时不再算在起身')
       assert.ok(!w.cover?.weight&&!w.book?.turn)
       if(site==='window')assert.ok(w.book.position.distanceTo(new T.Vector3(...layout.contact.book.hinge))<1e-5)
       assert.ok(pen.position.distanceTo(dock)<1e-5)
       joined=t
       g=gesture(t-w.reenter.offset,true)
     }
     if(joined&&!reset){
       if(w.seated&&t>joined+1)seated=true
       if(t>=g.until)reset=true
       if(t<joined+1.1)distance=Math.max(distance,Math.hypot(pos[0].x-spot.x,pos[0].z-spot.z))
     }
     if(t>again+.5&&!w.busy&&!w.moving)break
   }
   actor.dispose()
   assert.equal(!!joined,!normal&&!third)
   if(joined)assert.ok(seated&&reset&&distance>.37,'需在原地重新落座，并可再次离开')
   const expected=normal?spot:other
   assert.ok(Math.hypot(w.x-expected.x,w.z-expected.z)<.002)
   assert.ok(peak*hz<3.5&&angle*hz<5.1&&maxSlip<.0015,JSON.stringify({peak,angle,maxSlip}))
   console.log(i,site,joined.toFixed(3),'s 交接，关节峰速',(peak*hz).toFixed(3),'m/s，最大髋角差',(angle*180/Math.PI).toFixed(2),'°，最稳脚单帧移动',(maxSlip*1000).toFixed(3),'mm')
 })
}
