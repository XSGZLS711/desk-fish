// 用整屋离线入口按真实调度改变目标。在窗边结束动作前确认书回位，离座站稳后不能突然下蹲。
// 实际菜单和点击都调用 action；测试直接传逻辑目标，命中区与鼠标坐标交给整屋验证。
import {start as live} from '../../../main.mjs'
export async function start(assets){
 const out=document.createElement('pre'),log=[]
 const ok=(condition,what)=>{if(!condition)throw Error(what)}
 try{
   await live(assets)
   const s=globalThis.__studio
   s.renderer.setDrawingBufferSize(480,300,1)
   s.step(0)
   const book=s.scene.getObjectByName('bay_Book'),p0=book.position.clone(),q0=book.quaternion.clone()
   const hips=s.actor.root.getObjectByName('Hips'),pos=new s.THREE.Vector3()
   const cases=[
    ['翻页去画桌',18.65,'desk',60],
    ['托起时去床',7.225,'bed',25],
    ['回翻时去门',31.36,'plush',30],
    ['坐下改地面',3.57,'floor',25],
    ['自动离窗',21.4,'auto',30],
    ['起身又点窗',18.65,'desk',60,true],
   ]
   for(const [name,stop,want,hz,reclick] of cases){
     const startTime=s.read().time
     s.action('window',null,want==='auto')
     let i=0
     while((s.read().gesture?.name!=='window'||s.read().gesture?.at<startTime)&&i++<105)s.advance(.34,hz)
     const epoch=s.read().gesture?.at
     ok(epoch>=startTime&&s.read().gesture?.name==='window',name+'去程未到')
     s.advance(stop+epoch-s.read().time,hz)
     const turn=s.read().pose.book?.turn
     if(want!=='auto')s.action(want,want==='floor'?{x:.23,z:.21}:null)
     let low=9,high=0,j=0,returned=0,at=0,last=0,again=false,bookGap=9
     while(j++<380){
       s.advance(2/hz,hz)
       const {pose,time}=s.read()
       if(pose.returning&&!returned)returned=time-epoch
       if(!pose.atWindow){
         bookGap=book.position.distanceTo(p0)
         ok(bookGap<.0001&&book.quaternion.angleTo(q0)<.001,name+'书未回位')
         at=time-epoch
         break
       }
       const y=hips.getWorldPosition(pos).y
       if(reclick&&!again&&y>.403&&time-epoch>stop+5){
         s.action('window');again=time-epoch
       }
       if(y>.47&&time-epoch>stop+2)last=last||time
       if(last){low=Math.min(low,y);high=Math.max(high,y)}
     }
     ok(returned&&at>returned&&low>.425&&high>0,name+'动作中止或重复下蹲')
     const expected=reclick?'window':want
     i=0
     if(!['floor','auto'].includes(expected)){
       while(s.read().gesture?.name!==expected&&i++<75)s.advance(.25,hz)
       ok(s.read().gesture?.name===expected,name+'后续动作错误')
       s.advance(.35,hz)
     }else if(expected==='floor'){
       while(s.read().pose.moving&&i++<75)s.advance(.25,hz)
       const {x,z}=s.read().pose
       ok(Math.hypot(x-.23,z-.21)<.003,name+'地面目标错误')
     }
     ok(!s.renderer.getContext().getError(),name+'WebGL 错误')
     log.push([name,hz,stop,+turn.toFixed(3),+returned.toFixed(3),+at.toFixed(3),again?+again.toFixed(3):'-',+(low*1000).toFixed(2),+(high*1000).toFixed(2),+(bookGap*1000).toFixed(3),expected].join(' '))
   }
   log.push('全部到达')
 }catch(e){log.push('ERROR '+String(e.stack??e).slice(0,400))}
 out.textContent='目标 Hz 指令时点 当时翻页进度 观察到收尾 离席完毕 重选窗座时点 站稳后最低髋mm 最高髋mm 还书误差mm 结果\n'+log.join('\n')
 document.head.replaceChildren()
 document.body.replaceChildren(out)
}
