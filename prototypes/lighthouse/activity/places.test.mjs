// 平板和手机能放在哪，信匣、拉绳和星星灯站在哪儿够得着。每处都要走得到、退得出，东西不悬空也不互相压着。只算位置，不载入模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import '../motion/alias.mjs'
import {layout} from '../layout.mjs'
import {canStand,clear,planWalk} from '../navigation.mjs'
const {Vector3}=await import('three')
const {places,within,home,spotOf,allSpots,restingAt,reachWalk}=await import('./places.mjs')
const walk=reachWalk(planWalk),items=['tablet','phone']
// 放东西的地方，加上站着伸手去碰的信匣、拉绳和星星灯。
const reached=[...allSpots(),...Object.entries(within).map(([name,spot])=>({...spot,name}))]
const size={tablet:[.25,.197,.025],phone:[.081,.144,.015]}
const away=[layout.start,{x:0,z:.40},...Object.values(layout.spots)]
const named=spot=>[spot.name,spot.item].filter(Boolean).join(' ')
// 东西的八个角，屋子坐标。
const corners=spot=>{
  const turn=restingAt(spot),half=size[spot.item].map(n=>n/2)
  return [-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>
    new Vector3(x*half[0],y*half[1],z*half[2]).applyQuaternion(turn).add(new Vector3(...spot.at)))))
}
// 从上往下看，两个凸块在任何一条边的方向上能不能分开。
function apart(a,b) {
  const gap=axis=>{
    const [p,q]=[a,b].map(list=>list.map(c=>c.x*axis.x+c.z*axis.z))
    return Math.max(Math.min(...p)-Math.max(...q),Math.min(...q)-Math.max(...p))
  }
  const sides=[a,b].flatMap(list=>[1,2,4].map(i=>list[i].clone().sub(list[0]).setY(0)).filter(v=>v.length()>.004))
  return Math.max(...sides.flatMap(v=>[v.normalize(),new Vector3(v.z,0,-v.x)]).map(gap))
}

test('平板和手机在每个地方都有位置，平时各靠在画桌的木架上',()=>{
  assert.ok(home in places&&Object.keys(places).length>2,'随手一搁总要有别处可放')
  for(const name in places)for(const item of items)assert.ok(spotOf(name,item).at.every(Number.isFinite),name+' '+item)
  for(const item of items) {
    const {lean}=spotOf(home,item)
    assert.ok(lean>.2&&lean<.6,'架子上是斜靠着的')
  }
  assert.equal(spotOf('nowhere','tablet'),undefined)
})
test('东西搁在家具的台面上，不悬空也不陷进去',()=>{
  const top={desk:layout.desk.y,bed:layout.bed.y}
  for(const spot of allSpots()) {
    const gap=Math.min(...corners(spot).map(c=>c.y))-top[spot.on]
    // 架子的底板高约两厘米，床沿的被面略高过床垫。
    assert.ok(gap>-.012&&gap<(spot.name===home?.03:.02),named(spot)+' 底边离台面 '+gap.toFixed(3))
  }
})
test('平板和手机搁在同一处也不会叠着，只放得下一样的地方都标明了',()=>{
  for(const name in places) {
    const [tablet,phone]=items.map(item=>spotOf(name,item)),gap=apart(corners(tablet),corners(phone))
    if(tablet.only||phone.only)assert.ok(tablet.only&&phone.only,name+' 要两样都标')
    else assert.ok(gap>.01,name+' 两样东西离得太近 '+gap.toFixed(3))
  }
})
test('从屋里哪儿都走得到东西跟前，拿完退得回来，平时的路不会带她贴到家具上',()=>{
  for(const spot of reached) {
    const {stand}=spot,{back}=stand,step=Math.hypot(stand.x-back.x,stand.z-back.z)
    assert.ok(canStand(back),named(spot)+' 迈进去以前站不住')
    assert.ok(step<.45,named(spot)+' 最后这一步太大 '+step.toFixed(2))
    for(const from of away) {
      const there=walk(from,stand)
      assert.ok(there,named(spot)+' 走不过去 '+JSON.stringify(from))
      assert.deepEqual([there.at(-1).x,there.at(-1).z],[stand.x,stand.z])
      for(let i=1;i<there.length-1;i++)assert.ok(clear(there[i-1],there[i]),named(spot)+' 半路蹭到家具')
      const home=walk(stand,{x:from.x,z:from.z})
      assert.ok(home,named(spot)+' 退不出来 '+JSON.stringify(from))
      assert.deepEqual([home.at(-1).x,home.at(-1).z],[from.x,from.z])
    }
  }
})
test('退出来先朝后让半步再转身，拿完一样接着拿旁边那样也走得通',()=>{
  for(const spot of reached)if(!canStand(spot.stand)) {
    const {stand}=spot,[from,first]=walk(stand,layout.start)
    assert.equal(from,stand)
    const dx=first.x-stand.x,dz=first.z-stand.z,length=Math.hypot(dx,dz)
    assert.ok(length>.02&&length<=.171)
    assert.ok((dx*Math.sin(stand.yaw)+dz*Math.cos(stand.yaw))/length<-.999,named(spot)+' 没有朝正后方退')
    assert.ok(first.tread&&first.yaw===stand.yaw,'后退时身子还朝着家具')
  }
  for(const a of reached)for(const b of reached)if(a!==b) {
    const way=walk(a.stand,b.stand)
    assert.ok(way,named(a)+' 到 '+named(b))
    assert.deepEqual([way.at(-1).x,way.at(-1).z],[b.stand.x,b.stand.z])
    if(a.name!==b.name)continue
    // 同一处的另一样只差一两步，脸朝着家具横着挪，外侧的脚先迈。
    const {yaw}=a.stand,left=(b.stand.x-a.stand.x)*Math.cos(yaw)-(b.stand.z-a.stand.z)*Math.sin(yaw)
    assert.ok(way.length<4&&way.slice(1).every(p=>p.tread&&Math.abs(p.yaw-yaw)<.3&&p.lead===Math.sign(left)),named(a)+' 到 '+named(b)+' 不该转身')
  }
})
