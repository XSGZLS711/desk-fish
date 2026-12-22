// 书架上的鲸鱼在书桌和龟背竹后面，隔着家具够不到。门框以南的墙角摆一只同款小鲸鱼，
// 共用原网格和圈绒材质。软墩和鲸鱼都挂在房间里，随家具一起拾取和释放。
import { Float32BufferAttribute, LatheGeometry, TorusGeometry, Vector2 } from '../../spike3d/vendor/three.module.js'
import { group, solid } from '../../desktop3d/props.mjs'

export function placeCompanion(scene) {
  const shelf = scene.getObjectByName('Bookshelf')
  const original = shelf?.getObjectByName('蓝鲸布偶')
  if (!original) return
  const seat = group(shelf.parent, '鲸鱼软墩')
  seat.position.set(1.908, 0, 2.441)

  // 按绗缝间距收出浅凹槽。接缝和鲸鱼腹下压暗，共用柜中布盒的棉麻纹理。
  const linen = shelf.getObjectByName('布盒')?.material.map
  function cloth(color, profile, quilt = false) {
    const points = profile.map(([radius, y]) => new Vector2(radius, y))
    const mesh = new LatheGeometry(points, 96)
    const { position, uv } = mesh.attributes, colors = []
    for (let i = 0; i < position.count; i++) {
      const [r, y, shade = 1] = profile[i % profile.length]
      const stitch = quilt ? Math.cos(uv.getX(i) * 12 * Math.PI) ** 10 : 0
      const fade = shade * (1 - .14 * stitch)
      colors.push(fade, fade, fade)
      const size = 1 - .03 * stitch
      position.setXYZ(i, size * position.getX(i), y, size * position.getZ(i))
      uv.setXY(i, uv.getX(i) * 5, 5 * (y - r))
    }
    mesh.computeVertexNormals()
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3))
    const part = solid(seat, mesh, color, [0, 0, 0], true)
    part.material.map = linen
    part.castShadow = part.receiveShadow = true
  }
  cloth(0xe6a076, [[.117, 0, .54], [.139, .009], [.144, .035], [.136, .055]])
  cloth(0xa4c8ed, [[.105, .033, .53], [.155, .039, .75], [.175, .062], [.182, .116],
    [.181, .204], [.169, .29], [.156, .332], [.137, .355, .76], [.116, .356, .52]], true)
  cloth(0xffdbb5, [[.107, .334, .52], [.143, .341, .84], [.159, .369], [.161, .405],
    [.152, .43], [.132, .447], [.103, .454], [.075, .455, .89], [.046, .453, .57], [0, .451, .25]])
  const trim = solid(seat, new TorusGeometry(.161, .004, 8, 48), 0xd99774, [0, .39, 0])
  trim.rotation.x = Math.PI / 2

  // 书架上的原件仰着脸，只有尾巴贴着层板。让这只趴在软垫上，肚皮稍压入绒面。
  const whale = original.clone()
  whale.name = 'WelcomingWhale'
  whale.position.set(.070, .489, -.003)
  whale.rotation.set(-1.09, 1.34, 0, 'YXZ')
  whale.scale.multiplyScalar(.90)
  seat.add(whale)
}
