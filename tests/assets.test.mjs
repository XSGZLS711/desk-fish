// 临时仓库和两个虚构模型验证清单与还原。不会加载真实资产、联网或读取用户 Git 配置。
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync,
  statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const tool = fileURLToPath(new URL('../tools/assets.mjs', import.meta.url))
const a = 'docs/blender/a.glb', b = 'docs/blender/b.glb'

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'desk-assets-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const source = join(root, 'private'), cwd = join(root, 'public')
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(root, 'empty') }
  const put = (path, data) => {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data)
  }
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' })
  const run = (...args) => spawnSync(process.execPath, [tool, ...args], { cwd, env, encoding: 'utf8' })
  const ok = (...args) => {
    const result = run(...args)
    assert.equal(result.status, 0, result.stderr)
    return result.stdout
  }
  const reject = (...args) => assert.equal(run(...args).status, 1)
  put(join(source, a), 'abc')
  put(join(source, b), 'xyz')
  put(join(source, 'README.md'), '私库说明')
  const ignore = join(cwd, '.gitignore')
  put(ignore, '/docs/blender/*.glb\n')
  git('init', '-q')
  const manifest = join(cwd, 'assets.manifest.json')
  const data = ok('manifest', source)
  put(manifest, data)
  return { cwd, source, ignore, manifest, data, put, ok, reject, git }
}

test('清单稳定且不含私库说明，重复还原保留已有资源', t => {
  const { cwd, source, data, ok, git } = fixture(t)
  assert.equal(data, ok('manifest', source))
  const rows = JSON.parse(data)
  assert.deepEqual(rows.map(item => item.path), [a, b])
  assert.equal(rows[0].bytes, 3)
  assert.equal(rows[0].sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  ok('check')
  ok('verify', source)
  ok('restore', source)
  ok('verify')
  const file = join(cwd, a)
  assert.equal(readFileSync(file, 'utf8'), 'abc')
  const inode = statSync(file).ino
  assert.match(ok('restore', source), /新增文件 0/)
  assert.equal(statSync(file).ino, inode)
  assert.doesNotMatch(git('status', '--porcelain', '-uall'), /\.glb/)
})

test('缺文件、字节数和摘要不符均阻止整批写入，保留本地异版', t => {
  const { cwd, source, put, reject } = fixture(t)
  rmSync(join(source, b))
  reject('restore', source)
  for (const bad of ['too long', 'bad']) {
    put(join(source, b), bad)
    reject('restore', source)
  }
  put(join(source, b), 'xyz')
  put(join(cwd, b), 'old')
  reject('restore', source)
  assert.equal(readFileSync(join(cwd, b), 'utf8'), 'old')
  assert.ok(!existsSync(join(cwd, a)))
})

test('清单限制目录、后缀、大小写重名和摘要，拒绝路径穿越', t => {
  const { manifest, data, put, reject } = fixture(t)
  const [row] = JSON.parse(data)
  for (const path of ['../a.glb', '/a.glb', 'docs/blender/../a.glb', 'docs/blender/..\\a.glb',
    'docs/blender/.git/a.glb', 'docs/blender/a.mjs', 'other/a.glb', 'docs/blender/A.glb']) {
    put(manifest, JSON.stringify([row, { ...row, path }]))
    reject('check')
  }
  put(manifest, JSON.stringify([{ ...row, sha256: 'bad' }]))
  reject('check')
})

test('Git 未忽略或已跟踪资源时禁止还原', t => {
  const { source, ignore, cwd, put, reject, git } = fixture(t)
  put(ignore, '')
  reject('restore', source)
  put(join(cwd, b), 'xyz')
  git('add', '--', b)
  put(ignore, '/docs/blender/*.glb\n')
  reject('restore', source)
  assert.ok(!existsSync(join(cwd, a)))
})

test('拒绝源文件链接及目标目录链接，不写入外部目录', t => {
  const { source, cwd, reject } = fixture(t)
  rmSync(join(source, b))
  symlinkSync(join(source, a), join(source, b))
  reject('manifest', source)
  reject('restore', source)
  rmSync(join(source, b))
  writeFileSync(join(source, b), 'xyz')
  const outside = join(source, 'outside')
  mkdirSync(outside)
  symlinkSync(outside, join(cwd, 'docs'), 'dir')
  reject('restore', source)
  assert.ok(!existsSync(join(outside, 'blender')))
})
