// 额发出自 Blender。旧额壳与鬓角相接，裁掉连在一起的旧前片，保留耳侧、贴腮和发带下的真实原束。
import * as T from 'three'
import {trail} from './sway.mjs'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function trim(g) {
  const {position:p}=g.attributes,face=g.index.array
  const keep=[]
  for(let a=0;a<face.length;a+=3){
    const i=face[a],j=face[a+1],k=face[a+2]
    const x=(p.getX(i)+p.getX(j)+p.getX(k))/3
    const y=(p.getY(i)+p.getY(j)+p.getY(k))/3
    const z=(p.getZ(i)+p.getZ(j)+p.getZ(k))/3
    const rise=T.MathUtils.smoothstep(y,1.94,2.4)
    const edge=T.MathUtils.smoothstep(x,.83,1.07)
    const fringe=y<.79?false:y<.99?z>1.23:z>1.074-.183*rise+.1*edge||(x<.69&&z>.952)
    if(!fringe)keep.push(i,j,k)
  }
  if(face.length-keep.length!==4709*3)throw Error('原刘海的分界有变')
  g.setIndex(keep)
}

// 同一头发的光照、随头骨变化的轮廓光和暗部。用每束的横截面坐标替代跨过眉弓的横向笔触。
function midnight(material) {
  const m=material.clone(), shade=material.onBeforeCompile
  m.name='夜蓝 · 梳开的额发'
  m.customProgramCacheKey=()=> 'studio-fringe'
  m.vertexColors=true
  m.onBeforeCompile=(src,renderer)=>{
    shade(src,renderer)
    src.vertexShader='varying vec2 fibre;\n'+src.vertexShader.replace('#include <begin_vertex>',`
      fibre=uv;
      #include <begin_vertex>
    `)
    src.fragmentShader='varying vec2 fibre;\n'+src.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 silk=diffuseColor.rgb;
      `)
      .replace('#include <alphamap_fragment>',`
        // 弯曲的沟槽跟着梳理方向，细缕小于一像素时逐渐消失。
        float u=fibre.x+.022*sin(4.1*fibre.y+2.0*fibre.x);
        float px=fwidth(u);
        float lustre= .038*sin(28.*u+.64*sin(7.*u))*(1.-smoothstep(.03,.13,px))
                    +.048*sin(85.*u+.89*sin(23.*u))*(1.-smoothstep(.011,.052,px))
                    +.037*sin(173.*u+.8*cos(57.*u))*(1.-smoothstep(.005,.024,px));
        diffuseColor.rgb=mix(diffuseColor.rgb,silk,.83)*(1.+lustre);
        #include <alphamap_fragment>
      `)
      .replace('#include <opaque_fragment>',`
        // 顺光时中段比发根、发梢亮些，斜入射的一面由房间灯光继续着色。
        float midsection=smoothstep(.06,.34,fibre.y)*(1.-smoothstep(.65,.94,fibre.y));
        float softness=smoothstep(.29,.88,lock)*smoothArea;
        vec3 satin=vec3(.037,.046,.122)*(.68+.32*light);
        outgoingLight+=satin*(.036+.108*midsection)*softness*(.63+.37*sheen+lustre*1.84);
        #include <opaque_fragment>
      `)
  }
  return m
}

export function attachFringe(model,rig,part){
  if(!part)return
  const side=rig.root.getObjectByName('03__中分与左鬓角')
  const former=rig.root.getObjectByName('27__额前细刘海')
  const head=side.skeleton.bones.indexOf(rig.bones.Head)
  if(head<0||!former||model.scene!==rig.root)throw Error('刘海与头骨无法对应')
  const locks=[]
  part.traverse(o=>{
    if(!o.isMesh||o.name==='fringe_Whispers')return
    const g=o.geometry
    if(!g.attributes.color||!g.attributes.uv||!g.index)throw Error('缺发色、纹理坐标或网格 '+o.name)
    locks.push(g)
  })
  if(!part.getObjectByName('fringe_Roots')||!part.getObjectByName('fringe_Forelock'))throw Error('缺失发根或额前主束')
  const g=mergeGeometries(locks,false)
  const n=g.attributes.position.count
  const weights=new Float32Array(n*4),bones=new Uint16Array(n*4)
  for(let i=0;i<n;i++){weights[4*i]=1;bones[4*i]=head}
  g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  g.setAttribute('skinIndex',new T.BufferAttribute(bones,4))
  const hair=new T.SkinnedMesh(g,midnight(side.material))
  hair.name='额发 · 梳理'
  hair.frustumCulled=false
  hair.castShadow=hair.receiveShadow=true
  hair.bind(side.skeleton,side.bindMatrix)
  trim(side.geometry)
  former.removeFromParent()
  side.parent.add(hair)
  trail(rig,part.getObjectByName('fringe_Whispers'),side)
  part.visible=false
  return hair
}
