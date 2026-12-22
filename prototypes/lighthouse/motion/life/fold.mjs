// 跟随真实翻边的表面。只检查右手可达的几列布面和指腹的外轮廓，不改手指蒙皮或布面顶点。
import {quiltAt} from '../studio/quilt.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {outline,touch} from '@desk/hands/touch.mjs'
export function restOnFold(rig,s,amount,adjust){
 if(!amount)return
 const rows=[]
 for(let j=25;j<=36;j++){
   const row=[]
   for(let i=3;i>0;i--)row.push(quiltAt(s.cover,'HeadHem',i/6,j/46).point)
   for(let i=0;i<=13;i++)row.push(quiltAt(s.cover,'Turn',i/13,j/46).point)
   rows.push(row)
 }
 const surfaces=[]
 function add(A,B,C){
   const bx=B.x-A.x,bz=B.z-A.z,cx=C.x-A.x,cz=C.z-A.z
   const det=bx*cz-bz*cx
   if(Math.abs(det)<1e-10)return
   const low=Math.min(A.x,B.x,C.x),high=Math.max(A.x,B.x,C.x)
   surfaces.push(p=>{
     if(p.x<low||p.x>high)return Infinity
     const x=p.x-A.x,z=p.z-A.z
     const b=(x*cz-z*cx)/det,c=(z*bx-x*bz)/det
     return b<0||c<0||b+c>1?Infinity:p.y-A.y-b*(B.y-A.y)-c*(C.y-A.y)
   })
 }
 for(let j=0;j<rows.length-1;j++)for(let i=0;i<rows[j].length-1;i++){
   const a=rows[j],b=rows[j+1]
   add(a[i],a[i+1],b[i]);add(b[i+1],a[i+1],b[i])
 }
 const arm=rig.root.getObjectByName('30__右臂和手')
 const fingers=rig.fingertips??=outline(arm,/^(Index|Thumb|Middle|Ring|Little)0[23]/)
 for(let pass=0;pass<2;pass++){
   rig.bones.UpperArmR.updateWorldMatrix(true,true)
   let gap=Infinity
   touch(arm,fingers,p=>{for(const d of surfaces)gap=Math.min(gap,d(p))})
   if(!Number.isFinite(gap))return
   const correction=amount*Math.max(-.012,Math.min(.012,.00143+.0008*phase(s.cover.weight,.82,1)+.00086*phase(s.cover.weight,.1,.15)*(1-phase(s.cover.weight,.21,.29))-gap))
   if(Math.abs(correction)<.00015)break
   adjust(correction)
 }
}
