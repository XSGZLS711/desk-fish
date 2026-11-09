// 本机收文件的小服务：即梦页面里 fetch 到的视频 blob 直接 POST 过来落盘（Chrome 把该站的自动下载拦了、<a download> 落不了盘时用）。
//   node tools/clips/keyframes/recv.mjs <存到哪个目录> [端口=8899]
// 页面里（Claude in Chrome 的 javascript_tool）：
//   const b = await (await fetch(video.currentSrc)).blob()
//   await fetch('http://127.0.0.1:8899/up?name=jm2-17.mp4', { method: 'POST', body: b })
// 第一次 POST 时 Chrome 会弹「允许访问本地网络」，要用户在电脑前点允许（请求会一直挂着等，javascript_tool 45 秒会超时——先 POST 一次让它弹窗，用户点完再 POST 一次就通）。
// 收到的文件当下载来的东西看待：放单独的目录，别从里面跑脚本。20 分钟后自动退出。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const dir = process.argv[2]
const port = Number(process.argv[3] ?? 8899)
if (!dir) { console.error('用法：node tools/clips/keyframes/recv.mjs <目录> [端口]'); process.exit(2) }
fs.mkdirSync(dir, { recursive: true })
const cors = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600',
}
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  if (req.method !== 'POST') { res.writeHead(404, cors); return res.end() }
  const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'file.bin').replace(/[^\w.-]/g, '_')
  const out = fs.createWriteStream(path.join(dir, name))
  let n = 0
  req.on('data', (c) => { n += c.length })
  req.pipe(out)
  out.on('finish', () => { res.writeHead(200, { ...cors, 'content-type': 'text/plain' }); res.end(`ok ${name} ${n}`); console.log('收到', name, n, '字节') })
}).listen(port, '127.0.0.1', () => console.log(`收文件：http://127.0.0.1:${port}/up?name=<文件名>  →  ${dir}`))
setTimeout(() => process.exit(0), 20 * 60 * 1000)
