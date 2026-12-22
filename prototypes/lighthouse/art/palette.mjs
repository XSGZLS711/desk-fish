// 织物、石墙和实木使用独立纹理，亮部保留手绘纹理，避免灯光把木色染成纯红。
import * as T from 'three'
import {limestone} from './limestone.mjs'
import {atelierMaterials} from './materials.mjs'
import {mat,flat,draw,random,mapUV,PI,TAU} from './kit.mjs'
// 贴图按本模块的位置取，挂件直接读文件。离线构建把这两处换成内嵌数据。
const oakURL=new URL('./oak.jpg',import.meta.url).href
const rugURL=new URL('./rug.jpg',import.meta.url).href
export async function palette(){
  const loader=new T.TextureLoader()
  const [oak,rug]=await Promise.all([oakURL,rugURL].map(url=>loader.loadAsync(url)))
  for(const texture of [oak,rug]){texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4}
  const pbr=atelierMaterials(oak),{wood,cloth,metal}=pbr
  const m={
    rug:mat(0xfffaff,{map:rug,bumpMap:rug,bumpScale:.009,roughness:.97}),
    pbr,oak:wood(),walnut:wood({tone:'walnut'}),honey:wood({tone:'honey'}),ink:wood({tone:'ink'}),edge:wood({tone:'edge'}),
    floor:[0xd5a888,0xcc9678,0xd6a17d,0xc58f72].map(col=>{
      const material=wood({tone:'floor'}).clone()
      material.color.setHex(col)
      return material
    }),
    dark:mat(0x38252b),trim:mat(0x593837),steel:metal('枪灰',0x505064,.74,.56),
    ...limestone(),
    gold:metal('亮铜',0xffcc78,.84,.35),brass:metal('黄铜',0xe2a35c,.79,.48),copper:metal('红铜',0xbb6f49,.74,.55),
    bronze:metal('旧铜',0x875536,.72,.62),patina:metal('铜绿',0x546863,.6,.72),
    ivory:mat(0xffebcd),ceramic:mat(0xffecd6,{roughness:.23}),paper:mat(0xffedcd,{side:T.DoubleSide}),
    cobalt:mat(0x344178),deep:mat(0x19193e),rose:mat(0xd16958),
    navy:cloth({tone:'navy'}),blue:cloth({tone:'blue'}),linen:cloth({tone:'linen'}),
    striped:cloth({tone:'striped'}),check:cloth({tone:'check',w:1.412,h:1.19}),velvet:cloth({tone:'velvet',w:.55,h:1.16}),
    yellow:cloth({tone:'yellow'}),cream:cloth({tone:'cream'}),
    books:[0x72393c,0x384066,0xaf5940,0xf3c789,0x637583,0x3b524d].map(c=>mat(c)),
    leaf:[0x46672a,0x809338,0x597337,0x315631].map(c=>mat(c,{side:T.DoubleSide})),
    bulb:flat(0xffedbf),lemon:flat(0xffb151)
  }
  m.glow=draw(128,128,c=>{
    const gr=c.createRadialGradient(64,64,0,64,64,64)
    for(const [s,a] of [[0,1],[.18,.62],[.43,.22],[.68,.065],[1,0]])gr.addColorStop(s,'rgba(255,255,255,'+a+')')
    c.fillStyle=gr;c.fillRect(0,0,128,128)
  })
  m.shadow=flat(0x210e21,{map:m.glow,opacity:.75,transparent:true,depthWrite:false})
  oak.dispose()
  return m
}
