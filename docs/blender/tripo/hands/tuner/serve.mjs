// 调手势的页面。在仓库里运行 node docs/blender/tripo/hands/tuner/serve.mjs，或在访达里双击「调手势.command」。
// 只给这台电脑上的浏览器看，模型不出本机。页面上点保存，就改写 apps/widget/hands/shapes.mjs 里的那一行。
import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const FINGERS = ['Index', 'Middle', 'Ring', 'Little', 'Thumb']
const here = '/docs/blender/tripo/hands/tuner/'
const folders = ['/apps/widget/', '/docs/blender/tripo/']
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary',
}

/** 把手势表里叫 name 的那一行换成新的角度，注释和别的行原样保留。 */
export function rewrite(text, name, shape) {
  const row = new RegExp(`^(  ${/^\w+$/.test(name) ? name : '(?!)'}: )\\{ (.*) \\},$`, 'm')
  const old = row.exec(text)
  if (!old) throw new Error('手势表里没有这个手势')
  const fingers = FINGERS.filter(finger => old[2].includes(finger + ':'))
  if (Object.keys(shape ?? {}).sort().join() !== [...fingers].sort().join()) throw new Error('手指和表里的对不上')
  const body = fingers.map(finger => {
    const angles = shape[finger]
    if (!Array.isArray(angles) || angles.length < 3 || angles.length > 5 ||
        angles.some(a => typeof a !== 'number' || !(Math.abs(a) <= 120))) throw new Error('角度不对：' + finger)
    return `${finger}: [${angles.map(a => +a.toFixed(1)).join(', ')}]`
  })
  return text.replace(row, (_, start) => `${start}{ ${body.join(', ')} },`)
}

async function body(request) {
  let text = ''
  for await (const chunk of request) if ((text += chunk).length > 4000) throw new Error('内容太长')
  return JSON.parse(text)
}

export async function serve({ root = fileURLToPath(new URL('../../../../../', import.meta.url)), port = 0 } = {}) {
  root = await realpath(root)
  const table = join(root, 'apps/widget/hands/shapes.mjs')
  let address, saving = Promise.resolve()
  async function save(name, shape) {
    const text = rewrite(await readFile(table, 'utf8'), name, shape)
    await writeFile(table + '.new', text)
    await rename(table + '.new', table)
  }
  const server = createServer(async (request, response) => {
    const reply = (status, text = '') => response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(text)
    // 别的网页也能往本机端口发请求。地址和来源都得是这个页面自己。
    if (request.headers.host !== address) return reply(403)
    let path
    try { path = decodeURIComponent(new URL(request.url, 'http://' + address).pathname) } catch { return reply(400) }
    if (request.method === 'PUT' && path.startsWith('/shapes/')) {
      if (request.headers.origin !== 'http://' + address) return reply(403)
      try {
        const shape = await body(request)
        saving = saving.catch(() => {}).then(() => save(path.slice('/shapes/'.length), shape))
        await saving
        return reply(204)
      } catch (error) { return reply(400, error.message) }
    }
    if (request.method !== 'GET') return reply(405)
    if (path === '/') return response.writeHead(302, { location: here }).end()
    if (path.endsWith('/')) path += 'index.html'
    if (!folders.some(folder => path.startsWith(folder)) || !types[extname(path)]) return reply(404)
    try {
      const file = await realpath(join(root, path))
      if (!folders.some(folder => file.startsWith(join(root, folder.replaceAll('/', sep))))) return reply(404)
      response.setHeader('content-type', types[extname(path)])
      response.setHeader('cache-control', 'no-store')
      createReadStream(file).on('error', () => response.destroy()).pipe(response)
    } catch { reply(404, '没有这个文件') }
  })
  await new Promise((done, failed) => server.once('error', failed).listen(port, '127.0.0.1', done))
  address = '127.0.0.1:' + server.address().port
  return { url: 'http://' + address + '/', close: () => new Promise(done => { server.close(done); server.closeAllConnections() }) }
}

if (process.argv[1] && await realpath(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve()
  console.log(`调手势的页面开在 ${url}\n用完关掉这个窗口就好。`)
  if (!process.argv.includes('--no-open')) {
    const [command, ...args] = process.platform === 'darwin' ? ['open', url]
      : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url]
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('浏览器没有自动打开，把上面的地址粘进去。')).unref()
  }
}
