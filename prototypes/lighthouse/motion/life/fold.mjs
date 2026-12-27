// 跟随真实翻边的表面。只检查手底下那几格布面和指腹的外轮廓，不改手指蒙皮或布面顶点。
import {Vector3} from 'three'
import {quiltCols,quiltFor} from '../studio/quilt.mjs'
import {outline,touch} from '@desk/hands/touch.mjs'
// 手宽不到这么多格，竖着每格两厘米出头。指尖伸过翻边，搭到后面的被面上，再多看这几格。
const SPAN=5,PAST=[9,10,11,12,13]
// 指尖有这么多成在被面上，才算整只手搭着。再少就是被边正从手指底下抽走，按几成收着调，不然最后那一下手会一沉。
const FULL=.4
// 陷进去了就抬到贴着，一遍最多抬 LIFT；悬着的只在离得很近时往下贴一贴，过了 NEAR 就由它去，不然手一抬走，会先被拽在被面上再弹起来。
const LIFT=.012,NEAR=.005
const settle=up=>up>0?Math.min(LIFT,up):up*Math.exp(-((up/NEAR)**2))
/** near 是手搭在竖着第几成。 */
export function restOnFold(rig,s,amount,near,adjust){
 if(!amount)return
 const {at}=quiltFor(s.cover),middle=Math.round(near*46),rows=[]
 for(let j=middle-SPAN;j<=middle+SPAN;j++){
   const row=[]
   for(let i=3;i>0;i--)row.push(at('HeadHem',i/6,j/46).point)
   for(let i=0;i<=13;i++)row.push(at('Turn',i/13,j/46).point)
   for(const i of PAST)row.push(at('Top',i/quiltCols.Top,j/46).point)
   rows.push(row)
 }
 const arm=rig.root.getObjectByName('30__右臂和手')
 const fingers=rig.fingertips??=outline(arm,/^(Index|Thumb|Middle|Ring|Little)0[23]/)
 const tips=rig.fingerspots??=fingers.map(()=>new Vector3())
 for(let pass=0;pass<2;pass++){
   rig.bones.UpperArmR.updateWorldMatrix(true,true)
   let n=0,x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity,gap=Infinity
   touch(arm,fingers,p=>{
     tips[n++].copy(p)
     x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z)
   })
   const over=new Uint8Array(n),under=(A,B,C)=>{
     if(Math.max(A.x,B.x,C.x)<x0||Math.min(A.x,B.x,C.x)>x1||Math.max(A.z,B.z,C.z)<z0||Math.min(A.z,B.z,C.z)>z1)return
     const bx=B.x-A.x,bz=B.z-A.z,cx=C.x-A.x,cz=C.z-A.z,det=bx*cz-bz*cx
     if(Math.abs(det)<1e-10)return
     for(let i=0;i<n;i++){
       const p=tips[i],x=p.x-A.x,z=p.z-A.z,b=(x*cz-z*cx)/det,c=(z*bx-x*bz)/det
       if(b>=0&&c>=0&&b+c<=1){over[i]=1;gap=Math.min(gap,p.y-A.y-b*(B.y-A.y)-c*(C.y-A.y))}
     }
   }
   for(let j=0;j<rows.length-1;j++)for(let i=0;i<rows[j].length-1;i++){
     const a=rows[j],b=rows[j+1]
     under(a[i],a[i+1],b[i]);under(b[i+1],a[i+1],b[i])
   }
   if(!Number.isFinite(gap))return
   const share=Math.min(1,over.reduce((sum,x)=>sum+x,0)/(FULL*n)),correction=amount*share*settle(.0022-gap)
   if(Math.abs(correction)<.00015)break
   adjust(correction)
 }
}
