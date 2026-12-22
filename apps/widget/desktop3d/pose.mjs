// 用站姿工程里的骨骼和持平板动作。空手时照原样站着，见 stand.mjs，拿起道具时坐下。坐姿只在内存中调整，保留原始站姿文件。
import {
  AnimationMixer, Euler, Float32BufferAttribute, Mesh, Quaternion, SphereGeometry, Vector3,
} from '../spike3d/vendor/three.module.js'
import { shapeHair } from './hair.mjs'
import { eyelidClosure, smooth } from './motion.mjs'
import { bedding, bedside } from './sleep.mjs'
import { flatHand, handLibrary } from './desk-hands.mjs'
import { study } from './translation.mjs'
import { pool } from './tide.mjs'
import { viewing, scroll, swipeFingers } from './viewing.mjs'
import { quietArms } from './quiet.mjs'
import { standing } from './stand.mjs'
import { devices } from './devices.mjs'
import { foam } from './foam.mjs'

const point = (x, y, z) => new Vector3(x, y, z)
const rotate = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))
const position = (o) => o.getWorldPosition(new Vector3())
const orientation = (o) => o.getWorldQuaternion(new Quaternion())
const direction = (v, w) => new Quaternion().setFromUnitVectors(v.clone().normalize(), w.clone().normalize())
const turn = (o, q) => o.quaternion.copy(orientation(o.parent).invert().multiply(q))
const move = (o, p) => o.position.copy(o.parent.worldToLocal(p.clone()))

// 网格按坐下的样子摆，裙边沿两膝上方摊开。垂下来、提起来的样子各存成一份形变，一起移动内衬、围裙和刺绣。
function drape(mesh) {
  const cloth = /^(02__|05__|06__|24__|围裙_)/.test(mesh.name)
  const thighs = /^(10__|12__)/.test(mesh.name)
  if (!cloth && !thighs) return
  const g = mesh.geometry
  const p = g.attributes.position
  const pair = cloth && new Float32Array(p.count * 3)
  const knees = cloth && [new Float32Array(pair.length), new Float32Array(pair.length)]
  const lap = cloth && new Float32Array(pair.length)
  const apron = cloth && new Float32Array(pair.length)
  const pinched = cloth && [new Float32Array(pair.length), new Float32Array(pair.length)]
  // 站着时裙子就是建模时垂下来的样子，明暗也用原来的法线。
  const hanging = cloth && [p.array.slice(), g.attributes.normal.array.slice()]
  for (let i = 0; i < p.count; ++i) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const edge = smooth((-y - .55) / 1.38)
    if (thighs) {
      const amount = .28 * smooth((y + 2.07) / .59)
      p.setXYZ(i, x + ((mesh.name.startsWith('10__') ? 1 : -1) * .34 - x) * amount, y, z + (.43 - z) * amount)
    } else {
      const front = smooth((z - .52) / .71)
      const overKnee = Math.exp(-(((x - .055) / .50) ** 2))
      const raise = .065 + front * (.11 + .75 * overKnee)
      p.setXYZ(i, x * (1 + .14 * edge), y + raise * edge, z + edge * front * (.29 - .40 * overKnee))
      // 双膝放平时，把跷腿撑起的前摆放下来，沿两个膝盖向前铺开。
      const spread = 1 - smooth((Math.abs(x) - .38) / .63)
      pair[3 * i + 1] = edge * front * (.06 * spread - .75 * overKnee)
      pair[3 * i + 2] = edge * front * (.40 * overKnee + .484 * spread)
      // 平板下沿压住围裙时，裙褶、内衬、花边一起下沉，避免深色裙布从白围裙中露出。
      apron[3 * i + 1] = -.105 * front
      // 小电脑从腿前滑过来，先压平前摆的褶，再把机身搁在两膝间。
      lap[3 * i + 1] = -.216 * smooth((z - .44) / .58)
      // 两脚躲水时一先一后屈膝，裙褶、内衬和围裙分别沿同一侧膝盖向前鼓起。
      for (let j = 0; j < 2; ++j) {
        const weight = front * smooth((-y - .65) / .87) * Math.exp(-(((x - (j ? -.44 : .61)) / .53) ** 2))
        knees[j][3 * i + 1] = .28 * weight
        knees[j][3 * i + 2] = .44 * weight
      }
      // 屈膝礼时捏住裙子两侧往外提。指尖处跟得最紧，下面的裙褶、花边和内衬一起张开。
      pinched.forEach((delta, j) => {
        const sign = j ? -1 : 1
        const near = smooth((sign * x - .2) / .8) * smooth((-y - .68) / .62) * Math.exp(-Math.hypot(z - .7, .12) / .55)
        delta.set([sign * .42 * near, .32 * near, .03 * near], 3 * i)
      })
    }
  }
  p.needsUpdate = true
  g.computeVertexNormals()
  g.computeBoundingSphere()
  if (cloth) {
    const normals = g.attributes.normal
    for (let i = 0; i < pair.length; i++) {
      hanging[0][i] -= p.array[i]
      hanging[1][i] -= normals.array[i]
    }
    const shapes = [pair, ...knees, lap, apron, ...pinched]
    // 只有垂下来的裙子换了法线，其余几份共用一份零。
    const unchanged = new Float32BufferAttribute(new Float32Array(pair.length), 3)
    g.morphTargetsRelative = true
    g.morphAttributes.position = [...shapes, hanging[0]].map(a => new Float32BufferAttribute(a, 3))
    g.morphAttributes.normal = [...shapes.map(() => unchanged), new Float32BufferAttribute(hanging[1], 3)]
    mesh.updateMorphTargets()
    return true
  }
}

// 这副模型的眉毛和两侧刘海共用网格。按眉弓所在的窄带取权重，避免整束头发随眉毛移动。
function brows(mesh) {
  const g = mesh.geometry
  const p = g.attributes.position
  const delta = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i) * 200)
    const y = 701 - p.getY(i) * 200
    const z = p.getZ(i) * 200
    const arch = 428 + .0032 * (x - 68) ** 2
    const depth = 310 - .004 * (x - 40) ** 2
    const weight = smooth((x - 33) / 17) * smooth((156 - x) / 50) *
      smooth((14 - Math.abs(y - arch)) / 10) * smooth((22 - Math.abs(z - depth)) / 13)
    delta[i * 3 + 1] = weight * .046
  }
  g.morphTargetsRelative = true
  g.morphAttributes.position = [new Float32BufferAttribute(delta, 3)]
  mesh.updateMorphTargets()
}

// 右肘弯起来用触控板或写到纸边时，袖口顺着上臂向肩膀堆起。肩缝保持原位。
function gatherSleeve(mesh, rest) {
  const g = mesh.geometry, vertices = g.attributes.position
  const shoulder = rest.UpperArmR.p
  const axis = rest.ForearmR.p.clone().sub(shoulder).normalize()
  const delta = new Float32Array(vertices.count * 3)
  const v = point()
  for (let i = 0; i < vertices.count; i++) {
    v.fromBufferAttribute(vertices, i).sub(shoulder)
    const along = v.dot(axis)
    const cuff = smooth((along - .07) / .48)
    v.addScaledVector(axis, -along).multiplyScalar(-.12 * cuff)
      .addScaledVector(axis, -.127 * cuff).toArray(delta, i * 3)
  }
  g.morphTargetsRelative = true
  g.morphAttributes.position = [new Float32BufferAttribute(delta, 3)]
  mesh.updateMorphTargets()
  return (shoulder, elbow, hand, weight) => {
    const angle = shoulder.sub(elbow).angleTo(hand.sub(elbow))
    mesh.morphTargetInfluences[0] = weight * smooth((1.39 - angle) / .53)
  }
}

// 举高手臂时，泡袖会从衣身的袖窿上抬开，腋下露出一道缝。垫一小块同色衬布，平时藏在泡袖里。
function lining(root, spine) {
  const ball = new SphereGeometry(1, 24, 16)
  // 衣身的颜色存在顶点上，衬布取同一种水手蓝。
  const navy = Array.from({ length: ball.attributes.position.count }, () => [.038, .04, .15, 1]).flat()
  ball.setAttribute('color', new Float32BufferAttribute(navy, 4))
  for (const [name, sign] of [['33__左侧衣身', 1], ['34__右侧衣身', -1]]) {
    const cloth = new Mesh(ball, root.getObjectByName(name).material)
    cloth.name = '腋下衬布'
    cloth.position.set(sign * .5, 0, .5)
    cloth.scale.set(.105, .23, .26)
    root.add(cloth)
    cloth.updateWorldMatrix(true, false)
    spine.attach(cloth)
  }
}

export function seated(gltf, models) {
  const root = gltf.scene
  const bones = {}, rest = {}, face = [], eyebrows = [], skirt = []
  root.updateMatrixWorld(true)
  root.traverse(o => {
    if (o.isSkinnedMesh) {
      if (drape(o)) skirt.push(o)
      o.frustumCulled = false
      if (/^(03|27)__/.test(o.name)) {
        brows(o)
        eyebrows.push(o)
      } else if (o.morphTargetDictionary && ('闭眼' in o.morphTargetDictionary || '看平板' in o.morphTargetDictionary)) face.push(o)
      // 眉弓与鬓角共用网格，先按原坐标取眉弓权重。
      shapeHair(o)
    }
    if (!o.isBone) return
    bones[o.name] = o
    rest[o.name] = { q: orientation(o), p: position(o) }
  })
  const tablet = root.getObjectByName('Tablet')
  const sleeve = gatherSleeve(root.getObjectByName('21__右泡袖'), rest)
  const rightLock = root.getObjectByName('07__右鬓角')
  const nest = bedding(root)
  const desk = study(root)
  const useDevice = devices(root, models)
  const water = pool(root)
  const froth = foam(root, bones.Head)
  lining(root, bones.Spine)
  const mixer = new AnimationMixer(root)
  mixer.clipAction(gltf.animations.find(a => a.name === 'Watching')).play()
  mixer.setTime(0)
  root.updateMatrixWorld(true)
  const base = {}
  for (const [key, bone] of Object.entries(bones)) base[key] = orientation(bone)
  // 每次从持平板时的指节角度计算，松开以后手指能完全复原。
  const fingers = []
  // 持板手本身已经弯曲。揉眼时食指略伸直，余下三指依次多弯一点，拇指收进掌侧。
  // 每行依次是两节指骨的轻握角和伸展角、张手时的侧向角、触脸时的弯曲比例。
  const gesture = {
    Index:  [1.0, .96, -.41, -.36, .18, -.025],
    Middle: [.95, .99, -.57, -.38, .105, .11],
    Ring:   [1.07, 1.12, -.31, -.33, -.05, .18],
    Little: [1.49, 1.11, .04, -.35, -.21, .2],
    Thumb:  [.05, .06, -.15, -.08, .14, .62],
  }
  for (const side of ['L', 'R']) {
    const palm = base['Hand' + side]
    for (const finger of ['Index', 'Middle', 'Ring', 'Little', 'Thumb']) {
      for (const joint of ['01', '02']) {
        const name = finger + joint + side
        const sign = side === 'L' ? 1 : -1
        const thumb = finger === 'Thumb'
        const local = base[name].clone().invert().multiply(palm)
        const axis = (thumb ? point(-.53, sign * .75, sign * .41).normalize() : point(0, 0, -sign)).applyQuaternion(local)
        const bone = bones[name]
        const spread = point(1, 0, 0).applyQuaternion(local)
        const across = point(0, sign, 0).applyQuaternion(local)
        const tuck = thumb ? point(0, 0, sign).applyQuaternion(local) : null
        const j = joint === '01' ? 0 : 1
        const angles = gesture[finger]
        fingers.push({ bone, axis, spread, across, side, rest: bone.quaternion.clone(),
          tuck, bend: j ? .1 : .22, soften: angles[5],
          thumbTurn: thumb ? (j ? 1.17 : .50) : (j ? 0 : -.24),
          curl: angles[j], open: angles[j + 2], fan: j ? 0 : angles[4] })
      }
    }
  }
  const deskHands = handLibrary(bones, base)
  const padPos = position(tablet), padRot = orientation(tablet)
  const origin = position(bones.Spine)
  const left = ['UpperArmL', 'ForearmL', 'HandL'].map(n => position(bones[n]))
  const upper = left[0].distanceTo(left[1]), lower = left[1].distanceTo(left[2])
  const hand = tablet.worldToLocal(left[2].clone())
  const grips = { L: hand, R: tablet.worldToLocal(position(bones.HandR)) }
  const watch = viewing(tablet, grips)
  const stand = standing(bones, rest)
  const segment = (a, b, v) => direction(rest[b].p.clone().sub(rest[a].p), v).multiply(rest[a].q)
  function leg(side, hip, knee, delta, foot, body, wave) {
    const sign = side === 'L' ? 1 : -1
    hip.lerp(point(sign * .32, -1.33, .48), body)
    knee.lerp(point(sign * .409, -1.58, 1.55), body)
    delta.lerp(point(sign * .126, -.87, .31), body)
    foot.slerp(rotate(-.235, sign * .15, -sign * .12), body)
    // 平板换手机时仍坐在原处。即使临时改了目的地，两段也沿用这一副坐姿。
    if (wave?.perch && body) {
      const left = side === 'L'
      hip.lerp(left ? point(.35, -1.36, .44) : point(-.29, -1.32, .61), wave.perch)
      knee.lerp(left ? point(-.09, -1.8, 1.43) : point(.185, -1.43, 1.62), wave.perch)
      delta.lerp(left ? point(-.235, -.95, .005) : point(.56, -Math.cos(.29), Math.sin(.29)), wave.perch)
      foot.slerp(left ? rotate(.12, -.31, -.075) : rotate(-.12, .35, .13), wave.perch)
    }
    if (wave) {
      const lift = side === 'L' ? wave.liftL : wave.liftR
      knee.y += .28 * lift
      knee.x += .092 * sign * lift
      delta.applyQuaternion(rotate(-.69 * lift, .17 * sign * lift, .15 * sign * lift))
      foot.premultiply(rotate(-.67 * lift, .11 * sign * lift, -.17 * sign * lift))
    }
    const thigh = 'Thigh' + side, shin = 'Shin' + side, shoe = 'Foot' + side
    move(bones[thigh], hip)
    turn(bones[thigh], segment(thigh, shin, knee.clone().sub(hip)))
    turn(bones[shin], segment(shin, shoe, delta))
    turn(bones[shoe], foot.multiply(rest[shoe].q))
  }
  // 保持上下臂长度，用肘部的朝向选取弯曲方向。左右臂在站姿里互为镜像。
  function hold(side, wrist, pole, palm, weight = 1, ease = 0, support) {
    const arm = bones['UpperArm' + side], elbow = bones['Forearm' + side], hand = bones['Hand' + side]
    const shoulder = position(arm)
    const along = wrist.clone().sub(shoulder)
    const limit = upper + lower - .0001
    let d = Math.max(upper - lower + .0001, Math.min(limit, along.length()))
    // 接近伸直时逐渐减速，避免手腕越过臂长的那一帧肘部弹直。
    if (ease > 0 && along.length() > limit - ease) {
      d = limit - ease * Math.exp((limit - ease - along.length()) / ease)
    }
    along.normalize()
    const r = (d * d + upper * upper - lower * lower) / (2 * d)
    pole.addScaledVector(along, -along.dot(pole)).normalize()
    // 肘关节绕肩腕连线转动。书写时从这个圆上取前臂搭住桌沿的位置，
    // 靠近伸直时平滑退到可达范围；抬笔和离桌时逐渐解除支撑。
    const radius = Math.sqrt(Math.max(0, upper * upper - r * r))
    if (support && radius > .001) {
      const { normal, height, weight } = support
      const up = normal.clone().addScaledVector(along, -along.dot(normal))
      const y = (height - normal.dot(shoulder) - r * normal.dot(along)) / (radius * up.length())
      const outward = point().crossVectors(along, up).normalize().multiplyScalar(side === 'R' ? 1 : -1)
      const h = Math.min(.99, Math.max(-.99, y))
      const brace = up.normalize().multiplyScalar(h).addScaledVector(outward, Math.sqrt(1 - h * h))
      pole.lerp(brace, weight).normalize()
    }
    const bend = along.clone().multiplyScalar(r).addScaledVector(pole, radius)
    const fore = along.multiplyScalar(d).sub(bend)
    const armQ = orientation(arm), elbowQ = orientation(elbow)
    const targetArm = direction(position(elbow).sub(shoulder), bend).multiply(armQ)
    const targetElbow = direction(position(hand).sub(position(elbow)), fore).multiply(elbowQ)
    turn(arm, armQ.slerp(targetArm, weight))
    turn(elbow, elbowQ.slerp(targetElbow, weight))
    // 手腕绕过抱枕时，目标朝向偶尔和小臂几乎垂直。让手掌跟着小臂顺势转动。
    const forward = point(0, 1, 0).applyQuaternion(palm)
    const angle = forward.angleTo(fore)
    if (angle > .6 && ease > 0) {
      const cap = .6 + .22 * (1 - Math.exp((.6 - angle) / .22))
      palm.premultiply(new Quaternion().slerp(direction(forward, fore), (1 - cap / angle) * smooth(ease / .054)))
    }
    turn(hand, palm)
  }
  return (t, p) => {
    const { look, kick, breath, flick, sleep, snuggle, script, bed, travel } = p
    // 待机小动作的量，见 quiet.mjs 的 still。其余活动没有这些键。
    const { calm = 0, lean = 0, twist = 0, bend = 0, hairX = 0, hairY = 0, hairZ = 0,
      tipX = 0, tipY = 0, tipZ = 0, tuftX = 0, tuftZ = 0 } = p
    const { bodies = 0, arms = 0, release = 0, tracking = 0, bob = 0, wave } = travel ?? {}
    const { rise = 0, stretch = 0, reachR = 0, nod = 0, hand = 0, cover = 0, brush = 0, yawn = 0 } = bed ?? {}
    const sway = (1 - calm) * (1 - bodies) * (sleep ? .33 * Math.sin(t * .87) : Math.sin(t * 1.33))
    const soft = (1 - calm) * (1 - bodies) * (sleep ? .28 * Math.sin(t * 1.37 - .24) : Math.sin(t * 2.26))
    root.position.set(0, 0, 0)
    // 空手时站着，坐到浪上后才和别的活动用同一副坐姿。浪刚到时身体先动，脚留在原处，被托起来以后才离地。
    const float = Math.max(0, (bodies - .15) / .85), lifted = float * float * (2 - float)
    const upright = p.quiet ? 1 - lifted : 0
    const carried = point(.16 * bodies + .108 * (wave?.glance ?? 0), .083 * bob - .046 * bodies + (wave?.spring ?? 0), 0)
    stand.pelvis(p, upright, carried)
    const device = p.phone || p.laptop
    tablet.visible = !sleep && !script && !device && !p.quiet && release < 1
    nest(p)
    const wrists = desk(p)
    // 上半身和道具绕同一个支点移动，让握持的手留在边框上。
    const torso = sleep ? rotate(.067 - .026 * breath, .12, .168 + .027 * snuggle)
      : p.laptop ? rotate(.04 + .042 * p.compose - .1 * p.lift, .107, .014 * soft)
      : script ? rotate(.036 - .021 * breath - .078 * script.think, .126, -.013 + .011 * soft)
      : p.quiet ? rotate(-.02 - .009 * look - .012 * breath, .014 * sway, .006 * soft - .3 * p.shift)
      : rotate(-.122 - .009 * look + .011 * breath, .021 * sway, -.018 + .009 * soft)
    if (script) {
      const send = (script.forward ?? 0) * (1 - (travel?.grip ?? 0))
      torso.premultiply(rotate(.032 * send, .038 * (script.fetch ?? 0), -.022 * send))
    }
    if (bed) torso.slerp(rotate(-.091 + .073 * nod - .135 * stretch - .018 * breath, .166, -.041 - .075 * stretch), rise)
    if (lean || twist || bend) torso.premultiply(rotate(lean, twist, bend))
    torso.slerp(rotate(-.104, .202, 0), bodies)
    if (wave) torso.premultiply(rotate(-.117 * wave.tuck, .081 * wave.glance, wave.tilt))
    turn(bones.Spine, torso.clone().multiply(base.Spine))
    for (const [name, side] of [['ClavicleL', 1], ['ClavicleR', -1]]) {
      const reach = p.quiet ? (side > 0 ? p.cheerL + p.shrugL : p.cheerR + p.shrugR) * (1 - arms) : side > 0 ? stretch : reachR
      const hug = sleep ? (1 - arms) * (1 - reach) * (side > 0 ? (1 - hand) * (1 - brush) : 1) : 0
      const shoulder = rotate(0, -side * ((.34 + .145 * rise) * hug + .30 * reach), side * (.334 * reach - .13 * hug))
      turn(bones[name], torso.clone().multiply(shoulder).multiply(base[name]))
    }
    move(tablet, padPos.clone().sub(origin).applyQuaternion(torso).add(origin))
    turn(tablet, torso.clone().multiply(padRot))
    const readingGrip = tablet.visible && watch(p)
    if (tablet.visible && travel) {
      // 双手先轻抬一下。外侧一角先划进水里，返回时翻正，落到掌心才松肩。
      const arc = Math.sin(Math.PI * release)
      const tip = smooth((release - .07) / .88)
      // 手臂往前送，先越过翘着的膝盖和荷叶边，再让底角往下沉。
      const forward = smooth((release + .088 * arms) / .44)
      tablet.position.add(point(.52 * release + .12 * arc,
        .104 * Math.sin(Math.PI * arms) - 3.44 * release, 1.54 * forward))
      tablet.rotateX(-.72 * tip)
      tablet.rotateZ(-.42 * tip - (travel.arriving ? .19 * arc : 0))
      if (wave.perch) {
        // 左手留给手机，平板越过双膝后沿画面左边滑入水面。
        const slide = smooth((release - .21) / .76)
        tablet.position.x -= 1.14 * slide
        tablet.rotateZ(.66 * slide)
      }
      if (travel.arriving) tablet.position.y -= .056 * Math.sin(Math.PI * smooth(arms / .47))
      tablet.rotateY(.33 * arc)
    }
    for (const name of ['UpperArmL', 'ForearmL', 'HandL', 'UpperArmR', 'ForearmR', 'HandR']) turn(bones[name], torso.clone().multiply(base[name]))
    // 先松开、绕开抱枕两侧，再收手。换场中点的腕、肘和肩在每一种坐姿下完全一致。
    const rest = { R: p.phone ? 1 - smooth(p.compose / .78) : 0, L: 0 }
    const pad = !device && !sleep && !script && !p.quiet
    function releaseHand(side, wrist, pole, palm, weight = 1, ease = 0) {
      const arms = travel?.['catch' + side] ?? 0
      const sign = side === 'L' ? 1 : -1
      const arc = Math.sin(arms * Math.PI)
      if (arms) {
        // 让右手先找到支点。左手多送一小段，随后才转腕，避免两肘同时张开停在空中。
        const right = side === 'R'
        const knee = script || p.laptop ? travel.clear
          : sleep ? smooth((bodies - .14) / .8)
          : p.quiet ? arms : smooth((release - (right ? .055 : .20)) / (right ? .48 : .61))
        rest[side] += (1 - rest[side]) * knee
        const guide = tracking * sign
        const reach = Math.max(0, guide)
        const recoil = side === 'L' ? wave.liftR : wave.liftL
        // 送出去的那只手多跟一会，另一只先落到膝边。浪经过才提腕让开。
        const free = point(sign * (1.03 - .067 * sign + .36 * reach + .16 * recoil),
          -.73 - .12 * sign + .23 * reach + .74 * recoil + .18 * wave.surprise, 1.3 + .16 * reach)
        // 左膝抬高时，先让掌心离开围裙，等道具回到手边再放下。
        if (side === 'L') free.y += .2 * release
        if (sleep) {
          free.x += sign * .32 * (1 - release)
          free.y += .48 * (1 - release)
        } else if (script) {
          // 左手压着书桌近身的一边，桌面一动就往回收，避开右边那一摞原稿。
          free.y += (side === 'L' ? .75 : .423) * (1 - release)
          if (side === 'L') free.lerp(point(.715 + .42 * travel.slide, -.251, 1.12 + .86 * travel.slide), travel.push)
        } else if (p.laptop) {
          free.set(sign * (right ? 1.24 : 1.31), right ? -.15 : -.35, right ? 1.22 : 1.09)
        } else if (p.quiet || p.phone) {
          free.set(sign * (p.phone ? 1.014 : .728), -.63 + .103 * recoil, 1.29)
        } else {
          // 先顺着平板的左右边框向外松手，拇指让开以后平板才往下走。
          const grip = grips[side].clone()
          grip.x += sign * (right && travel.arriving ? .61 : .43) * smooth(arms / .46)
          free.set(sign * .96, right ? -.70 : -.55, 1.23)
          free.lerp(tablet.localToWorld(grip), 1 - smooth((arms - .27) / .59))
        }
        // 浪到时右手先按住裙摆，左手晚一点收，在身侧保持平衡。
        // 不论去向，交接点两边使用同一个腕位，折返时也沿原路。
        const lap = side === 'R' ? point(-.681, -.74 + .105 * wave.liftR, 1.217 + .09 * wave.liftR)
          : point(.88 + .056 * wave.liftL, -.865 + .167 * wave.liftL, 1.199)
        // 盘腿时裙褶拱得更高。随膝盖放下手掌，给伸在最前的拇指留出厚度。
        lap.y += (right ? .019 : .047) + (sleep ? .39 : .135) * (1 - bodies)
        if (wave.perch) lap.lerp(point(right ? -.71 : .77, (right ? -.724 : -.731) + .075 * recoil, 1.235), wave.perch)
        if (wave.perch && (sleep || script || p.laptop)) lap.y += .245 * Math.sin(Math.PI * wave.perch)
        free.lerp(lap, knee)
        const idle = right && p.phone ? 1 - smooth(p.compose / .78) : 0
        if (idle) free.lerp(wrist, idle * (1 - knee))
        wrist.lerp(free, arms)
        wrist.x += sign * arc * (sleep ? .29 : pad ? .155 : script ? .05 : .08) * (1 - idle)
        if (pad) {
          // 边框先让过右食指，再让过左手小指，避开向前倾斜的屏幕。
          wrist.x += sign * (right ? .064 : .021) * Math.sin(Math.PI * smooth(arms / .58))
          if (!right) wrist.x += .055 * Math.sin(Math.PI * smooth((arms - .27) / .67))
        }
        wrist.y += arc * (sleep ? .101 : .061) * (1 - idle)
        if (script || sleep) wrist.z += arc * .12
        if (p.laptop && right) wrist.y += .097 * arc
        if (sleep && side === 'L') {
          const clearTail = arms * (1 - smooth(release / .59))
          wrist.x += .225 * clearTail
          wrist.y += (travel.arriving ? .54 : .39) * clearTail
        }
        if (script && side === 'L') {
          // 原稿右边还有一摞纸，手先抬高并往身前收，桌沿经过后才放低。
          const clearStack = travel.lift * (1 - travel.slide) * (1 - travel.push)
          wrist.y += .33 * clearStack
          wrist.z -= .11 * clearStack
        }
        pole.lerp(point(sign * .93, -.65, .26), arms)
        const relax = side === 'R' ? rotate(-.12 - .23 * guide, .26, .09) : rotate(-.21 - .2 * guide, .18, -.28)
        relax.premultiply(rotate(-.39 * recoil, .055 * wave.glance, sign * .225 * recoil))
        if (side === 'L' && script) relax.slerp(rotate(-.57, -.18, .549), travel.push)
        const softPalm = relax.multiply(base['Hand' + side])
        const turnOver = pad || p.phone ? rest[side] + (1 - rest[side]) * .77 * smooth((arms - .29) / .71) : rest[side]
        softPalm.slerp(flatHand(side, right ? .72 : .37), turnOver)
        palm.slerp(softPalm, arms)
      }
      const support = wrists?.support(side, arms)
      hold(side, wrist, pole, palm, weight, ease + arms * (.075 - ease), support)
    }
    useDevice(p, base, releaseHand)
    if (script) {
      releaseHand('R', wrists.writing, point(-1, -.65 + .43 * wrists.arch, .17), wrists.right)
      releaseHand('L', wrists.reading, point(1, -.58 + .28 * wrists.raise, .07), wrists.left)
    } else if (!sleep && !p.quiet && !device) {
      if (readingGrip) for (const side of ['L', 'R']) {
        const pole = position(bones['Forearm' + side]).sub(position(bones['UpperArm' + side]))
        hold(side, readingGrip.wrist(side), pole, readingGrip.turn.clone().multiply(orientation(bones['Hand' + side])))
      }
      if (p.reach > .0001) scroll(p, { tablet, hand: grips.L, bones, hold })
      if (arms || travel?.catchL || travel?.catchR) for (const side of ['L', 'R']) {
        const hand = bones['Hand' + side]
        releaseHand(side, position(hand), point(side === 'L' ? 1 : -1, -.7, .2), orientation(hand), smooth(travel['catch' + side] * 3))
      }
    }
    const head = sleep ? rotate(-.084 - .024 * breath + .047 * snuggle, .34, .344 + .052 * snuggle + .013 * breath)
      : rotate(.032 - .28 * look - .019 * p.notice + .025 * p.delight + .037 * p.focus + .018 * soft + .028 * p.reach,
      .013 * sway + .399 * look, -.017 - .036 * look - .059 * p.joy + .014 * breath)
    // 原始持板动作已经低着头。近读用眼神，转头慢半拍，抬眼交流时保留原视线。
    if (!sleep && !p.quiet && !script) {
      const lift = device ? (p.phone ? .075 + .036 * p.read : .133 + .055 * p.read - .037 * p.compose)
        : .136 + .032 * (p.cradle ?? 0) + .063 * p.reach * p.swipe
      head.premultiply(rotate(-lift * (1 - look), .05 * p.reach * (1 - p.swipe), -.038 * p.reach))
    }
    if (script) {
      const { check, think, progress, present = 0, nod = 0, diary = 0, draw = 0 } = script
      const trace = (script.u ?? .5) - .5
      head.premultiply(rotate(-.134 - .17 * think - .138 * present + .099 * nod - .053 * check,
        .122 + .21 * check - .094 * progress + .33 * present + .38 * trace - .23 * diary * think,
        -.039 - .108 * think + .055 * check + .113 * diary - .073 * draw + .13 * present).slerp(new Quaternion(), look))
    }
    if (bed) head.slerp(rotate(
      -.194 + .169 * p.down + .209 * nod - .143 * yawn - .105 * stretch + .012 * breath,
      .373 - .146 * hand - .064 * stretch,
      -.09 - .103 * hand + .236 * stretch + .135 * brush + .02 * breath), rise)
    if (p.quiet || device || p.tiltX || p.tiltZ) head.premultiply(rotate(p.tiltX, p.tiltY, p.tiltZ))
    head.slerp(rotate(-.065, .25, .012), bodies)
    head.premultiply(rotate(.057 * bob, .207 * tracking, .062 * tracking))
    if (wave) head.premultiply(rotate(-.095 * wave.surprise - .19 * wave.tuck - .065 * wave.laugh,
      .26 * wave.glance, wave.tilt * 1.27 + .035 * wave.follow))
    if (!sleep && !p.quiet && !script && bodies < 1) {
      head.premultiply(rotate(-.058 * p.round + .037 * p.laugh, .046 * p.round, -.071 * p.round + .053 * p.laugh).slerp(new Quaternion(), bodies))
    }
    turn(bones.Head, head.clone().multiply(base.Head))
    if (sleep) bedside(p, orientation(bones.Head), position(bones.Head), base, releaseHand)
    if (p.quiet) {
      const middle = position(bones.Spine)
      const chest = v => v.sub(origin).applyQuaternion(torso).add(middle)
      quietArms(p, { head: orientation(bones.Head), chin: position(bones.Head), torso, chest, waist: stand.waist }, base, releaseHand)
    }
    for (const { bone, axis, side, rest, curl, open, spread, fan, across, thumbTurn, tuck, bend, soften } of fingers) {
      const extend = side === 'L' ? stretch : reachR
      const unfold = (p.quiet ? p['open' + side] * (1 - arms) : smooth((extend - .23) / .7)) + .58 * arms
      const touch = side === 'L' ? hand * (1 - .52 * cover) : 0
      const fist = (side === 'L' ? p.fistL : p.fistR) ?? 0
      const fold = touch * soften + .26 * Math.sin(Math.PI * extend) + fist * (1 - arms)
      bone.quaternion.copy(rest)
      if (fold) bone.rotateOnAxis(across, fold * thumbTurn)
      if (fold || unfold) bone.rotateOnAxis(axis, fold * curl + unfold * open)
      if (fan && unfold) bone.rotateOnAxis(spread, fan * unfold)
      if (touch && tuck) bone.rotateOnAxis(tuck, touch * bend)
      if (device && arms < 1) {
        const press = (1 - arms) * p['tap' + side]
        if (p.phone && tuck) bone.rotateOnAxis(tuck, (side === 'L' ? -.4 : -.32) * (1 - arms) + (side === 'L' ? .364 : .29) * press)
        if (p.laptop && !tuck) bone.rotateOnAxis(axis, -.136 * (1 - arms) + (bone.name.startsWith('Index') ? .11 : -.04) * press)
      }
    }
    if (tablet.visible) swipeFingers(p, bones, base)
    if (script || rest.R || rest.L) deskHands(wrists, arms, rest.R, rest.L)
    // 转头时后发稍晚跟上，发尾在转动中轻微反向摆动。
    const drift = look - p.hairTurn
    const hair = sleep ? rotate(.028 * breath, .18, .08)
      : rotate(.01 * breath + hairX, .085 * p.hairTurn + hairY, -.04 * p.hairTurn + hairZ)
    if (script) {
      const scan = script.check - .62 * script.progress + .7 * (script.present ?? 0)
      hair.premultiply(rotate(-.018 * script.think, .044 * scan, -.026 * script.think))
    }
    if (bed) hair.slerp(rotate(.014 * breath - .047 * stretch, .156, -.039 - .04 * hand), rise)
    hair.slerp(rotate(.023, .128, 0), bodies)
    if (wave) hair.premultiply(rotate(-.105 * wave.follow, .072 * wave.glance, -.084 * wave.follow))
    turn(bones.Hair, hair.multiply(base.Hair))
    const loose = 1 - bodies
    turn(bones.HairEnd, rotate(.01 * soft + tipX * loose, .022 * sway - .077 * drift + tipY * loose,
      -.026 * soft + .039 * drift + tipZ * loose).multiply(base.HairEnd))
    turn(bones.Ahoge, rotate(.044 * soft + .12 * flick + tuftX * loose, 0,
      -.08 * sway - .22 * (wave?.follow ?? 0) + tuftZ * loose).multiply(head).multiply(base.Ahoge))
    for (const [key, side] of [['FinL', 1], ['FinR', -1]]) {
      const raise = (p[key === 'FinL' ? 'finL' : 'finR'] ?? 0) * loose
      turn(bones[key], rotate(0, 0, side * (.034 * soft + .18 * flick + .07 * look + raise)).multiply(head).multiply(base[key]))
    }
    for (const brow of eyebrows) brow.morphTargetInfluences[0] = 1.14 * p.notice + .45 * p.joy - .17 * p.down - .56 * p.intent * (1 - bodies)
    rightLock.morphTargetInfluences[0] = Math.max(.88 * (script?.clipR ?? 0) * (1 - arms), smooth((reachR - .12) / .63),
      Math.max(p.cheerR ?? 0, p.riseR ?? 0, p.visor ?? 0) * (1 - arms))
    for (const edge of skirt) {
      const weights = edge.morphTargetInfluences
      weights[0] = (script || p.laptop ? 1 : bodies) * (1 - (wave?.perch ?? 0))
      weights[1] = (wave?.liftL ?? 0) + (sleep ? .81 * bob : 0)
      weights[2] = (wave?.liftR ?? 0) + (sleep ? .56 * bob : 0)
      weights[3] = p.laptop ? 1 - smooth(travel?.slide ?? 0) : 0
      weights[4] = tablet.visible ? 1 - smooth(release / .42) : 0
      weights[5] = (p.tugL ?? 0) * (1 - bodies)
      weights[6] = (p.tugR ?? 0) * (1 - bodies)
      weights[7] = upright
    }
    const eyelid = eyelidClosure(p)
    for (const mesh of face) {
      const shape = mesh.morphTargetDictionary, w = mesh.morphTargetInfluences
      if ('闭眼' in shape) w[shape['闭眼']] = eyelid
      if ('看平板' in shape) w[shape['看平板']] = p.down * (1 - p.close)
    }
    if (sleep) {
      leg('L', point(.37, -1.35, .56), point(.81, -1.22, 1.56), point(.89, -.29 + .064 * stretch, -.2), rotate(.09, .03, 1.16 + .19 * stretch), bodies, wave)
      leg('R', point(-.31, -1.29, .73), point(.19, -1.32, 1.71), point(.88, -.25 + .156 * stretch, .28), rotate(-.21, .19, 1.28 + .25 * stretch), bodies, wave)
      root.position.set(.32 - .076 * rise, -.46, 0)
    } else if (script || p.laptop) {
      leg('L', point(.34, -1.36, .5), point(.361, -1.76, 1.52), point(-.015, -.92, -.03), rotate(.12, .13, -.089), bodies, wave)
      leg('R', point(-.3, -1.32, .48), point(-.284, -1.763, 1.54), point(-.118, -.95, .11 + .072 * sway), rotate(.047, -.11, .106), bodies, wave)
      root.position.set(.195, .023, 0)
    } else if (p.quiet) {
      const splash = wave && { ...wave, liftL: wave.liftL * lifted, liftR: wave.liftR * lifted }
      // 离地时先提膝，小腿垂着跟上来，坐稳时才往前摆。
      const trail = rotate(.55 * Math.sin(Math.PI * lifted), 0, 0)
      for (const side of ['L', 'R']) {
        const { hip, knee, delta, foot } = stand.leg(side)
        leg(side, hip, knee, delta.applyQuaternion(trail), foot.premultiply(trail), lifted, splash)
      }
      root.position.set(0, 0, 0)
    } else {
      const uncross = wave?.perch ? 0 : bodies
      leg('L', point(.35, -1.36, .44), point(-.09, -1.8, 1.43),
        point(-.235, -.95, .005 + .033 * sway), rotate(.12, -.31, -.075), uncross, wave)
      const swing = .29 + .48 * kick
      leg('R', point(-.29, -1.32, .61), point(.185, -1.43, 1.62),
        point(.56, -Math.cos(swing), Math.sin(swing)), rotate(-.12 - .38 * kick, .35, .13 + .06 * soft), uncross, wave)
      root.position.set(0, 0, 0)
    }
    root.position.lerp(point(.16, -.046, 0), bodies)
    root.position.y += .083 * bob
    if (wave) {
      root.position.y += wave.spring
      root.position.x += .108 * wave.glance
    }
    water(root.position, travel)
    sleeve(position(bones.UpperArmR), position(bones.ForearmR), position(bones.HandR), script || p.laptop ? 1 - arms : 0)
    root.updateMatrixWorld(true)
    froth(p)
  }
}
