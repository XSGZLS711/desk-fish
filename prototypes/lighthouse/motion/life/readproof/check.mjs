// 用同一个动作回归断言检查新旧真网格日志。起终握拳碰衣的原角色问题由 idle.mjs 单独检验。
// 交给脚本的日志需要覆盖取书、托书、翻页、还书，采样点见“复核.md”。
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const file=process.argv[2]??new URL('../proof/final-full.log',import.meta.url)
const rows=readFileSync(file,'utf8').trim().split('\n').map(line=>{
  const [data,contacts]=line.split('|')
  const p=data.trim().split(/\s+/)
  assert.equal(p.length,17,'缺少指腹或书皮距离数据')
  const t=Number(p[0])
  assert.ok(Number.isFinite(t))
  return {t,left:+p[5],right:+p[12],index:+p[15],turn:+p[2],
    hits:contacts.trim().split(/\s+/).filter(k=>/^[LR]×|^[LR]袖×(页|封|书边|内页|扣|垫|毯|枕)/.test(k))}
})
const faults=[]
const meet=(a,b,test,what)=>{
 const chosen=rows.filter(r=>r.t>=a&&r.t<=b)
 if(!chosen.length||!chosen.some(test))faults.push(what)
}
const bad=rows.filter(r=>r.t>=2&&r.t<=28&&r.hits.length)
if(bad.length)faults.push('离垫前相交 '+bad.length+' 帧，首个 '+bad[0].t+'s '+bad[0].hits.join(' '))
meet(5.6,6,r=>!r.hits.length,'取书前未让开前裙')
meet(6.87,7,r=>r.left<2,'书已抬起，左手离封底过远')
meet(7.6,8.35,r=>r.left<2&&r.right<2,'未实现两手共同持书')
meet(18.6,18.7,r=>r.turn>.3&&r.turn<.7&&r.index<2,'中缝处食指未跟随活动页')
meet(23.5,23.65,r=>r.left<2&&r.right<2&&r.turn===0,'还书时未能先翻回再用两手移书')
assert.equal(faults.length,0,faults.join('\n'))
console.log('通过',rows.length,'帧。含分段接触点与读书主过程逐帧求交。')
