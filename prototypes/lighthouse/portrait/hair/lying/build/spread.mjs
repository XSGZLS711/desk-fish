// 躺稳时整头头发怎么铺。站着时每一点记成「脑后哪个方位、垂到多低、离脖子多远」，躺下换成「从头顶轮廓的哪边出来、走出多远、叠多高」。
// 真人披着头发睡就是这样搭在枕头上沿外面，不压在背底下，脸、脖子和肩膀都空着。
import {SMALL,UNIT} from '../../../head.mjs'
import {GRID} from '../cage.mjs'
import {layer} from './layers.mjs'
import {apply,smooth} from './turns.mjs'
const {hypot,max,min,abs,sin,cos,atan2,floor,PI}=Math,rad=PI/180
// 站着时最里面和正中间的一层。
const inmost=layer(.1),mid=layer(.5)
// 头顶轮廓当一个圆，头发从圆边出来，走一族不相交的弧线。这十一个数定弧线怎么弯，是用单纯形找的：横着的疏密尽量和站着时一样，不出床，不碰床头板和角落的抱枕。
const RIM=.225*SMALL,CURVE=[.321,.722,4.092,1.513,-1.017,-6.121,.196,-.647,3.063,.507,-.05]
const start=a=>CURVE[0]+CURVE[1]*a+CURVE[10]*a*a
const heading=(th,s)=>{const u=s/.4;return th-u*(CURVE[2]+CURVE[3]*th+CURVE[4]*th*th)-u*u*(CURVE[5]+CURVE[6]*th+CURVE[7]*th*th)-u*u*u*(CURVE[8]+CURVE[9]*th)}
const STEP=.005,LONG=110,LINES=61,WIDE=100
// 后脑勺正中的头发在多高（模型单位）离开头、多高露出来，和两侧的。两侧从 ASIDE 那个方位起算。
const LEAVE=[.95,.5],EXIT=[.1,-.2],ASIDE=[.6,1.35],SOFT=.25
// 离枕头至少多高，一层叠一层压到几成厚。
const LIFT=.02,PILE=.7,FLAT=.35,ABOVE=.012
// 贴着脸和脖子的里层（离脖子几格以内）多跟着头走一段，把脸的边盖住，再往后折到头底下。
const INNER=[1,1.25],HOLD=[.45,-.15]
const headboard=-.862
const aside=a=>smooth(abs(a),...ASIDE),leave=a=>LEAVE[0]+(LEAVE[1]-LEAVE[0])*aside(a),exit=a=>EXIT[0]+(EXIT[1]-EXIT[0])*aside(a)
/** 站着时方位 a 的那一列，连着头的到多高为止。 */
export const rooted=a=>leave(a)+SOFT
/** M 是头的矩阵，bed 是床面有多高。返回一个函数，说站着时头上的一点铺在屋里哪。 */
export function spread(M,bed){
  const [cx,,cz]=apply(M,0,1.25,.2)
  const lines=Array.from({length:LINES},(_,i)=>{
    const th=start((2*WIDE*i/(LINES-1)-WIDE)*rad),line=[[cx+RIM*sin(th),cz-RIM*cos(th)]]
    for(let k=0;k<LONG;k++){const a=heading(th,(k+.5)*STEP),[x,z]=line[k];line.push([x+STEP*sin(a),z-STEP*cos(a)])}
    return line
  })
  function flow(a,s){
    if(s<=0){
      // 压在头底下的那一段：从还连着头的地方直着过来，再从头顶轮廓出去。
      const th=start(max(-WIDE*rad,min(WIDE*rad,a))),h=min(1.2,-s/((leave(a)-exit(a))*UNIT)),x=cx+RIM*sin(th),z=cz-RIM*cos(th),y=leave(a),r=mid(a,y)/UNIT,g=apply(M,r*sin(a),y,GRID.axis-r*cos(a))
      return [x+(g[0]-x)*h,z+(g[2]-z)*h]
    }
    const u=max(0,min(LINES-1.001,(a/rad+WIDE)/(2*WIDE)*(LINES-1))),i=floor(u),g=u-i,v=min(LONG-1.001,s/STEP),k=floor(v),h=v-k
    return [0,1].map(r=>(lines[i][k][r]*(1-h)+lines[i][k+1][r]*h)*(1-g)+(lines[i+1][k][r]*(1-h)+lines[i+1][k+1][r]*h)*g)
  }
  return (X,Y,Z)=>{
    const at=apply(M,X,Y,Z),a=atan2(X,GRID.axis-Z),r=hypot(X,Z-GRID.axis)
    const inside=1-smooth(r,...INNER),l=leave(a),from=l+SOFT+(HOLD[0]-l-SOFT)*inside,to=l-SOFT+(HOLD[1]-l+SOFT)*inside
    // 连着头的那一段也不陷进枕头里。
    if(Y<1.1){const deep=bed(at[0],at[2])+ABOVE-at[1];if(deep>0)at[1]+=deep*smooth(Y,1.1,.8)*(1-.85*smooth(abs(a),.9,1.2))}
    if(Y>=from)return at
    const s=(exit(a)-Y)*UNIT,[x,z]=flow(a,s),k=max(headboard,z),pile=max(-.01,UNIT*r-inmost(a,Y)),y=bed(x,k)+LIFT+PILE*pile*(1-FLAT*smooth(s,.1,.4)),w=smooth(Y,from,to)
    return [at[0]+(x-at[0])*w,at[1]+(y-at[1])*w,at[2]+(k-at[2])*w]
  }
}
