// 把盖被子、翻身算好，存成 ../shape.mjs。改了床、躺下起身和翻身的动作、裙子以后要重跑：node motion/studio/quilt/build/bake.mjs [存到哪]
// 每一趟身子和布料各自用一个线程，云端四核大约两分钟。差一点布就会叠成另外的样子，重跑以后要看过、跑过 evidence/quilt.test.mjs 再换上。
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {writeFileSync} from 'node:fs'
import {END,EVERY,begins,ends,grips,hold,pulls,rolls,smooth} from './plans.mjs'
import {cols,rows,pull,rest,roll,size} from './pull.mjs'
import {squeeze} from './squeeze.mjs'
const seek=clocks=>t=>{
  let i=0
  while(i<clocks.length-2&&clocks[i+1]<t)i++
  return i+Math.min(1,Math.max(0,(t-clocks[i])/Math.max(1e-6,clocks[i+1]-clocks[i])))
}
// 每一趟从哪一趟最后的样子开始。翻身的几趟还要知道盖稳是什么样。
const after={enter:null,leave:null,view:null,curl:'enter',flop:'curl',tuck:'flop',unroll:'curl'}
if(!isMainThread){
  const {which}=workerData,later=new Promise(done=>parentPort.once('message',done)),{survey30}=await import('./body.mjs')
  const map=await survey30(which),{start,held,settled}=await later,body=seek(map.clocks)
  const done=rolls[which]?roll({start,held,map,settled,...rolls[which],body}):
    pull({start,map,pulls:pulls[which],grips:grips[which],smooth:smooth[which],hold,begin:begins[which],end:ends[which],body})
  parentPort.postMessage(done)
  parentPort.close()
}else{
  const tidy=rest({step:.01,x0:1.30,z0:-.24,nx:134,nz:124,frames:[]}),done={}
  for(const [which,from] of Object.entries(after)){
    const worker=new Worker(new URL(import.meta.url),{workerData:{which}})
    done[which]=new Promise((ok,fail)=>{worker.once('message',ok);worker.once('error',fail)})
    if(!from)worker.postMessage({start:tidy})
    else Promise.all([done[from],done.enter]).then(([a,b])=>worker.postMessage({start:a.x,held:a.held,settled:b.x}))
  }
  const {enter,leave,view,...turns}=Object.fromEntries(await Promise.all(Object.entries(done).map(async([k,p])=>[k,await p])))
  enter.shots[0]=leave.shots[0]=view.shots[0]=tidy
  // 起身从被头还在胸口那一刻滑起，再往后用不着。
  const takes={enter:enter.shots,leave:leave.shots.slice(0,Math.round((pulls.leave.at(-1).release-begins.leave)/EVERY)+1),view:view.shots,...Object.fromEntries(Object.entries(turns).map(([k,r])=>[k,r.shots]))}
  // 叠好的、盖稳的、每一趟头尾停着的，要看很久。
  const report=squeeze({cols,rows,size,begins,end:END,every:EVERY,takes,still:(name,i,n)=>i===0||name!=='leave'&&i===n-1})
  writeFileSync(process.argv[2]??new URL('../shape.mjs',import.meta.url),report.text)
  console.log(report.note)
}
