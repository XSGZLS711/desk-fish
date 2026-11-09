// 带 Range 的静态服务器：node tools/clips/keyframes/serve-room.mjs apps/widget 8765 → http://127.0.0.1:8765/room/index.html。python http.server 不支持 Range，Chrome 会把 webm 当成不能 seek 的流（seekable 是 [0,0]），反应片正放到高点再倒放那套全失效、看起来像没动（2026-11-10 踩的坑）；Electron 用 file:// 没这问题。
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const root = process.argv[2], port = Number(process.argv[3] || 8898)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webm': 'video/webm', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' }
http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  const size = fs.statSync(file).size, type = types[path.extname(file)] || 'application/octet-stream'
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '')
  if (m) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[2] && m[1] ? Math.min(size - 1, Number(m[2])) : size - 1
    res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 })
    return fs.createReadStream(file, { start, end }).pipe(res)
  }
  res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size })
  fs.createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1', () => console.log('range server on', port))
