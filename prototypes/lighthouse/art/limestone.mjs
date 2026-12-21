// 石灰石：抹灰基底在后；各砌块沿同一条起伏灰缝切边，转角收回基底，不留贯通的孔。
import * as T from 'three'
import {PI,TAU,sin,cos,mat,grid,arc} from './kit.mjs'

export function limestone(){
  let seed=169741
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const n=512,levels=[]
  for(const size of [4,8,16,32,64,128,256]){
    const samples=Float32Array.from({length:size*size},rnd)
    levels.push((u,v)=>{
      const X=Math.floor(u*size),Y=Math.floor(v*size)
      const x=(X+size)%size,y=(Y+size)%size,x1=(x+1)%size,y1=(y+1)%size
      const a=u*size-X,b=v*size-Y
      const t=a*a*(3-2*a),s=b*b*(3-2*b)
      return ((1-t)*samples[y*size+x]+t*samples[y*size+x1])*(1-s)+((1-t)*samples[y1*size+x]+t*samples[y1*size+x1])*s
    })
  }
  const buff=new Uint8Array(n*n*4)
  const [coarse,cloud,grain,basin,vein,pore,sand]=levels
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const a=i/n,b=j/n,idx=(i*n+j)*4
    const u=a+.084*cloud(a,b)+.013*grain(a,b),v=b+.076*coarse(b,a)+.017*basin(a,b)
    const shells=.47*coarse(u,v)+.26*cloud(u,v)+.19*grain(u,v)+.08*basin(u,v)
    const hairs=vein(u,v),flakes=pore(u,v)
    const detail=Math.abs(shells-.5+.014*hairs)
    const fine=(detail<.004?.22:detail<.011?.52:0)*hairs
    const fleck=flakes>.85?(-64*(flakes-.85)/.15):(flakes<.115?19:0)
    const g=195+64*(shells-.5)+18*(hairs-.5)+fleck+12*(sand(u,v)-.5)+7*(rnd()-.5)-37*fine
    buff[idx]=Math.max(20,Math.min(255,g));buff[idx+1]=Math.min(255,g*1.023)
    buff[idx+2]=Math.min(255,g*1.044);buff[idx+3]=255
  }
  const tex=new T.DataTexture(buff,n,n)
  tex.generateMipmaps=true;tex.anisotropy=4;tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipMapLinearFilter;tex.needsUpdate=true
  tex.colorSpace=T.SRGBColorSpace
  return {
    blocks:mat(0xffffff,{vertexColors:true,map:tex,bumpMap:tex,bumpScale:.0022,roughness:.889}),
    joint:mat(0xbaab9d,{map:tex,bumpMap:tex,bumpScale:.0024,roughness:.98}),
    stone:[0xe1c4a5,0xd4b69b,0xe0c8af,0xe4bf9d].map(col=>mat(col,{map:tex,bumpMap:tex,bumpScale:.0021})),
  }
}
export function masonry(wall,m,lo,hi,section){
  const smooth=T.MathUtils.smoothstep
  const yLine=(a,j)=>j===0?-.021:j===9?2.154:.237*j+.014*sin(a*17+j*7.3)+.007*cos(a*38+j*2.7)+.004*sin(a*62+j*8.7)
  arc(wall,m.joint,lo,hi,2.821,1.071,2.166,.119,.003,1)
  for(let j=0;j<9;j++){
    const seed=section*15+j*7.25,k=(j+section)%2
    const cuts=k?[0,.27+.074*sin(seed),.691+.063*cos(39*seed),1]:[0,.511+.115*sin(seed),1]
    for(let i=0;i<cuts.length-1;i++){
      const phase=seed*2.43+i*8
      const a=lo+(hi-lo)*cuts[i],b=lo+(hi-lo)*cuts[i+1]
      const dx=(b-a)*2.74
      const cols=Math.max(10,Math.ceil(dx*22)),rows=9
      const base=m.stone[(i+section*3+j*7)%4].color
      const colors=[]
      const radial=2.741+.0035*sin(phase)
      const block=grid(wall,m.blocks,cols,rows,(u,v)=>{
        const p=u===0?0:u===1?1:(u*cols-1)/(cols-2)*(.944)+.028
        const q=v===0?0:v===1?1:(v*rows-1)/(rows-2)*.861+.0695
        let t=b-(b-a)*p
        const bottom=yLine(t,j),top=yLine(t,j+1)
        const wiggle=sin(phase+10*q)+cos(t*126+phase)*.6
        const y=(top-bottom)*q+bottom+.0019*(.5-q)
        const z=1-smooth(Math.min(p*dx,(1-p)*dx,q*.22,(1-q)*.22),.0,.036)
        const d=radial+.004*sin(t*37+y*5)+.0018*wiggle+.0024*sin(t*58+y*25)+.005*(q-.5)*cos(phase)
        if(u===0||u===1)t-=.0006*(u===0?1:-1)
        else t+=.00075*wiggle
        const r=u===0||u===1||v===0||v===1?2.765:d+.006*z
        const l=.964-.079*z+.037*cos(9*q+phase)+.056*sin(phase*.76)
        colors.push(base.r*l,base.g*l,base.b*l)
        return [-r*sin(t),y,-r*cos(t)]
      },dx*1.42,.351)
      const {uv}=block.geometry.attributes
      for(let n=0;n<uv.count;n++)uv.setXY(n,uv.getX(n)+phase*.19,uv.getY(n)-phase*.136)
      block.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    }
  }
}
