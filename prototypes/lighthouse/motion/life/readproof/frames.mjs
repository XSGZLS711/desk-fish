// 复播正常的靠窗、读书、离座入口，最初帧从手势时间起算。两台调试机位只用于观察，不改可见性。
import {start as live} from '../../../main.mjs'
const takes={
 rise:[26.12,26.82,27.59,28.18,28.52],
 cuff:[7.21,17.93,18.35,18.65,19.23],
 wrist:[3.4,5.83,6.91,8.68,18.65],
 support:[6.52,6.95,7.29,7.61,8.4],
 place:[23.50,24.07,24.44,24.85,25.56],
 exit:[21.60,21.94,22.14,22.36,22.84],
 pick:[5.84,6.42,6.91,7.34,7.8],
 open:[8.31,18.08,18.44,18.65,19.23],
 return:[22.63,23.2,23.57,23.98,24.69],
 rest:[2.59,3.34,4.40,5.28,5.61],
 turn:[17.98,18.29,18.68,18.99,19.31],
 reverse:[30.97,31.36,31.78,32.07,32.45],
}
export async function start(assets) {
 try{
  await live(assets)
  const s=globalThis.__studio,cam=s.camera,canvas=s.renderer.domElement
  const kind=location.hash.slice(1)||'pick',frames=takes[kind]
  const panel=document.createElement('canvas'),ctx=panel.getContext('2d')
  const w=650,h=386
  panel.width=2*w;panel.height=frames.length*h
  const frame=s.photo.frame
  s.step(0);s.action('window');s.advance(2.4,30)
  let i=0
  while(s.read().gesture?.name!=='window'&&i++<55)s.advance(.17,30)
  if(s.read().gesture?.name!=='window')throw Error('窗座进场未触发')
  const t0=s.read().gesture.at
  function at(t){const dt=t+t0-s.read().time;if(dt<0)throw Error('时钟超前');s.advance(dt,60)}
  for(const [j,t] of frames.entries()){
   if(['return','place','exit','rise'].includes(kind)&&!j){
     at(21.4);s.action('window')
   }
   const row=j*h
   const tHand=t<4?[-.89,.343,-1.54]:t<8?[-.61,.414,-1.852]:[-.575,.467,-1.824]
   const from=kind==='rise'?[[.43,.774,-1.21],[-1.19,.594,-1.328]]:kind==='cuff'?[[-.112,.545,-1.603],[-.788,.574,-1.317]]:kind==='wrist'?[[.105,.751,-1.528],[-.672,.73,-1.19]]:kind==='support'?[[.015,.777,-1.245],[-.054,.709,-2.696]]:kind==='rest'?[[.55,.855,-1.048],[.069,.809,-2.37]]:[[-.037,.873,-1.097],[-.160,.814,-2.485]]
   const toward=kind==='rise'?[-.62,.439,-1.815]:kind==='cuff'?[-.621,.504,-1.888]:kind==='wrist'?tHand:kind==='support'?[-.373,.378,-2.09]:kind==='rest'?[-.57,.446,-1.71]:[-.433,.457,-2.085]
   function camera(side){
     const p=from[side]
     cam.position.set(...p);cam.lookAt(...toward)
     cam.aspect=w/h;cam.fov=kind==='rise'?52:kind==='cuff'?22:kind==='wrist'?29:kind==='support'?41:side?(kind==='rest'?42:57):34
     cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
   }
   s.photo.frame=()=>camera(0)
   at(t)
   for(let col=0;col<2;col++){
     if(col){s.photo.frame=()=>camera(1);s.step(0)}
     ctx.drawImage(canvas,col*w,row,w,h)
     if(s.renderer.getContext().getError())throw Error('WebGL 错误')
   }
   const pose=s.read().pose
   ctx.fillStyle='#172137da';ctx.fillRect(0,row,186,26)
   ctx.fillStyle='#fff';ctx.font='15px monospace'
   ctx.fillText((pose.age??0).toFixed(3)+'s  '+(pose.phase??'-'),8,row+18)
  }
  s.photo.frame=frame
  document.body.replaceChildren(panel)
  panel.style.cssText='display:block;width:100%;height:100%'
 }catch(e){document.body.textContent=String(e.stack??e).slice(0,300)}
}
