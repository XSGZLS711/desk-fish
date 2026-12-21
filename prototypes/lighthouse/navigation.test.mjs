// 无窗口、无网络的样屋空间校核。按实际角色和桌凳站位检查双向改道、落脚高度和不可达点。
import test from 'node:test'
import assert from 'node:assert/strict'
import { canStand, clear, floorY, planWalk, planExit, exits } from './navigation.mjs'
import {layout} from './layout.mjs'
test('五处活动位置与起点双向可达，每段都避开家具',()=>{
  const points=[layout.start,...Object.values(layout.spots)]
  for(const a of points) for(const b of points) {
    const path=planWalk(a,b)
    assert.ok(path,JSON.stringify([a,b]))
    for(let j=1;j<path.length;j++) assert.ok(clear(path[j-1],path[j]))
  }
})
test('凳侧两点直线会蹭凳子，可从外侧绕过',()=>{
  const a={x:-1.34,z:.70}, b={x:-1.34,z:-.6}
  assert.equal(clear(a,b),false)
  for(const [p,q] of [[a,b],[b,a]]) {
    const path=planWalk(p,q)
    assert.ok(path.length>2)
    for(let j=1;j<path.length;j++) assert.ok(clear(path[j-1],path[j]))
  }
})
test('地毯有高度，步态不越界踩进书桌、床、窗座或软墩',()=>{
  assert.equal(floorY(.2,0),.008)
  assert.equal(floorY(.2,1.1),0)
  for(const p of [null,{},layout.desk,layout.bed,layout.stool,layout.plush,{x:0,z:-1.72},{x:0,z:99}]) {
    assert.equal(planWalk(layout.start,p),null)
  }
})
test('地板采样点均与房间中心连通，反向走动也能到达',()=>{
  const center={x:0,z:0}
  for(let i=-30;i<=30;i++) for(let j=-30;j<=30;j++) {
    const point={x:i*.076,z:j*.076}
    if(!canStand(point)) continue
    assert.ok(planWalk(center,point),JSON.stringify(point))
    assert.ok(planWalk(point,center),JSON.stringify(point))
  }
})

test('座位前沿只能单向离开，来回点击和中途改道都能到达，不开放穿过家具的捷径',()=>{
  const edges={bed:{x:1.245,z:-.064,yaw:-Math.PI/2},window:{x:-.645,z:-1.355,yaw:0},desk:{x:-1.704,z:-.214,yaw:-Math.PI}}
  for(const [site,edge] of Object.entries(edges)){
    assert.ok(canStand(exits[site]))
    assert.equal(canStand(edge),false)
    assert.equal(planWalk(layout.start,edge),null)
    assert.equal(planExit(site,edge,layout.bed),null)
    for(const dest of [...Object.values(layout.spots),layout.start,exits[site]]){
      const path=planExit(site,edge,dest)
      assert.ok(path?.length>=2)
      const step=path[1]
      assert.ok((step.x-edge.x)*Math.sin(edge.yaw)+(step.z-edge.z)*Math.cos(edge.yaw)>0)
      const goal=path.at(-1)
      assert.ok(Math.hypot(goal.x-dest.x,goal.z-dest.z)<.001)
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i]
        if(canStand(a))assert.ok(clear(a,b))
        const halfway={x:(a.x+b.x)/2,z:(a.z+b.z)/2,yaw:Math.atan2(b.x-a.x,b.z-a.z)}
        assert.ok(planExit(site,halfway,layout.start))
      }
    }
  }
})
