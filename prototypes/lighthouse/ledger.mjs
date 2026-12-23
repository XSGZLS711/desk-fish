// 每帧认一遍屋里哪些东西没动。阴影的底图和画面的底图都靠它，两边各记各的账。

// 记一串数。换过一个，或者长短不一样，就是变了。
export function diary() {
  const log=[]
  let n=0,news=false
  const put=v=>{if(log[n]!==v){log[n]=v;news=true}n++}
  const close=()=>{
    if(log.length!==n){log.length=n;news=true}
    const was=news
    n=0;news=false
    return was
  }
  return {put,close}
}

// 一件东西摆在哪、什么形状、用哪种材质。
export function shape(o,put) {
  const {geometry:g,material}=o,p=g.attributes.position
  for(const v of o.matrixWorld.elements)put(v)
  put(g.id);put((p.data??p).version);put(g.index?.version);put(g.drawRange.start);put(g.drawRange.count)
  put(o.count);put(o.instanceMatrix?.version)
  for(const m of Array.isArray(material)?material:[material]){put(m.id);put(m.visible)}
  for(const v of o.morphTargetInfluences??[])put(v)
}

// 分成不动的和会动的两层，标在图层上。返回一个函数，每帧叫一次，得到版本号：不动的那一层添了、少了或者变过样，号就变。
// picks 挑出要管的，alive 挑出一直算会动的，look 写下一件东西的样子。
// 停稳 rest 帧才算不动，每 batch 帧收一批。停了又动的下回多等一倍，最多等一分钟。走走停停的就留在外面，省得为它反复重画整张底。
export function ledger({layers:[still,moving],picks,alive,look=shape,rest=90,batch=30}) {
  const known=new Map()
  let frame=0,version=1
  const put=(o,r,on)=>{
    if(r.still===on)return
    if(r.still||on)version++
    if(r.still)r.wait=Math.min(r.wait*2,1800)
    r.still=on
    o.layers.disable(on?moving:still);o.layers.enable(on?still:moving)
  }
  function visit(o,hurry) {
    // 藏起来的不画，和引擎的规矩一样，连同它下面的都跳过。
    if(!o.visible)return
    if((o.isMesh||o.isLine||o.isPoints||o.isSprite)&&picks(o)){
      const fresh=!known.has(o)
      if(fresh)known.set(o,{log:diary(),at:frame,wait:rest})
      const r=known.get(o)
      if(alive(o))put(o,r,false)
      else{
        look(o,r.log.put)
        const news=r.log.close()
        if(news)r.at=frame
        // 刚开门时先都当不动的，下一帧就知道哪些在动。后来才出现的先当会动的。
        if(fresh)put(o,r,hurry||frame===1)
        else if(news)put(o,r,false)
        else if(!r.still&&(hurry||frame%batch===0&&frame-r.at>=r.wait))put(o,r,true)
      }
      r.seen=frame
    }
    for(const child of o.children)visit(child,hurry)
  }
  // hurry 是手头没有底图要护着，停一帧就收进来，不用等。
  return (scene,hurry=false)=>{
    frame++
    visit(scene,hurry)
    for(const [o,r] of known)if(r.seen!==frame){known.delete(o);if(r.still)version++}
    return version
  }
}
