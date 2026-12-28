// 离线构建。只读取原项目的 ESM 模块与既有角色，不改源项目，不依赖打包软件。
import fs from 'node:fs'
import {gzipSync} from 'node:zlib'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { GARDEN_MODELS } from '../../apps/widget/lib/garden.mjs'
const base = path.dirname(fileURLToPath(import.meta.url))
const original = path.resolve(process.env.DESK_SOURCE || path.join(base, '../..'))
const widget = path.join(original, 'apps/widget')
const three = path.join(widget, 'spike3d/vendor')
const args = process.argv.slice(2)
const get = k => args.find(arg => arg.startsWith('--' + k + '='))?.slice(k.length + 3)
const out = path.resolve(get('out') || path.join(base, '灯塔画室.html'))
const input = get('entry') || 'main.mjs'
const trial = args.includes('--trial')
const text = file => fs.readFileSync(file,'utf8')
const files = []
const cache = new Map()
const alias = {
  three: path.join(three, 'three.module.js'),
  'three/addons/loaders/GLTFLoader.js': path.join(three,'GLTFLoader.js'),
  'three/addons/utils/BufferGeometryUtils.js': path.join(three,'BufferGeometryUtils.js'),
}
function link(src, name) {
  if (alias[name]) return alias[name]
  if (name.startsWith('@desk/')) return path.join(widget,name.slice(6))
  if (name.startsWith('.')) return path.join(path.dirname(src),name)
  throw new Error('不支持的模块 ' + name + '，来源 ' + src)
}
function read(src) {
  if (cache.has(src)) {
    if (cache.get(src) < 0) throw new Error('模块相互引用 ' + src)
    return cache.get(src)
  }
  cache.set(src,-1)
  // 只取骨架、脸和入睡要用的几样，避开桌面状态模块和本样屋无关的循环导入。
  const input = src===path.join(widget,'desktop3d/motion.mjs')
    ? ['const {max}=Math',text(src).match(/export const ASLEEP_AT = .*/)[0],...['smooth','eyelidClosure'].map(name=>text(src).match(RegExp('export function '+name+'\\([\\s\\S]*?\\n\\}'))[0])].join('\n') : text(src)
  const source = trial ? input : input.replace(/  \/\/ 测量区开始[\s\S]*?  \/\/ 测量区结束/g,'')
  // 贴图写成相对本模块的地址，单页里没有这些文件，换成内嵌数据。
  const packed = source.replace(/new URL\((["'])(\.[^"']+\.(jpe?g|png|webp))\1, *import\.meta\.url\)\.href/g, (_, q, name, kind) =>
    '"data:image/' + kind.replace('jpg','jpeg') + ';base64,' + fs.readFileSync(link(src, name)).toString('base64') + '"')
  if (packed.includes('import.meta')) throw new Error('单页里没有模块地址 ' + src)
  const content = packed.replace(/(^[ \t]*(?:import|export)\s+(?:[^"'\x60;()]{1,2400}?\s+from\s*)?)(["'])([^"']+)\2/gm,
    (_, head, q, name) => head + q + '$studio/' + read(link(src, name)) + q)
  const id = files.push(content) - 1
  cache.set(src,id)
  return id
}
const main = read(path.resolve(base, input))
const file = (p, hash) => {
  const data = fs.readFileSync(path.resolve(original,p))
  const digest = createHash('sha256').update(data).digest('hex')
  if (!hash) throw new Error('没有模型校验值：' + p)
  if (digest !== hash) throw new Error('输入文件的 SHA-256 与原型版本不符：' + p)
  return gzipSync(data,{level:6}).toString('base64')
}
const data = {
  actor: file(process.env.DESK_ACTOR || 'docs/blender/tripo/standing/jiujiu-h35.glb','7f7b2278e1e0b01caa5685d85566bf8687048f835b1b28dbb37ef347e7d02f55'),
}
const zones=['desk','bay','plush','neck','bed','tower','coast','hair']
const missing=[]
const models=trial&&get('models')||path.join(base,'studio','models')
// 只还原运行文件的副本缺少原屋分区的导出说明。仅这些原件可退回仓库清单，不能替代菜地的摘要。
let manifest
function modelHash(model,zone) {
  const info=model+'.json'
  if(fs.existsSync(info)) {
    try { return JSON.parse(text(info)).glbSHA256 }
    catch { throw Error('无法读取模型校验值：'+info) }
  }
  if(zone && model===path.join(base,'studio','models',zone)){
    manifest??=JSON.parse(text(path.join(base,'../../assets.manifest.json')))
    return manifest.find(entry=>entry.path==='prototypes/lighthouse/studio/models/'+zone+'.glb')?.sha256
  }
  throw Error('缺少模型校验文件：'+info)
}
for(const name of zones){
  const model=path.join(models,name)
  const input = model + '.glb'
  if (!fs.existsSync(input)) { missing.push(name); continue }
  data[name] = file(path.resolve(input),modelHash(model,name))
}
if(missing.length)throw Error('整屋尚缺分件 '+missing.join(', '))
console.log('原生分组',Object.keys(data).join(', '),missing.length?'样板阶段':'装配齐备')
const garden={}
for(const id of GARDEN_MODELS){
  const name='garden-'+id,model=path.join(models,name)
  if(!fs.existsSync(model+'.glb'))throw Error('菜地缺少模型：'+name)
  garden[name]=file(path.resolve(model+'.glb'),modelHash(model))
}
const encode = object => JSON.stringify(object).replaceAll('<','\\u003c')
const trialCode = trial ? 'globalThis.__trial = true' : ''
const boot = `(async () => {
${trialCode}
const modules=${encode(files)}
const urls=[]
for(const source of modules) {
  const rewritten=source.replace(/\\$studio\\/(\\d+)/g,(_,id)=>urls[+id])
  urls.push(URL.createObjectURL(new Blob([rewritten],{type:'text/javascript'})))
}
const binary=new Map()
const loading=document.getElementById('loading')
const packed=Array.from(document.querySelectorAll('script[data-native]'))
const decode=txt=>{
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(txt)
  const raw=atob(txt),bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  return bytes
}
const inflate=async node=>{
  const stream=new Blob([decode(node.textContent)]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}
const unpack=async()=>{
  while(packed.length){
    const node=packed.shift(),id=node.dataset.native
    const body=inflate(node)
    node.remove()
    binary.set(id,await body)
    if(loading)loading.textContent='正在装配画室 · '+binary.size+' / '+numberOfParts
  }
}
const numberOfParts=packed.length
await Promise.all([unpack(),unpack()])
// 菜地留在单页自己的压缩数据块里。第一次点菜地才解压，失败后还能从同一份数据再试。
const assets=id=>id.startsWith('garden-') ? inflate(document.getElementById(id)) : binary.get(id)
if(loading)loading.textContent='正在点亮灯塔…'
try {
  const app = await import(urls[${main}])
  await app.start(assets)
} finally {
  urls.forEach(url=>URL.revokeObjectURL(url))
  binary.clear()
}
})().catch(e => {
  console.error(e)
  const status = document.querySelector('#loading')
  if (status) { status.hidden=false; status.textContent='小屋未能打开，请用支持 WebGL 的新版浏览器重试。 ' + e.message }
})`
const html = text(path.join(base,'shell.html')).replace('</style>',()=>text(path.join(base,'controls.css'))+'</style>').replace('<!--ASSETS-->', () =>
  Object.entries(data).map(([name,b64])=>'<script type="application/octet-stream" data-native="'+name+'">'+b64+'</script>').join('')+
  Object.entries(garden).map(([name,b64])=>'<script type="application/octet-stream" id="'+name+'">'+b64+'</script>').join(''))
  .replace('<!--LAUNCH-->', () => '<script>'+boot+'</script>')
  .replace('<!--CREDITS-->', () => '<!--\n' + text(path.join(three,'LICENSE-three.txt')) +
    '\n长发的弹簧骨 @pixiv/three-vrm-springbone\n' + text(path.join(three,'LICENSE-three-vrm.txt')) +
    '\n表情的配方 TalkingHead\n' + text(path.join(widget,'desktop3d/LICENSE-talkinghead.txt')) +
    '\n眼珠隔多久跳一下 AIRI\n' + text(path.join(widget,'desktop3d/LICENSE-airi.txt')) +
    '\n看明信片、关灯照着演的真人动作 Microsoft Rocketbox\n' + text(path.join(widget,'desktop3d/LICENSE-rocketbox.txt')) +
    '\n角色原型 溟月 @上善无形，女仆鲸鱼娘形象设计 @ZipZipPipe，项目已有非商业衍生美术 CC BY-NC-SA 4.0。\n-->')
fs.writeFileSync(out,html)
console.log(files.length + ' 个本地模块，' + (Buffer.byteLength(html)/1048576).toFixed(2) + ' MiB，' + out)
