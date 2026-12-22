// 天幕的三维密度和海面的短波斜率共用一个小纹理。数据离线确定，不取照片或网络资源。
import * as T from 'three'
import {TAU,sin,cos} from './kit.mjs'
const seaLevel=-3.25
import {tideLight,tideVertex} from './tidelight.mjs'
function textures(){
  const N=256,mask=N-1,cell=(i,j)=>4*((j&mask)*N+(i&mask))
  const bytes=new Uint8Array(4*N*N)
  let seed=1425
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  for(let i=0;i<bytes.length;i+=4)bytes[i]=rand()*256
  // RG 的两层平移配对，每次硬件双线性插值读取相邻两个高度。
  for(let j=0;j<N;j++)for(let i=0;i<N;i++)bytes[cell(i,j)+1]=bytes[cell(i+37,j+17)]
  const wave=new Float32Array(N*N*2),table=Float32Array.from({length:N},(_,i)=>sin(TAU*i/N))
  // 每个模式的斜率与自身传播方向一致，长周期的振幅略高。斜率纹理高频逐级预滤。
  for(let k=0;k<47;k++){
    const a=(rand()-.5)*2.42-.28,f=6+56*rand()**2
    const x=Math.round(f*sin(a)),z=Math.round(f*cos(a)),phase=Math.floor(rand()*N)
    const amp=11.3/Math.sqrt(1+f*.044)
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const t=2*(i+N*j),s=table[(phase+i*x+j*z)&mask]*amp/f
      wave[t]+=s*x;wave[t+1]+=s*z
    }
  }
  for(let i=0;i<N*N;i++){
    bytes[i*4+2]=T.MathUtils.clamp(128+wave[i*2],0,255)
    bytes[i*4+3]=T.MathUtils.clamp(128+wave[i*2+1],0,255)
  }
  const tex=new T.DataTexture(bytes,N,N)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipMapLinearFilter
  tex.generateMipmaps=true;tex.needsUpdate=true;tex.anisotropy=2
  // 三维切片跨层时纹理坐标会跳到下一块，云体纹理禁用基于导数的各向异性和 mip 采样。
  // 仍共享同一份 CPU 字节，只额外上传 128 KiB 的独立两通道噪声平面。
  const noise=new Uint8Array(2*N*N)
  for(let i=0;i<N*N;i++){
    noise[i*2]=bytes[i*4];noise[i*2+1]=bytes[i*4+1]
  }
  const cloud=new T.DataTexture(noise,N,N,T.RGFormat)
  cloud.wrapS=cloud.wrapT=T.RepeatWrapping;cloud.anisotropy=1
  cloud.magFilter=cloud.minFilter=T.LinearFilter
  cloud.generateMipmaps=false;cloud.needsUpdate=true
  return {tex,cloud}
}
export function ocean(m,sky,water){
  const {tex,cloud}=textures()
  const uniforms={
    atlas:{value:tex},cloudField:{value:cloud},
    weather:{value:new T.Vector3(1,0,0)},time:{value:0},
    waterY:{value:seaLevel}
  }
  const sea=defines=>new T.ShaderMaterial({uniforms,vertexShader:tideVertex,fragmentShader:tideLight,side:T.DoubleSide,defines})
  m.porthole=sea({PORTHOLE:1})
  sky.material=sea({SKY:1})
  sky.name='流云天穹';sky.renderOrder=11
  water.material=sea({SEA:1})
  water.name='立体涌浪';water.renderOrder=10
  return uniforms
}
