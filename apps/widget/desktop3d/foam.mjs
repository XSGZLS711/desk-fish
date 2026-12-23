// 待机小动作里吹出来的泡泡，和打哈欠时挂在眼角的泪。平时整组隐藏，不参与绘制。
import { Sprite, SpriteMaterial, Vector3 } from '../spike3d/vendor/three.module.js'
import { group } from './props.mjs'

// 头骨坐标里的嘴和左眼外角。
const lips = [0, .12, .8], corner = [.605, .365, .575]

// 只画一圈水膜、左上的窗光和右下的反光。破的时候水膜先没，断开的边沿散成几滴水珠。
const film = /* glsl */ `
  float r = length(spot), turn = atan(spot.y, spot.x);
  float aa = max(.02, fwidth(r)), size = 1. + .13 * burst;
  float inside = 1. - smoothstep(size - aa, size + aa, r);
  float ring = inside * smoothstep(.74, .96, r / size);
  float broken = smoothstep(burst * 1.7 - .62, burst * 1.7 - .3, .5 + .5 * sin(5. * turn + 1.3) * cos(3. * turn - .4));
  float whole = 1. - smoothstep(0., .3, burst);
  float window = (1. - smoothstep(.1, .1 + 2. * aa, abs(r - .66))) * smoothstep(.56, .34, abs(turn - 2.24));
  float bounce = (1. - smoothstep(.035, .035 + 2. * aa, abs(r - .76))) * smoothstep(.5, .3, abs(turn + .86));
  vec3 color = mix(vec3(.45,.76,.97), vec3(.72,.66,.97), smoothstep(-.3, .9, sin(turn + 2.6) * r));
  color = mix(vec3(.66,.87,1.), color, smoothstep(.45, .9, r));
  float alpha = whole * inside * (.15 + .17 * r * r) + .7 * ring * broken * (1. - burst);
  float shine = whole * max(.96 * window, .62 * bounce);
  float drops = 0.;
  for (int i = 0; i < 7; i++) {
    float a = .9 * float(i) + .35 * sin(float(i) * 2.4), far = 1.02 + burst * (.24 + .1 * sin(float(i) * 1.7));
    vec2 at = far * vec2(cos(a), sin(a)) - vec2(0., .16 * burst * burst);
    drops = max(drops, 1. - smoothstep(.055, .055 + 2. * aa, length(spot - at)));
  }
  alpha = max(alpha, .85 * drops * smoothstep(.12, .3, burst) * (1. - smoothstep(.62, 1., burst)));
  diffuseColor = vec4(mix(color, vec3(1.), shine), max(alpha, shine));
`

// 圆底尖顶的一小滴，边上深一点，在肤色上也看得清。
const drop = /* glsl */ `
  vec2 q = vec2(spot.x, spot.y + .22);
  float high = smoothstep(0., 1.12, q.y);
  float edge = length(vec2(q.x / max(.001, 1. - high), min(q.y, 0.)));
  float aa = max(.03, fwidth(spot.x));
  float d = q.y < 0. ? length(q) : edge;
  float inside = (1. - smoothstep(.72 - aa, .72 + aa, d)) * step(q.y, 1.1);
  vec3 color = mix(vec3(.82,.94,1.), vec3(.46,.7,.94), smoothstep(.3, .72, d));
  color = mix(color, vec3(1.), 1. - smoothstep(.16, .16 + 2. * aa, length(q - vec2(-.2, .06))));
  diffuseColor = vec4(color, .96 * inside);
`

function sprite(parent, paint, margin) {
  const burst = { value: 0 }
  const material = new SpriteMaterial({ transparent: true, depthWrite: false })
  material.customProgramCacheKey = () => 'foam-' + margin
  material.onBeforeCompile = shader => {
    shader.uniforms.burst = burst
    shader.vertexShader = 'varying vec2 spot;\n' + shader.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nspot = position.xy * ${(2 * margin).toFixed(2)};`)
    shader.fragmentShader = 'varying vec2 spot;\nuniform float burst;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>\n${paint}
      diffuseColor.rgb = pow((diffuseColor.rgb + .055) / 1.055, vec3(2.4));`)
  }
  const obj = new Sprite(material)
  obj.visible = false
  parent.add(obj)
  return (radius, at, broken = 0) => {
    obj.visible = radius > .001 && broken < 1
    if (!obj.visible) return
    obj.scale.setScalar(2 * margin * radius)
    obj.position.copy(at)
    burst.value = broken
  }
}

export function foam(root, head) {
  const air = group(root, '泡泡')
  const bubbles = Array.from({ length: 4 }, () => sprite(air, film, 1.45))
  const tear = sprite(air, drop, 1.2)
  const from = xyz => head.localToWorld(new Vector3(...xyz)).sub(root.position)
  return p => {
    const list = p.foam ?? []
    air.visible = list.length > 0 || p.tear > 0
    if (!air.visible) return
    const mouth = from(lips), ahead = from([lips[0], lips[1] + .17, lips[2] + 1]).sub(mouth)
    bubbles.forEach((draw, i) => {
      const bubble = list[i]
      if (!bubble) return draw(0)
      // 还连在嘴边时随着头动，离嘴后走自己的路。
      const at = new Vector3(bubble.x, bubble.y, bubble.z)
      if (bubble.hold) at.lerp(mouth.clone().addScaledVector(ahead, .035 + bubble.r), bubble.hold)
      draw(bubble.r, at, bubble.burst)
    })
    const grown = p.tear ?? 0
    tear(.062 * grown, from([corner[0], corner[1] - .05 * grown, corner[2]]))
  }
}
