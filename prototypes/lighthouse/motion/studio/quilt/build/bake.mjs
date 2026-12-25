// 把盖被子算好，存成 ../shape.mjs。改了床、躺下和起身的动作、裙子以后要重跑：node motion/studio/quilt/build/bake.mjs
// 四趟身子和四趟布料各自用一个线程，云端四核大约一分钟。
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {writeFileSync} from 'node:fs'
import {survey30} from './body.mjs'
import {cols,rows,follow,pull,rest,size} from './pull.mjs'
import {squeeze} from './squeeze.mjs'
// 手拿着被头走的路：第几秒、离床头多远、多高。躺下时从脚尖上方越过膝盖，再顺着身子落到胸口。
const paths={
  enter:[[5.50,.41,.450],[5.70,.385,.505],[5.90,.35,.565],[6.15,.285,.610],[6.42,.175,.630],[6.70,.06,.630],[6.98,-.06,.605],[7.26,-.155,.568],[7.52,-.203,.540],[7.75,-.215,.528]],
  leave:[[5.50,.41,.450],[5.70,.385,.495],[5.90,.35,.535],[6.15,.29,.570],[6.42,.19,.590],[6.70,.08,.595],[6.98,-.03,.585],[7.26,-.12,.563],[7.52,-.18,.543],[7.75,-.215,.528]],
  view:[[5.50,.41,.450],[5.70,.385,.505],[5.90,.35,.565],[6.15,.285,.610],[6.42,.175,.625],[6.70,.075,.615],[6.98,-.01,.590],[7.26,-.058,.560],[7.52,-.07,.540]],
}
// 右手捏着近侧，往外带一点；左手在里面托着远侧，慢半拍，最后多往肩上拉一点。
const grips=[{x:[1.72,1.70]},{x:[2.03,2.08],late:.06,low:.02,up:-.045}]
/** 松手的时刻。这以后被子自己落稳，动作里只留了半秒，所以放快一点。 */
export const RELEASE=7.80,END=8.33
const seek=clocks=>t=>{
  let i=0
  while(i<clocks.length-2&&clocks[i+1]<t)i++
  return i+Math.min(1,Math.max(0,(t-clocks[i])/Math.max(1e-6,clocks[i+1]-clocks[i])))
}
async function work({which,start}){
  const map=await survey30(which)
  if(which==='turn')return {x:follow({start:await start,map,seconds:(map.frames.length-1)/30,body:t=>t*30}),map}
  const path=paths[which],release=which==='view'?7.6:RELEASE
  return {...pull({start:await start,map,path,grips,smooth:{x:1.40,from:6.6,to:8.2},begin:5.4,release,end:END,body:seek(map.clocks)}),map}
}
if(!isMainThread){
  const later=new Promise(done=>parentPort.once('message',done))
  const {x,shots,map}=await work({which:workerData,start:later})
  parentPort.postMessage({x,shots,last:map.frames.at(-1),clocks:map.clocks,frames:process.env.QUILT_LOOK?map.frames:null})
  parentPort.close()
}else{
  const jobs={},answer={}
  for(const which of ['enter','leave','view','turn']){
    const worker=new Worker(new URL(import.meta.url),{workerData:which})
    jobs[which]=worker
    answer[which]=new Promise((done,fail)=>{worker.once('message',done);worker.once('error',fail)})
  }
  const tidy=rest({step:.01,x0:1.30,z0:-.42,nx:134,nz:124,frames:[]})
  for(const which of ['enter','leave','view'])jobs[which].postMessage(tidy)
  const enter=await answer.enter
  jobs.turn.postMessage(enter.x)
  const [leave,view,turn]=await Promise.all([answer.leave,answer.view,answer.turn])
  const report=squeeze({cols,rows,size,release:RELEASE,end:END,tidy,enter,leave,view:view.x,turn:turn.x})
  writeFileSync(new URL('../shape.mjs',import.meta.url),report.text)
  console.log(report.note)
  if(process.env.QUILT_LOOK)writeFileSync(process.env.QUILT_LOOK,JSON.stringify({cols,rows,tidy:[...tidy],
    ...Object.fromEntries(Object.entries({enter,leave,view,turn}).map(([k,r])=>[k,{x:[...r.x],last:[...r.last],shots:r.shots?.map(({t,x})=>({t,x:[...x]})),clocks:r.clocks,frames:r.frames?.filter((_,i)=>i%6===0).map(f=>[...f])}]))}))
}
