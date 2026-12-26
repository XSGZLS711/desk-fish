// 单页把模块一个个拆开装进网页，打开时再接上，桌面的 motion.mjs 只取用得着的几句。少取一句，页面就停在载入那里。
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

// 只接线，不运行。谁要的名字对面没有，接的时候就报错。
const link=`
  import vm from 'node:vm'
  import {readFileSync} from 'node:fs'
  const [,list]=readFileSync(process.argv[1],'utf8').match(/^const modules=(.*)$/m)
  const parts=JSON.parse(list).map((text,i)=>new vm.SourceTextModule(text,{identifier:String(i)}))
  await parts.at(-1).link(name=>parts[name.slice('$studio/'.length)])
  console.log(parts.length)
`
test('单页构建得出来，拆开的模块要的名字对面都有',t=>{
  const dir=mkdtempSync(join(tmpdir(),'lighthouse-')),page=join(dir,'page.html')
  t.after(()=>rmSync(dir,{recursive:true}))
  execFileSync(process.execPath,[fileURLToPath(new URL('../build.mjs',import.meta.url)),'--out='+page])
  const parts=execFileSync(process.execPath,['--experimental-vm-modules','--no-warnings','--input-type=module','-e',link,page],{encoding:'utf8'})
  assert.ok(+parts>100)
})
