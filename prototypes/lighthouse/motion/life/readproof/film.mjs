// 从实际游玩入口进入窗座读书，中途不换镜头、不改可见性。
// 将 60 Hz 固定时间子步的实机 WebGL 画布逐帧传给离线编码器，不记录用户桌面。
import {start as live} from '../../../main.mjs'
export async function start(assets){
 const out=document.createElement('pre')
 try{
   await live(assets)
   const s=globalThis.__studio,quick=location.hash==='#short',fps=quick?4:20
   const canvas=s.renderer.domElement
   const plates=[]
   s.renderer.setDrawingBufferSize(960,600,1)
   s.step(0);s.action('window');s.advance(2.34,30)
   let i=0
   while(s.read().gesture?.name!=='window'&&i++<55)s.advance(.16,30)
   if(s.read().gesture?.name!=='window')throw Error('窗座进场未触发')
   const epoch=s.read().gesture.at
   for(let k=0;k<Math.round(32*fps);k++){
     if(k===Math.round(21.4*fps))s.action('window')
     s.advance(1/fps,60)
     if(s.renderer.getContext().getError())throw Error('WebGL 错误')
     const {time,pose}=s.read()
     const frame=canvas.toDataURL('image/jpeg',.94).slice(23)
     if(!frame.startsWith('/9j/'))throw Error('无法读取画布')
     plates.push([k,(time-epoch).toFixed(4),pose.phase??'-',pose.book?.turn??'-',frame].join(' '))
   }
   out.textContent='readframes\n'+plates.join('\n')+'\nendframes'
 }catch(e){out.textContent=String(e.stack??e).slice(0,300)}
 document.head.replaceChildren()
 document.body.replaceChildren(out)
}
