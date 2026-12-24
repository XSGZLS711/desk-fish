// 被口与手指共同查同一裁片。平面坐标照 Blender 的经纬顺序，相邻采样沿原生三角形插值。
import * as T from 'three'
import {layout} from '../../layout.mjs'
const {sin,cos,abs,exp,PI,sqrt}=Math
const smooth=T.MathUtils.smoothstep
const bell=(x,s)=>exp(-x*x/(s*s))
// low 是被头比睡觉时低多少米。躺着看平板时只盖到腰，肩和袖子旁不用让位，也不用为胸口鼓起来。
export function quiltWarp({weight=0,side=0,breath=0,peel=0,low=0}={}){
    const top=layout.contact.bed.coverZ-layout.bed.z+low,snug=1-smooth(low,0,.12)
    const lift=sin(PI*weight)
    // 先将被头的指袢挑高，再越过鞋头。被面、里衬与整圈包缝共用位移，归被时沿同一路径放回。
    const toes=smooth(weight,.003,.046)*(1-smooth(weight,.063,.288))
    const hand=smooth(weight,.408,.493)*(1-smooth(weight,.645,.753))
    const catchEdge=smooth(weight,.145,.275)*(1-smooth(weight,.286,.49))

    return function bend(out,x0,y0,z0,u,v,a,inv,bow=bell(u,.516),drop=1-smooth(abs(v*2-1),.647,1),kind='Top'){
      const edge=v*2-1
    let x=x0+weight*((top-.593)*(1-u)-.014*(1-u)**3)+.003*side*(1-u)
    const z=z0+.017*side*weight
    let y=y0+.243*lift*bow*drop
    if(weight>0){
      x-=.108*catchEdge*bell(z-.297,.135)*bell(u,.206)
      y+=.133*toes*bell(z-.183,.238)*bell(u,.462)
      const chest=bell(x+.106,.151),knees=bell(x-.209,.143)
      const center=.139+weight*side*.023+.013*sin(x*5)
      const volume=exp(-(((z-center)/(.245+.019*knees))**4))
      const profile=.151+(.056+.053*snug)*chest+.046*knees-.101*smooth(x,.463,.704)
      // 侧卧时膝盖上方的被里一起抬起，保持格纹外层和里衬有相同折线。
      y+=weight*.013*side*bell(x-.172,.12)*bell(z-.084,.137)
      y+=weight*(.027*bell(z-.302,.079)*bell(x+.214,.118)-.0056*sin(PI*10*u)+abs(edge)*.009*sin(21*u+8*v))
      y+=weight*drop*(.031+profile*volume+.012*side*edge+.0081*breath*bell(x+.027,.251))*(1-smooth(x,.59,.792))
    }
    // 被头随右前臂滑向床尾，肩峰和面颊之间自然留出空隙。
    const notch=snug*smooth(weight,.465,.834)*bell(u,.216)*bell(z-.385-.046*side,.112)
    // 被头沿着泡袖根外绕。整圈连同里衬使用同一平滑裁量，不挪指尖或关节。
    const shoulder=2.03-z+.047*side
    const alongSleeve=smooth(shoulder,1.664,1.77)*(1-smooth(shoulder,1.779,1.865))
    const rim=snug*smooth(weight,.827,.968)*bell(u,.221)*alongSleeve
    x+=.118*notch+.085*rim
    // 袖子贴在被头内侧，翻边外侧向手掌方向卷起留出指腹支点。
    const curl=snug*bell(shoulder-1.742,.062)*bell(u,.104)*smooth(weight,.931,.997)
    y+=.037*curl
    // 双层包边在腋下弯回床垫。只增加折边垂量，不挪动表层和手的接触带。
    if(kind==='HeadHem'){
      const bend=smooth(a,.07,1)
      const hang=snug*bell(shoulder-1.751,.098)*smooth(weight,.923,.996)*(1-smooth(side,.019,.52))
      y-=.092*hang*bend
      x+=.003*hang*bend
    }
    y-=.029*notch+.016*hand*bell(z-.304,.128)*bell(u,.237)
    // 靠近惯用手处自然折成卷搭。卷口、里衬和明线用同一经纬参数，抓起时先收褶再摊平。
    const lap=(1-smooth(weight,0,.26))*bell(u,.281)*bell(v-.685,.174)
    x-=.238*lap
    y+=.055*lap
    // 醒来时手把被口朝膝盖推送，反折朝外落下，外层、翻边、封边及里衬维持相同轨迹。
    if(peel){
      const grip=peel*smooth(v,.235,.62)*(1-.55*smooth(v,.811,1))
      const wave=grip*(1-smooth(u,.021,.318))
      x+=.095*wave+.008*grip*bell(u-.14,.082)
      y+=grip*.026*bell(u-.159,.058)-wave*.101
      if(kind==='Turn')y-=.020*grip*sin(a*PI)
      // 离手后被头向脚端卷落。褶峰逐步向床尾传，不让整个门襟维持一片竖直硬板。
      const released=peel*(1-smooth(weight,.712,.926))
      const roll=released*(.32+.68*drop)*bell(u,.38)
      const cuff=bell(u-.127-.072*(1-weight),.138)
      x+=roll*(.082-.021*cuff)
      y+=roll*(-.146+.021*cuff-.012*cos(v*9.13))
      y-=released*drop*.091*bell(u-.275,.328)*bell(weight-.568,.307)
      // 膝脚上方留出一掌宽小帐篷，松开的被角绕过去、内侧顺势趴平。右脚尖翘着，那里多抬一点。
      const shoe=bell(x-.373,.119)*bell(z-.14,.195),toe=bell(x-.49,.075)*bell(z-.2,.08)
      y+=released*(shoe*(1-smooth(y,.422,.526))*.046+.05*toe)
      if(kind==='HeadHem'){
        x+=roll*.026*sin(a*PI*.56)
        y+=roll*.021*smooth(a,.12,.95)
      }
    }
    // 被头卷过大腿和膝盖时搭在腿上滑过去，不从腿里穿过。几层一起抬，原来的褶子和厚薄都留着。
    if(peel){
      const lap=smooth(peel*(1-smooth(weight,.712,.926)),0,.35)*smooth(x,.06,.13)*(1-smooth(x,.25,.34))*(1-smooth(abs(z-.18),.12,.17))
      const over=.565-.45*Math.max(0,x-.235)-(.367+y-y0)
      y+=.5*lap*(over+sqrt(over*over+.0003))
    }
    const scarf=smooth(x,.185,.272)*(1-smooth(x,.655,.721))*smooth(z,.183,.376)
    const seam=kind==='Liner'?.039+.003*cos(v*PI):kind==='NearHem'||kind==='FarHem'?.061*(1/1.125-inv):0
    const rise=.393+.005*sin(41*x+7*z)+.003*cos(16*x-z*7)-y-seam
    y+=.5*scarf*(rise+sqrt(rise*rise+.000048))
      return out.set(x,y,z)
    }
}
// 每块裁片横着分几格，竖着都是 46 格。
export const quiltCols={Top:62,Turn:13,HeadHem:6}
// 盖成 cover 这样时，某块裁片第 (i,j) 个格点在屋里的什么地方。
export function quiltNodes(cover){
  const bend=quiltWarp(cover)
  return (kind,i,j)=>{
    const p=i/quiltCols[kind],v=j/46,u=kind==='Turn'?p*.144:kind==='HeadHem'?0:p
    let x=.593+u*(.774-.593)+.011*sin(7.1*v+.21)*(1-u)**3
    const z=.142+(2*v-1)*.414+.015*sin(9*u+2*v)
    const drape=.007*sin(14*u+4*v)+.009*sin(43*v+4*u+.93*cos(8*u))+.003*cos(52*u-9*v)
    let y=.367+drape+.0085*sin(10*PI*u)+.022*bell(x-.445,.171)*bell(z-.317,.237)+.0047*sin(6*PI*u+6*v)*bell(v-.5,.28)
    if(kind==='Turn'){y+=.003+.018*sin(PI*p);x-=.004*sin(PI*p)}
    if(kind==='HeadHem'){x-=.009*sin(PI*p);y+=.004-p*.058}
    const q=bend(new T.Vector3(),x,y,z,u,v,p,1/1.125-v,undefined,undefined,kind)
    return q.set(layout.bed.x-q.z,q.y,layout.bed.z+q.x)
  }
}
// 烘焙模型的原始裁片坐标，见 bedcloth.py 的 pattern()。位置和法线均转到世界坐标。
export function quiltAt(cover,kind,a,b){
  const cols=quiltCols[kind]
  if(!cols||!(a>=0&&a<=1&&b>=0&&b<=1))throw RangeError('无效的被面或经纬坐标')
  const node=quiltNodes(cover),pointAt=(i,j)=>node(kind,i,j)
  const i=Math.min(cols-1,Math.floor(a*cols)),j=Math.min(45,Math.floor(b*46))
  const du=a*cols-i,dv=b*46-j
  let A=pointAt(i,j),B=pointAt(i+1,j),C=pointAt(i,j+1),D=pointAt(i+1,j+1)
  const hemi=kind==='HeadHem'
  const origin=hemi?(du>=dv?B:C):(du+dv<=1?A:D)
  let X,Y,dx,dy
  if(hemi){
    X=B.clone().sub(A);Y=D.clone().sub(B)
    if(du<dv){X=D.clone().sub(C);Y=C.clone().sub(A)}
    dx=du-(du>=dv?1:0);dy=dv-(du<dv?1:0)
  }else{
    X=B.clone().sub(A);Y=C.clone().sub(A)
    if(du+dv>1){X=D.clone().sub(C);Y=D.clone().sub(B)}
    dx=du-(du+dv>1?1:0);dy=dv-(du+dv>1?1:0)
  }
  const point=origin.addScaledVector(X,dx).addScaledVector(Y,dy)
  const normal=(hemi?X.cross(Y):Y.cross(X)).normalize()
  return {point,normal}
}
