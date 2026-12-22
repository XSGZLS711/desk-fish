// 房间关掉以后把显存和位图还回去。相同的骨骼、材质或贴图只释放一次，
// 加载失败时没放进场景的那几件也从各自的根节点回收。
export function release(...roots) {
  const resources = new Set()
  const texture = t => { if (t?.isTexture) resources.add(t) }
  for (const root of roots) {
    texture(root?.background)
    texture(root?.environment)
    root?.traverse(node => {
      if (node.isLight) resources.add(node)
      if (node.geometry) resources.add(node.geometry)
      if (node.skeleton) resources.add(node.skeleton)
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!m || resources.has(m)) continue
        resources.add(m)
        Object.values(m).forEach(texture)
      }
    })
  }
  // 不同采样方式可以有各自的贴图对象，但底层位图仍然共用。
  const images = new Set()
  for (const item of resources) {
    if (item.isTexture && item.image?.close) images.add(item.image)
    item.dispose()
  }
  for (const image of images) image.close()
}

// 刚移除画布时 Chromium 可能还要合成最后一帧。场景和绘制器同步回收，
// 只给这张已显示的画布留 100 毫秒，再主动释放对应上下文，不等下一次绘制。
export function releaseContext(renderer, afterPresent) {
  const gl = renderer.getContext()
  if (gl.isContextLost()) return
  if (!afterPresent) renderer.forceContextLoss()
  else setTimeout(() => { if (!gl.isContextLost()) renderer.forceContextLoss() }, 100)
}
