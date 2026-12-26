// 把上床、起床、看平板、翻身时整头头发怎么弯算好，存成 ../reels.mjs。改了发型、床、枕头，或者上床、躺下、翻身、起来的动作以后要重跑：
// node prototypes/lighthouse/portrait/hair/lying/build/bake.mjs。每一趟各用一个线程，云端四核大约一分钟。
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {writeFileSync} from 'node:fs'
import {cpus} from 'node:os'
if(!isMainThread){
  const {solve}=await import('./takes.mjs')
  parentPort.postMessage(await solve(workerData))
  parentPort.close()
}else{
  const {FPS,join,pack}=await import('./takes.mjs'),{turns}=await import('./scene.mjs'),{middle,points}=await import('./layers.mjs'),{squeeze}=await import('./squeeze.mjs')
  const names=['enter','view','leave',...turns],done={},queue=[...names]
  const work=async()=>{
    while(queue.length){
      const name=queue.shift(),worker=new Worker(new URL(import.meta.url),{workerData:name})
      done[name]=await new Promise((ok,fail)=>{worker.once('message',ok);worker.once('error',fail)})
    }
  }
  await Promise.all(Array.from({length:Math.min(4,cpus().length)},work))
  join(done,done.enter.back)
  const takes=Object.fromEntries(names.map(name=>[name,{from:done[name].from,frames:done[name].frames.map(pack)}])),some=[]
  for(let i=0;i<points.length;i+=36)some.push([...points.subarray(i,i+3)])
  const {text,note}=squeeze({fps:FPS,takes,middle,points:some})
  writeFileSync(process.argv[2]??new URL('../reels.mjs',import.meta.url),text)
  console.log(note)
}
