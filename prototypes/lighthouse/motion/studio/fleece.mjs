// 按原版型压陷绒面，背部与手指复用完全相同的核。坐墩向中心沉，边缘保留形状。
import * as T from 'three'
import {squashed,velvet} from '../../art/plush.mjs'
function form(mesh,field,flukes=false){
 const {geometry:g}=mesh,p=g.attributes.position,normal=g.attributes.normal
 const flat=p.array.slice(),norms=normal.array.slice()
 const offsets=[]
 for(let i=0;i<p.count;i++){
   const d=field(p.getX(i),p.getZ(i),p.getY(i))
   const x=p.getX(i),z=p.getZ(i)
   const lever=flukes?T.MathUtils.smoothstep(-.94275467*x-.33348709*z,.137,.237):0
   if(d||lever)offsets.push([i,d,lever])
 }
 mesh.userData.keep=true
 let last=0,previous=0
 return (w,flex=0)=>{
   if(w===last&&flex===previous)return
   previous=flex
   last=w
   for(const [i,d,lever] of offsets){
     const rise=lever*flex
     p.setXYZ(i,flat[3*i]+rise*.0031,flat[3*i+1]+w*d+rise*.0135,flat[3*i+2]+rise*.0058)
   }
   p.needsUpdate=true
   if(w||flex)g.computeVertexNormals()
   else {normal.array.set(norms);normal.needsUpdate=true}
   g.computeBoundingSphere()
 }
}
export function compress(surfaces,cushion){
 const fluff=surfaces.map(m=>form(m,velvet,true))
 const pad=form(cushion,(x,z,y)=>{
   // 按原件腹部与双鳍投影拓宽承重区，芯子被挤到外面一圈，边缘与未受力部分连续过渡。
   const r=((x+.054)/.184)**2+((z+.016)/.178)**2
   return T.MathUtils.smoothstep(y,.001,.021)*(-.0112*(1-T.MathUtils.smoothstep(r,.60,1.36))+.0042*Math.exp(-(((r-1.42)/.34)**2)))
 })
 return (w,flex)=>{fluff.forEach(fn=>fn(w/squashed(w).tall,flex));pad(w)}
}

// 短绒的柔和天光散射和顺毛色差。以材质局部位置取样，压掌阴影使用每帧实际指腹的世界坐标。
export function brush(part){
 const palm={value:new T.Vector4(0,0,0,0)},items=new Set()
 part.traverse(o=>{
   if(!o.isMesh)return
   const m=o.material
   if(!/^plush_(Denim|Fin)$/.test(m.name))return
   if(o.name==='plush_BrushedPile')o.castShadow=false
   // 晨昏直射穿过窗棂会在 30cm 的绒面上投下硬切线，布面用漫射光和近距接触阴影。
   o.receiveShadow=false
   if(items.has(m))return
   items.add(m)
   const key=m.customProgramCacheKey()
   m.customProgramCacheKey=()=>key+'-plush-pile'
   m.onBeforeCompile=shader=>{
     shader.uniforms.whalePress=palm
     shader.vertexShader='varying vec3 plushLocal; varying vec3 plushWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        plushLocal=position;plushWorld=(modelMatrix*vec4(transformed,1.)).xyz;
        #include <project_vertex>`)
     shader.fragmentShader=`
       varying vec3 plushLocal; varying vec3 plushWorld;
       uniform vec4 whalePress;
       float plushGrain(vec3 p){
         vec3 n=fract(floor(p)*vec3(.1031,.1030,.0973));
         n+=dot(n,n.yxz+33.33);
         return fract((n.x+n.y)*n.z)-.5;
       }
     `+shader.fragmentShader.replace('#include <opaque_fragment>',`
       vec3 thread=plushLocal*vec3(1490.,676.,1290.);
       thread.x+=plushLocal.y*670.;
       float velvet=.31*plushGrain(thread)+.106*plushGrain(thread*.413);
       float closePile=1.-smoothstep(.85,4.6,length(fwidth(thread)));
       vec3 dye=max(diffuseColor.rgb,vec3(.008));
       float power=dot(outgoingLight/dye,vec3(.18,.63,.19));
       float facing=1.-max(0.,dot(normal,normalize(vViewPosition)));
       outgoingLight=mix(outgoingLight,dye*(.259+.583*min(2.1,power)),.68);
       outgoingLight+=dye*.25*pow(facing,2.);
       outgoingLight*=1.+closePile*velvet;
       vec3 gap=plushWorld-whalePress.xyz;
       gap.x*=.73;
       float shade=exp(-dot(gap,gap)/.00128)+.53*exp(-dot(gap,gap)/.0046);
       outgoingLight*=1.-.58*whalePress.w*shade;
       #include <opaque_fragment>`)
   }
 })
 return pose=>{
   const q=pose?.palm
   if(q)palm.value.set(q.x,q.y,q.z,1)
   else palm.value.w=0
 }
}
