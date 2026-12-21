// 画室共用材质。木料贴图的颗粒、粗糙度和凹凸取自同一个纹样，避免木纹与高光错位。
// 织物底图与纤维分层，细纱的尺寸不随大格纹的重复次数变化。
import * as T from 'three'
import {PI,TAU,draw,cos,sin,mapUV} from './kit.mjs'
function texture(bytes,n){
  const t=new T.DataTexture(bytes,n,n,T.RGBAFormat,T.UnsignedByteType)
  t.generateMipmaps=true;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipMapLinearFilter
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true
  return t
}
function swatch(tex,w,h,offset=0,axis='u'){
  const m=tex.clone()
  mapUV(m,w,h)
  if(axis==='v')m.rotation=PI/2
  m.offset.set(offset,(offset*.713)%1);return m
}
function randSource(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
function boardMaps(source){
  const n=1024,color=new Uint8Array(n*n*4),grain=new Uint8Array(n*n*4)
  const canvas=document.createElement('canvas')
  canvas.width=n;canvas.height=n
  const c=canvas.getContext('2d');c.drawImage(source.image,0,0,n,n)
  const px=c.getImageData(0,0,n,n).data
  const rnd=randSource(137)
  for(let i=0;i<px.length;i+=4){
    const y=Math.floor(i/4/n),x=(i/4)%n
    const variation=1.17*(.56*px[i]+.44*px[i+1]-122)
    const fine=(rnd()-.5)*13
    const line=4*sin(y*.716+sin(x*.037+y*.022)*.67)+fine
    const value=Math.max(0,Math.min(255,184+variation+line))
    color[i]=color[i+1]=color[i+2]=value;color[i+3]=255
    const low=Math.min(254,Math.max(1,113+variation*1.18+fine))
    grain[i]=low;grain[i+1]=Math.max(78,Math.min(251,217-variation*1.22-fine*2));grain[i+2]=255;grain[i+3]=255
  }
  const base=texture(color,n);base.colorSpace=T.SRGBColorSpace
  return [base,texture(grain,n)]
}
function weaveMaps(){
  const n=256,loom=new Uint8Array(n*n*4),metal=new Uint8Array(n*n*4)
  const rnd=randSource(82917)
  let scratch=0
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const id=(y*n+x)*4,a=x%8,b=y%8
    const over=((x>>3)+(y>>3))%2
    const thread=over?sin(PI*(a+.5)/8):sin(PI*(b+.5)/8)
    const twist=cos((x+y)*PI*.5)*16+18*(rnd()-.5)
    loom[id]=Math.min(251,38+thread*181+twist)
    loom[id+1]=Math.min(247,214-thread*28+twist)
    loom[id+2]=loom[id+3]=255
    if(x===0||rnd()<.08)scratch=rnd()<.079?rnd()*91:rnd()*13
    const freckles=(rnd()-.5)*32+scratch+13*cos(y*.23+sin(x*.21))
    metal[id]=Math.max(0,Math.min(254,137-freckles))
    metal[id+1]=Math.min(255,169+freckles);metal[id+2]=255;metal[id+3]=255
  }
  return [texture(loom,n),texture(metal,n)]
}
function textile(tone){
  const rnd=randSource(129)
  return draw(512,512,(c,w,h)=>{
    const ground={navy:'#3b497f',blue:'#627cb3',ink:'#222956',linen:'#ffe2b5',striped:'#fce5c8',check:'#ffead6',velvet:'#333669',yellow:'#ffc959',cream:'#fff0d5'}
    c.fillStyle=ground[tone]||tone;c.fillRect(0,0,w,h)
    const bands=()=>{
      for(let k=0;k<4;k++){
        c.fillStyle=tone==='check'?'#314f8eab':'#3d5889d0';c.fillRect(128*k,0,58,h)
        c.fillStyle='#40578f92';c.fillRect(128*k+62,0,4,h)
        c.fillStyle='#f7dcb55c';c.fillRect(128*k+6,0,2,h)
        if(tone==='striped'){c.fillStyle='#cc9a6d79';c.fillRect(128*k+109,0,2,h)}
      }
    }
    if(tone==='striped'||tone==='check')bands()
    if(tone==='check'){
      c.save();c.translate(w,0);c.rotate(PI/2);bands();c.restore()
    }
    for(let y=0;y<h;y+=2){
      c.fillStyle=rnd()<.5?'#f6edf00b':'#211a3d0a';c.fillRect(0,y,w,1)
      for(let x=0;x<w;x+=3){
        c.globalAlpha=.39+.52*rnd()
        c.fillStyle=((y>>1)+x)%2===0?'#fff2cb37':'#20234234'
        c.fillRect(x+1, y, 2,3)
      }
    }
    c.globalAlpha=1
    for(let i=0;i<4000;i++){
      c.fillStyle=i%2?'#14193220':'#fff3d330'
      c.fillRect(rnd()*w,rnd()*h,rnd()*6+1,1)
    }
  })
}
export function atelierMaterials(source){
  const woodColors={oak:0xdfa474,honey:0xffba78,walnut:0xad714b,ink:0x525f9c,edge:0x384675,floor:0xd69c74,cedar:0xf8bd8d}
  const [base,grain]=boardMaps(source),[loom,scratches]=weaveMaps()
  const fabrics=new Map(),materials=new Map()
  function get(key,create){
    if(!materials.has(key)){const m=create();m.name='画室·'+key;materials.set(key,m)}
    return materials.get(key)
  }
  function wood({tone='oak',w=1,h=1,axis='u',offset=0}={}){
    return get(['木',tone,w,h,axis,offset].join('/'),()=>{
      const du=(axis==='v'?h:w)/1.14,dv=(axis==='v'?w:h)/.87
      const map=swatch(base,du,dv,offset,axis)
      const detail=swatch(grain,du,dv,offset,axis)
      const coat=tone==='honey'||tone==='floor'
      return new T.MeshPhysicalMaterial({
        color:woodColors[tone]||tone,map,bumpMap:detail,bumpScale:.00134,
        roughnessMap:detail,roughness:tone==='floor' ? .558:coat ? .49:.706,clearcoat:tone==='floor' ? .195:coat ? .255:.086,
        clearcoatRoughness:tone==='floor' ? .385:coat ? .31:.51,envMapIntensity:.74
      })
    })
  }
  function cloth({tone='blue',w=.4,h=.35,offset=0}={}){
    return get(['布',tone,w,h,offset].join('/'),()=>{
      if(!fabrics.has(tone))fabrics.set(tone,textile(tone))
      const period=tone==='check' ? .296:tone==='striped' ? .262:.369
      const map=swatch(fabrics.get(tone),w/period,h/period,offset)
      const detail=swatch(loom,w/.118,h/.117,offset)
      return new T.MeshPhysicalMaterial({
        color:0xffffff,map,side:T.DoubleSide,bumpMap:detail,bumpScale:.00057,roughness:.928,
        sheen:tone==='velvet' ? .53:.275,sheenColor:tone==='velvet'?0xaea9ff:0xf5dbe5,sheenRoughness:.77,envMapIntensity:.55
      })
    })
  }
  function metal(key,color,metalness,roughness){
    return get('金工/'+key,()=>new T.MeshStandardMaterial({color,metalness,roughness,roughnessMap:scratches,bumpMap:scratches,bumpScale:.00019,envMapIntensity:1.14}))
  }
  function woodUV(obj,{axis='x',offset=0}={}){
    const {position:p,normal:n,uv}=obj.geometry.attributes
    const primary={x:0,y:1,z:2}[axis]??0
    const fallback=(primary+1)%3
    // 箱形件各面取主纹路与次方向；倒圆棱边跟随主面投影。
    for(let j=0;j<p.count;j++){
      const nx=Math.abs(n.getX(j)),ny=Math.abs(n.getY(j)),nz=Math.abs(n.getZ(j))
      const side=nx>ny&&nx>nz?0:ny>nz?1:2
      const u=side===primary?fallback:primary,v=3-side-u
      uv.setXY(j,p.getComponent(j,u)+offset,p.getComponent(j,v)+offset*.61)
    }
    uv.needsUpdate=true;return obj
  }
  return {wood,cloth,metal,woodUV,materials}
}
