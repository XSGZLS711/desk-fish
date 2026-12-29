// 两手把头发拢成一束的样子。整片头发往里收：越往手那里越细，在手和小臂后面托着。
import {UNIT} from '../../../head.mjs'
import {GRID,bearing,level} from '../cage.mjs'
import {NA,NY,id} from './cloak.mjs'
import {middle} from './layers.mjs'
import {smooth} from './turns.mjs'
const {abs,sin,cos,exp,max,min,hypot}=Math
// 从多高（模型单位）开始收、到多高收好。束子原来当一格粗，收到 SLIM，头发的厚薄压到 FLAT。
// 两边只收细，不绕到前面去：手从两边伸进来托着，绕过去的几绺会从小臂中间穿过。
const FROM=1.3,TO=.62,SLIM=.6,FLAT=.8
// 手把头发往上托起一点。手底下往下挂的那一截，离手越远越散开、越扁。
const LIFT=.10,HAND=.5,TAIL=.8,THIN=.5,OPEN=.775
// 站着时第 i 列、离脖子 r 的一点，收了 s 成以后在束里哪：以束心为原点，先是朝她左边，再是朝脸。open 是两边张开原来的几成。
function ring(i,r,s,open=1){
  const R=1+(SLIM-1)*s,out=max(.03,R+(r-1)*(1+(FLAT-1)*s)),a=bearing(i)*open
  return [out*sin(a),-out*cos(a),R,a]
}
/** 手里拢着 k 成时，站着时第 i 列第 j 行、离脖子 r 的一点在哪，照头的坐标。 */
export function held(i,j,r,k){
  const y=level(j),s=k*smooth(y,FROM,TO),[u,v,R]=ring(i,r,s)
  return [u,y+s*LIFT*exp(-(((y-HAND)/.5)**2)),GRID.axis-(1-R)+v]
}
// 脑后正中的几列。
const mids=[...Array(NA).keys()].filter(i=>abs(bearing(i))<.45)
/** 手底下往下挂的那一截也卷成一束：照正中几列在哪、朝哪，两边的往里弯。x 是结点在哪，out 是往外一格往哪走，under 是床面多高。返回卷好的两样。 */
export function roll(x,out,k,under){
  const P=Float64Array.from(x),N=Float64Array.from(out),rows=[...Array(NY).keys()].map(j=>{
    const at=[0,0,0],away=[0,0,0],wide=[0,0,0]
    for(const i of mids)for(let e=0;e<3;e++){at[e]+=x[3*id(i,j)+e]/mids.length;away[e]+=out[3*id(i,j)+e]}
    for(let i=0;i<NA;i++)for(let e=0;e<3;e++)wide[e]+=sin(bearing(i))*x[3*id(i,j)+e]
    return {at,away,wide}
  })
  for(let j=1;j<NY;j++){
    const y=level(j),share=k*smooth(y,.75,.35)*(1-TAIL*smooth(y,-.6,-2.1))
    if(!share)continue
    // 束子顺着走的方向，朝外的方向，横着的方向。
    const {at,away,wide}=rows[j],along=[0,1,2].map(e=>rows[min(NY-1,j+1)].at[e]-rows[j-1].at[e]),l=hypot(...along),t=along.map(v=>v/l)
    const g=away[0]*t[0]+away[1]*t[1]+away[2]*t[2],b=away.map((v,e)=>v-g*t[e]),m=hypot(...b),B=b.map(v=>v/m)
    let X=[B[1]*t[2]-B[2]*t[1],B[2]*t[0]-B[0]*t[2],B[0]*t[1]-B[1]*t[0]]
    if(X[0]*wide[0]+X[1]*wide[1]+X[2]*wide[2]<0)X=X.map(v=>-v)
    // 正中几列的弧顶比平均高一点，束心从弧顶往里退一个半径。
    const top=mids.reduce((sum,i)=>sum-ring(i,middle[j*NA+i],1)[1],0)/mids.length,deep=1+(THIN-1)*smooth(y,.6,-.1),open=1+(OPEN-1)*smooth(y,.5,-.3)
    for(let i=0;i<NA;i++){
      const [u,v,,a]=ring(i,middle[j*NA+i],1,open),q=3*id(i,j),to=[0,1,2].map(e=>at[e]+UNIT*(u*X[e]+(-v-top)*deep*B[e])),low=under(to[0],to[2])+.012
      if(to[1]<low)to[1]=low
      const l=FLAT*hypot(out[q],out[q+1],out[q+2])
      for(let e=0;e<3;e++){P[q+e]+=share*(to[e]-P[q+e]);N[q+e]+=share*(l*(sin(a)*X[e]+cos(a)*B[e])-N[q+e])}
    }
  }
  return [P,N]
}
/** 每个结点被手拢着时在头上哪，手拉得住它几成。 */
export const grasp=[...Array(NA*NY).keys()].map(a=>{const i=a/NY|0,j=a%NY;return {at:held(i,j,middle[j*NA+i],1),k:smooth(level(j),.12,.45)}})
