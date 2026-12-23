// 行走中的裙料以髋为原点、角色朝向为轴。膝盖向前托起前摆，屈腿时脚跟带起后侧花边。
// 在自由步及抚摸小鲸的收势时附加位移，实拍、深度阴影和离线蒙皮采用同一组支点。
export function tailor(T,root,pouf){
 const support=`
uniform float stepDrape;
uniform vec4 stoolOrigin;
uniform vec3 hemHip,hemKL,hemKR,hemPL,hemPR,hemAL,hemAR;
float pushKnee(float x,vec3 l){
 return smoothstep(.037,.215,l.z)*(1.-smoothstep(.021,.165,abs(x-l.x)));
}
float pushHeel(float x,vec3 l){
 return smoothstep(-.373,-.204,l.y)*(1.-smoothstep(.046,.203,abs(x-l.x)));
}
`
 const bend=`
if(supportKind==2.&&stepDrape>0.){
 vec3 local=transformed*.2-hemHip;
 float x=local.x,y=local.y,z=local.z;
 vec3 l=x>0.?hemKL:hemKR,a=x>0.?hemAL:hemAR,hand=x>0.?hemPL:hemPR;
 float power=max(pushKnee(x,hemKL),pushKnee(x,hemKR));
 float lift=power*(1.-smoothstep(-.08,.072,y))*smoothstep(.013,.118,z);
 float rear=max(pushHeel(x,hemAL),pushHeel(x,hemAR));
 float kick=rear*smoothstep(-.042,.075,-z)*smoothstep(-.027,.119,-y);
 float fan=smoothstep(.075,.143,abs(l.x))*smoothstep(.084,.168,abs(x))*(1.-smoothstep(.071,.188,abs(z-l.z)))*smoothstep(-.04,.078,-y);
 float pull=smoothstep(.072,.148,abs(x))*(1.-smoothstep(.035,.184,abs(z)))*smoothstep(-.04,.067,-y)*smoothstep(-.27,-.157,a.y);
 float pinch=(1.-smoothstep(.028,.095,hand.y))*(1.-smoothstep(.252,.316,abs(hand.x)))*
   (1.-smoothstep(.046,.145,abs(z-hand.z)))*smoothstep(.136-.050*smoothstep(.077,.13,hand.z),.218-.020*smoothstep(.077,.13,hand.z),abs(x))*smoothstep(.013,.075,-y);
 float topLayer=hemPart>8.5?1.:0.;
 float bias=topLayer*smoothstep(.086,.153,z)*smoothstep(-.074,.05,-y);
 transformed.z+=5.*stepDrape*(.139*lift-.127*kick+.031*bias-.034*pinch*smoothstep(.053,.147,z)*smoothstep(.077,.13,hand.z));
 transformed.x+=5.*stepDrape*(.046*lift+.021*kick+.042*fan+.033*pull-.051*pinch)*tanh(12.*x);
 transformed.y+=5.*stepDrape*(.056*lift+.053*kick+.008*bias)*(1.-smoothstep(-.142,-.012,y));
 if(stoolOrigin.w>0.){
   vec3 q=transformed*.2-hemHip;
   // 左手扶裙时三层一起给大腿留一点余量，避免内衬顶出裙褶。
   if(hemPart==7.||hemPart==8.||hemPart==5.){
     float room=smoothstep(.059,.106,q.x)*(1.-smoothstep(.152,.21,q.x))*
       smoothstep(.03,.065,-q.y)*(1.-smoothstep(.112,.16,-q.y))*(1.-smoothstep(.035,.092,abs(q.z-.065)));
     q.x+=.003*room*stepDrape*(1.-smoothstep(.57,.69,length(stoolOrigin.xz-hemHip.xz)));
   }
   vec3 offset=q+hemHip-stoolOrigin.xyz;
   float r=length(offset.xz),h=offset.y,scale=stoolOrigin.w;
   float shell=scale*(.258-.022*smoothstep(.17,.273,h)-.011*smoothstep(.278,.312,h)-.16*smoothstep(.307,.392,h));
   float margin=hemPart==7.?.0075:hemPart==8.?.0125:.0025;
   float gap=shell+margin+.021-r;
   if(gap>0.){
      float press=gap+.021*(exp(-gap/.021)-1.);
      q.xz+=press*offset.xz/max(.00001,r);
      q.y+=.17*press;
   }
   transformed=(q+hemHip)*5.;
 }
}
`
 const smooth=T.MathUtils.smoothstep,{max}=Math,V=()=>new T.Vector3()
 const rig={root,bones:{}}
 for(const name of ['Hips','ShinL','ShinR','FootL','FootR','HandL','HandR'])rig.bones[name]=root.getObjectByName(name)
 // 软墩侧面、双股绳和顶垫的联合轮廓。按实际底座外径缩放，顶面高度随接触锚点校准。
 const seat=V(),stoolOrigin=new T.Vector4(0,0,0,0)
 const hp=V(),kl=V(),kr=V(),pl=V(),pr=V(),al=V(),ar=V()
 const mm=(v)=>rig.root.worldToLocal(v).multiplyScalar(.2)
 // 屈膝前脚跟先起，带动同侧裙料。限制支点回收速度，避免换腿时布面追着踝骨骤然折返。
 const trails=[V(),V()]
 let sampled=-Infinity
 function gather(time){
   mm(rig.bones.Hips.getWorldPosition(hp))
   stoolOrigin.w=0
   if(pouf){
    mm(seat.set(pouf.x,pouf.y-.305,pouf.z))
    const scale=pouf.outer/.257
    if(Math.hypot(seat.x-hp.x,seat.z-hp.z)<.69+.26*Math.max(0,scale-1))
      stoolOrigin.set(seat.x,seat.y,seat.z,scale)
   }
   mm(rig.bones.ShinL.getWorldPosition(kl)).sub(hp)
   mm(rig.bones.ShinR.getWorldPosition(kr)).sub(hp)
   mm(rig.bones.HandL.getWorldPosition(pl)).sub(hp)
   mm(rig.bones.HandR.getWorldPosition(pr)).sub(hp)
   mm(rig.bones.FootL.getWorldPosition(al)).sub(hp)
   mm(rig.bones.FootR.getWorldPosition(ar)).sub(hp)
   const dt=time-sampled
   const follow=(k,a,b)=>{
     const pace=(v,prior,rate)=>dt<0||dt>.15?v:Math.max(prior-rate*dt,Math.min(prior+rate*dt,v))
     k.z=pace(max(k.z,.024+.132*smooth(a.y,-.371,-.213)),b.z,2.13)
     a.y=pace(a.y,b.y,1.82)
     b.set(k.x,a.y,k.z)
   }
   follow(kl,al,trails[0])
   follow(kr,ar,trails[1])
   sampled=time
 }
 function liftWardrobe(v,top,part){
  const x=v.x*.2-hp.x,y=v.y*.2-hp.y,z=v.z*.2-hp.z
  const foot=l=>smooth(l.z,.037,.215)*(1-smooth(Math.abs(x-l.x),.021,.165))
  const power=max(foot(kl),foot(kr))
  const bend=power*(1-smooth(y,-.08,.072))*smooth(z,.013,.118)
  const heel=l=>smooth(l.y,-.373,-.204)*(1-smooth(Math.abs(x-l.x),.046,.203))
  const rear=max(heel(al),heel(ar))
  const kick=rear*smooth(-z,-.042,.075)*smooth(-y,-.027,.119)
  const l=x>0?kl:kr,a=x>0?al:ar
  const fan=smooth(Math.abs(l.x),.075,.143)*smooth(Math.abs(x),.084,.168)*(1-smooth(Math.abs(z-l.z),.071,.188))*smooth(-y,-.04,.078)
  const pull=smooth(Math.abs(x),.072,.148)*(1-smooth(Math.abs(z),.035,.184))*smooth(-y,-.04,.067)*smooth(a.y,-.27,-.157)
  const hand=x>0?pl:pr
  const pinch=(1-smooth(hand.y,.028,.095))*(1-smooth(Math.abs(hand.x),.252,.316))*
     (1-smooth(Math.abs(z-hand.z),.046,.145))*smooth(Math.abs(x),.136-.050*smooth(hand.z,.077,.13),.218-.020*smooth(hand.z,.077,.13))*smooth(-y,.013,.075)
  const bias=top*smooth(z,.086,.153)*smooth(-y,-.074,.05)
  v.z+=5*stepDrape.value*(.139*bend-.127*kick+.031*bias-.034*pinch*smooth(z,.053,.147)*smooth(hand.z,.077,.13))
  v.x+=5*stepDrape.value*(.046*bend+.021*kick+.042*fan+.033*pull-.051*pinch)*Math.tanh(12*x)
  v.y+=5*stepDrape.value*(.056*bend+.053*kick+.008*bias)*(1-smooth(y,-.142,-.012))
  if(stoolOrigin.w>0){
    const qx=v.x*.2-hp.x,qy=v.y*.2-hp.y,qz=v.z*.2-hp.z
    const s=stoolOrigin
    if(!top){
      const room=smooth(qx,.059,.106)*(1-smooth(qx,.152,.21))*smooth(-qy,.03,.065)*
        (1-smooth(-qy,.112,.16))*(1-smooth(Math.abs(qz-.065),.035,.092))
      v.x+=5*.003*room*stepDrape.value*(1-smooth(Math.hypot(s.x-hp.x,s.z-hp.z),.57,.69))
    }
    const dx=v.x*.2-s.x,dz=v.z*.2-s.z,h=v.y*.2-s.y,r=Math.hypot(dx,dz)
    const shell=s.w*(.258-.022*smooth(h,.17,.273)-.011*smooth(h,.278,.312)-.16*smooth(h,.307,.392))
    const margin=part==='02'?.0075:part==='24'?.0125:.0025
    const gap=shell+margin+.021-r
    if(gap>0){
      const press=5*(gap+.021*(Math.exp(-gap/.021)-1))
      v.x+=press*dx/max(.00001,r)
      v.z+=press*dz/max(.00001,r)
      v.y+=.17*press
    }
  }
  return v
 }
 const stepDrape={value:0}
 const uniforms={stepDrape,stoolOrigin:{value:stoolOrigin}}
 for(const [key,value] of Object.entries({hemHip:hp,hemKL:kl,hemKR:kr,hemPL:pl,hemPR:pr,hemAL:al,hemAR:ar}))uniforms[key]={value}
 const seen=new Set()
 function install(m){
  if(!m||seen.has(m))return
  seen.add(m)
  const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.onBeforeCompile=(shader,r)=>{
    compile.call(m,shader,r)
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader=support+shader.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\n'+bend)
  }
  m.customProgramCacheKey=()=>key+'-stride'
  m.needsUpdate=true
 }
 root.traverse(mesh=>{
  if(!mesh.isSkinnedMesh||!/^((02|05|06|24)__|围裙_)/.test(mesh.name))return
  install(mesh.material)
  install(mesh.customDepthMaterial)
  const sample=mesh.getVertexPosition,part=mesh.name.slice(0,2),top=Number(/^(06__|围裙_)/.test(mesh.name))
  mesh.getVertexPosition=function(i,v){
   sample.call(this,i,v)
   return stepDrape.value?liftWardrobe(v,top,part):v
  }
 })
 let began=Infinity,last=-Infinity
 return (moving,time,blocked,retreat=0)=>{
  if(blocked||time<last){began=Infinity;last=-Infinity}
  if(moving&&!blocked){
   if(time-last>.59)began=time===0?-.103:time
   last=time
  }
  const amount=smooth(time-began,0,.103)*(1-smooth(time-last,.214,.59))*(1-.7*retreat)
  stepDrape.value=amount
  if(amount)gather(time)
  else sampled=-Infinity
 }
}
