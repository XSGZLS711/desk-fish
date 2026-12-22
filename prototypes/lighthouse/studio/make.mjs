// 在独立临时目录运行 Blender，向建模脚本传入动作共用的尺寸和经校验的原角色。
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {layout} from '../layout.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
const source=resolve(process.env.DESK_SOURCE||join(root,'../..'))
const actor=resolve(process.env.DESK_ACTOR||join(source,'docs/blender/tripo/standing/jiujiu-h35.glb'))
if(createHash('sha256').update(readFileSync(actor)).digest('hex')!=='7f7b2278e1e0b01caa5685d85566bf8687048f835b1b28dbb37ef347e7d02f55')throw Error('原精简角色输入不符')
const dir=process.env.STUDIO_TMP||mkdtempSync(join(tmpdir(),'atelier-'))
const home=join(dir,'blender-home'),tmp=join(dir,'blender-tmp')
for(const p of [home,tmp])mkdirSync(p,{recursive:true})
writeFileSync(join(tmp,'layout.json'),JSON.stringify(layout))
const blender=process.env.BLENDER_BIN||'/Applications/Blender.app/Contents/MacOS/Blender'
const guard=join(source,'docs/blender/tripo/background.sh')
const run=spawnSync('/bin/sh',[guard,'--offline-mode','--python',join(root,'studio/build.py'),'--','--layout',join(tmp,'layout.json'),'--actor',actor,...process.argv.slice(2)],{
  stdio:'inherit',cwd:root,env:{HOME:home,TMPDIR:tmp,BLENDER_BIN:blender,XDG_CACHE_HOME:join(home,"cache"),LANG:'en_US.UTF-8',PATH:'/usr/bin:/bin:/usr/sbin:/sbin',PYTHONDONTWRITEBYTECODE:'1',
  VECLIB_MAXIMUM_THREADS:'4',OPENBLAS_NUM_THREADS:'4',OMP_NUM_THREADS:'4',BLENDER_USER_CONFIG:join(home,'config'),BLENDER_USER_SCRIPTS:join(home,'scripts'),BLENDER_USER_DATAFILES:join(home,'data')}})
if(run.error)throw run.error
if(run.signal)console.error('后台进程中断',run.signal)
process.exitCode=run.status??1
