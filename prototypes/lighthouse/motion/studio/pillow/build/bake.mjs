// 把上床、起床、看平板、翻身时枕头怎么凹、怎么鼓算好，存成 ../shape.mjs。改了枕头、床，或者躺下、翻身、起来的动作以后要重跑：
// node prototypes/lighthouse/motion/studio/pillow/build/bake.mjs [存到哪]。每一趟各用一个线程，云端四核大约一分钟。头发搭在枕头上，要跟着再重算一遍。
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {writeFileSync} from 'node:fs'
import {cpus} from 'node:os'
if(!isMainThread){
  const {solve}=await import('./takes.mjs')
  parentPort.postMessage(await solve(workerData))
  parentPort.close()
}else{
  const {FPS,join,spans}=await import('./takes.mjs'),{squeeze}=await import('./squeeze.mjs')
  const names=Object.keys(spans),done={},queue=[...names]
  const work=async()=>{
    while(queue.length){
      const name=queue.shift(),worker=new Worker(new URL(import.meta.url),{workerData:name})
      done[name]=await new Promise((ok,fail)=>{worker.once('message',ok);worker.once('error',fail)})
    }
  }
  await Promise.all(Array.from({length:Math.min(4,cpus().length)},work))
  join(done)
  const {text,note}=squeeze({fps:FPS,rest:done.enter.rest,takes:Object.fromEntries(names.map(name=>[name,{from:+spans[name][0].toFixed(5),frames:done[name].frames}]))})
  writeFileSync(process.argv[2]??new URL('../shape.mjs',import.meta.url),text)
  console.log(note)
}
