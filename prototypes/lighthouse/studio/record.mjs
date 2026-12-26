// 从互动页的同一角色、书和绘本蒙皮驱动取样。无画面截取，无外部应用依赖。
// 体态用最终世界顶点，书用实物书脊和弯曲书页。脸和刘海用母工程里预览人物自己的，这里只给头骨变换，和换算好的眼皮、眼珠。
import {existsSync,mkdirSync,openSync,writeFileSync,closeSync,writeSync} from 'node:fs'
import {join} from 'node:path'
import {readFileSync,renameSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const {actor,book,go,vertices,T}=await import('../motion/life/readproof/rig.mjs')
const [out,mode='sample',cutArg=12.3,finishArg=21.6]=process.argv.slice(2)
if(!out||!['sample','full','return'].includes(mode))throw Error('用法 node studio/record.mjs 临时目录 sample|full|return [离席时刻] [结束时刻]')
const cut=+cutArg,fps=30,start=mode==='full'?0:mode==='sample'?5.78:cut+1.44
const end=mode==='full'?+finishArg:start+1.12
mkdirSync(out,{recursive:true})
// 小容量卷可按部件分批。首批取全量散列，后续逐件核对写入数据与完整时间轴。
const batch=process.env.RECORD_BATCH
if(batch!==undefined&&existsSync(join(out,'pause')))throw Error('采样暂停，等待新动作确认')
const count=Number(process.env.RECORD_BATCH_COUNT??2)
assert(Number.isInteger(count)&&count>0&&count<=61)
assert(batch===undefined||(/^(0|[1-9]\d*)$/.test(batch)&&Number(batch)<count))
const socks=process.env.RECORD_SOCKS==='1'
const verify=process.env.RECORD_VERIFY==='1'||socks
const refresh=process.env.RECORD_REPLACE==='sleeve'
assert(!verify||(!refresh&&batch===undefined))
const save=(file,bytes)=>{
 if(!verify)writeFileSync(file,bytes)
 else assert.ok(readFileSync(file).equals(Buffer.from(bytes)),file+' 与首次取样逐字节核对')
}
assert(!refresh || batch===undefined)
const track=[],objects=[],files=[],meta={fps,mode,cut,track,objects}
const xyz=v=>[v.x,-v.z,v.y]
const buf=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)
const a3=v=>v.toArray()
const ff=new T.Matrix4().makeRotationX(Math.PI/2),inv=ff.clone().invert()
const world=m=>new T.Matrix4().copy(ff).multiply(m).multiply(inv).transpose().toArray()
const shared=o=>o.userData.outline||/^((09|27|36|37)__|[上下]?眼|外眼角|睫|眉毛|面颊|鼻尖|嘴角|下唇|头皮)/.test(o.name)
const head=actor.root.getObjectByName('09__脸和颈部'),shade={uniforms:{},...T.ShaderLib.physical}
head.material.onBeforeCompile(shade,{})
let lid
actor.root.traverse(o=>{if(o.name.startsWith('上眼睑')&&o.name.includes('左')&&!shared(o.parent))lid=o})
// 预览人物的眼皮有自己的几个形态键，照网页这一帧眼皮合了几成、笑开几成、低头几成换过去。
function eyelids(){
 const {smoothstep:smooth,clamp}=T.MathUtils,[warmth,laugh,delight,notice,reading]=['warmth','laugh','delight','notice','reading'].map(k=>shade.uniforms[k].value)
 const shut=lid.morphTargetInfluences[lid.morphTargetDictionary['闭眼']],open=1-shut,down=smooth(reading,.14,.91),joy=smooth(delight+.79*laugh,.18,.70)
 const smile=clamp(.215*warmth+.44*laugh+.73*delight-.041,0,1)
 return {soft:(1-.942*shut)*(1-.29*reading),
  weights:{Blink:shut*(1-joy),Joy:shut*joy,Read:down*open,Smile:smile*open*(1-down),Wide:clamp(.84*notice,0,1)*(1-smile)*open*(1-down)}}
}
function look(){
 const u=shade.uniforms,down=T.MathUtils.smoothstep(u.reading.value,.16,.93)
 const result=[79.29-2.13*down,u.gaze.value,701-542.86-20.71*down+4.3*u.notice.value+.84*u.delight.value+2.29*u.laugh.value]
 assert.ok(result.every(Number.isFinite))
 return result
}
const h=head.skeleton.bones.findIndex(b=>b.name==='Head')
const bind=()=>head.matrixWorld.clone().multiply(head.bindMatrixInverse)
 .multiply(head.skeleton.bones[h].matrixWorld).multiply(head.skeleton.boneInverses[h]).multiply(head.bindMatrix)
function load(o,part){
 if(!o.isMesh||shared(o))return
 const i=objects.length,g=o.geometry,{position:p,color:c,uv}=g.attributes
 const n=p.count,mat=o.material.name,name=o.name
 const info={i,part,n,name,mat,materialColor:a3(o.material.color)}
 let ids=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:n},(_,j)=>j)
 save(join(out,i+'.tri'),buf(ids))
 if(part==='body'){
   const color=new Float32Array(n*4)
   for(let j=0;j<n;j++){
    for(let l=0;l<3;l++)color[4*j+l]=(c?c.getComponent(j,l):1)*info.materialColor[l]
    color[4*j+3]=1
   }
   save(join(out,i+'.rgba'),buf(color))
 }else{
   const tex=new Float32Array(2*n)
   for(let j=0;j<n;j++){tex[2*j]=uv.getX(j);tex[2*j+1]=1-uv.getY(j)}
   save(join(out,i+'.uv'),buf(tex))
 }
 const target=!verify&&(!refresh||name.startsWith('21__'))&&(batch===undefined||i%count===Number(batch))?openSync(join(out,i+(refresh?'.candidate.xyz':'.xyz')),'w'):null
 objects.push(info);files.push({o,info,fd:target,p:new Float32Array(3*n),hash:createHash('sha256')})
}
function sample(time,pose){
 if(!track.length){
   actor.root.traverseVisible(o=>load(o,'body'))
   book.traverseVisible(o=>load(o,'book'))
 }
 const {soft,weights}=eyelids()
 weights.WhisperSmile=shade.uniforms.parted?.value??0
 weights.Warmth=shade.uniforms.warmth?.value??0
 weights.Focus=shade.uniforms.intent?.value??0
 track.push({time,support:pose.support,paint:look(),soft,phase:pose.phase,book:world(book.matrixWorld),head:world(bind()),turn:pose.book?.turn??0,weights})
 for(const {o,info,fd,p,hash} of files){
   if(socks&&![19,30].includes(info.i))continue
   if(count>2&&batch!==undefined&&batch!=='0'&&fd===null)continue
   const record=(point,_,j)=>{p[3*j]=point.x;p[3*j+1]=-point.z;p[3*j+2]=point.y}
   if(info.part==='body')vertices(o,record)
   else{
     if(track.length>1&&!/^bay_(Recto|Verso)$/.test(info.name))continue
     const inv=book.matrixWorld.clone().invert()
     vertices(o,(point,_,j)=>record(point.applyMatrix4(inv),_,j))
   }
   hash.update(buf(p)); if(fd!==null)writeSync(fd,buf(p))
 }
}
const m=Math.round(start*fps),n=Math.round(end*fps)
for(let i=0;i<=2*n;i++){
 const t=i/60,pose=go(t,1/60,cut,true,Number(batch)>0)
 if(i%2===0&&i>=2*m)sample(t,pose)
 if(i%300===0)console.log(t,'s',pose.phase??'-',track.length)
}
for(const rec of files)if(rec.fd!==null)closeSync(rec.fd)
if(batch!==undefined){
 const sums=files.map(o=>o.hash.digest('hex'))
 if(batch==='0')writeFileSync(join(out,'digest.json'),JSON.stringify(sums))
 else{
   const reference=JSON.parse(readFileSync(join(out,'digest.json')))
   assert.equal(sums.length,reference.length)
   for(const [i,digest] of sums.entries())if(count===2||files[i].fd!==null)assert.equal(digest,reference[i],objects[i].name)
   assert.deepEqual(JSON.parse(JSON.stringify(meta)),JSON.parse(readFileSync(join(out,'take.json'))))
   console.log('第',Number(batch)+1,'批',track.length,'个时位和本批写入部件与首批取样逐字节一致')
 }
}
if(refresh){
 const old=JSON.parse(readFileSync(join(out,'take.json')))
 assert.deepEqual(JSON.parse(JSON.stringify(meta)),old,'从取书到收书，头部和绘本动作不应变化')
 const checks=JSON.parse(readFileSync(join(out,'comparison.json'))).checks
 const changed=files.filter(rec=>rec.hash.digest('hex')!==checks[rec.info.i].sha)
 console.log('核实同帧变化部件',changed.map(x=>x.info.name))
 assert.equal(changed.length,1)
 const k=changed[0].info.i
 assert.ok(changed[0].info.name.startsWith('21__'))
 renameSync(join(out,k+'.candidate.xyz'),join(out,k+'.xyz'))
}
assert.equal(track.length,n-m+1)
assert.equal(track[0].weights.Blink>=0,true)
if(socks){
  // 仅更新尚未分解的两条袜口轨道。其余 60 个指纹原样保留，之后全量重放逐一核对。
  assert(mode==='full'&&track.length===949)
  save(join(out,'take.json'),JSON.stringify(meta))
  const original=JSON.parse(readFileSync(join(out,'digest.json')))
  assert.equal(original.length,62)
  for(const [i,name] of [[19,'20__右长袜'],[30,'32__左长袜']]){
    assert.equal(objects[i].name,name)
    assert.ok(!existsSync(join(out,i+'.npz')))
    const after=files[i].hash.digest('hex')
    console.log(name,original[i],after)
    assert.notEqual(after,original[i])
    original[i]=after
  }
  writeFileSync(join(out,'digest.next'),JSON.stringify(original))
  renameSync(join(out,'digest.next'),join(out,'digest.json'))
}else if(verify){
  const original=JSON.parse(readFileSync(join(out,'digest.json')))
  assert.deepEqual(files.map(o=>o.hash.digest('hex')),original)
  console.log('全量回放的点列哈希与首次采集一致',original.length,'件')
}
save(join(out,'take.json'),JSON.stringify(meta))
console.log(track.length,'帧',objects.reduce((sum,obj)=>sum+obj.n,0),'点',track.at(-1).phase)
