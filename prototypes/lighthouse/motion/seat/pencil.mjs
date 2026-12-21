// 只修木料、漆面、箍口和釉面的反光。笔杆五段原有半径和位置同时供接触探针读取。
import * as T from 'three'
function texture(paint){
  const w=96,h=128,pixels=new Uint8Array(w*h*4)
  let seed=93
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const rgb=paint(i/w,j/h,random)
    for(let k=0;k<3;k++)pixels[(j*w+i)*4+k]=Math.min(255,Math.max(0,rgb[k]))
    pixels[(j*w+i)*4+3]=255
  }
  const map=new T.DataTexture(pixels,w,h)
  map.generateMipmaps=true;map.colorSpace=T.SRGBColorSpace
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipMapLinearFilter
  map.anisotropy=4;map.needsUpdate=true
  return map
}
function coat(segment,name,color,roughness,metalness,paint){
  segment.name=name
  const material=segment.material
  material.color.setHex(color)
  Object.assign(material,{roughness,metalness})
  if(paint)material.map=texture(paint)
}
export function dressPencil(pen,socket){
  const [lead,wood,body,gold,cap]=pen.children
  const [base,ring,well]=socket.children
  coat(lead,'石墨笔尖',0x22233e,.45,.32)
  coat(wood,'削开的椴木芯',0xfff6e4,.74,.02,(u,v,rnd)=>{
    const grain=9*Math.cos(216*u+.7*v)+8*Math.sin(81*u+v)+rnd()*11
    return [235+grain,182+grain,113+grain]
  })
  coat(body,'十二棱朱漆笔杆',0xffedd4,.32,.05,(u,v,rnd)=>{
    const q=15*(u*12%1)+rnd()*7
    if(v>.965||Math.abs(v-.922)<.009)return [251,211,116]
    if(Math.abs(u*12%1-.5)<.048)return [231+q,138+q,64+q]
    return [184+q,78+q,39+q]
  })
  coat(gold,'压痕铜箍',0xffca7d,.325,.89,(u,v)=>{
    const q=v<.094||v>.9||Math.abs(v-.29)<.042||Math.abs(v-.71)<.045?154:251
    return [q,q,q]
  })
  coat(cap,'蓝色软胶尾帽',0x385c9a,.63,.0)
  coat(base,'星纹海蓝陶座',0xffffff,.22,.097,(u,v)=>{
    const x=u*12%1-.5,y=v-.54
    if(v<.12||Math.sqrt(Math.abs(x))+.75*Math.sqrt(Math.abs(y))<.492)return [231,178,93]
    return [45,64,117]
  })
  coat(ring,'笔座黄铜镶口',0xf4bc6e,.33,.84)
  coat(well,'笔座承托孔',0x1d1a35,.77,.08)
}
