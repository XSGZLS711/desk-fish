// 只在室内材质上叠加位置相关的漫反射遮蔽。保留太阳、窗格投影、点灯和人物的独立明暗。
import * as T from 'three'
export function bounce(m){
  const weight={value:new T.Vector3(1,0,0)}
  for(const material of new Set([...Object.values(m).flat(),...(m.pbr?.materials.values()||[])])){
    if(!material?.isMeshStandardMaterial || material.userData.customShader)continue
    material.onBeforeCompile=shader=>{
      shader.uniforms.roomWeather=weight
      shader.vertexShader='varying vec3 studioPoint;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`
        #include <worldpos_vertex>
        studioPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      `)
      shader.fragmentShader='varying vec3 studioPoint;uniform vec3 roomWeather;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 pRoom=studioPoint;
        float radRoom=length(pRoom.xz);
        float settle=1.-smoothstep(.015,.46,pRoom.y);
        float recess=smoothstep(2.08,2.805,radRoom);
        float ledge=1.-smoothstep(.005,.154,abs(pRoom.y-2.06));
        float carpet=1.-smoothstep(.021,.065,pRoom.y);
        vec2 edgeDesk=max(abs(pRoom.xz-vec2(-2.39,0.))-vec2(.36,.999),vec2(0.));
        vec2 edgeBed=max(abs(pRoom.xz-vec2(2.024,-.055))-vec2(.56,.853),vec2(0.));
        float contact=1.-smoothstep(.0,.26,min(length(edgeDesk),length(edgeBed)));
        float nearSeat=smoothstep(1.43,1.63,radRoom)*(1.-smoothstep(.69,.82,abs(pRoom.x)/max(.01,radRoom)))*step(pRoom.z,0.);
        float rimBay=smoothstep(.84,2.58,-pRoom.z)*(1.-smoothstep(1.55,2.32,abs(pRoom.x)));
        float corner=(1.-.36*recess)*(1.-.26*recess*ledge)*(1.-.27*settle*recess);
        corner*=1.-carpet*.54*max(contact,nearSeat);
        // 低能量漫反射保留在弧窗凹角。全局照明和色温分别由主光和环境反射决定。
        vec3 rim=roomWeather.x*vec3(.25,.119,.052)+roomWeather.y*vec3(.041,.06,.145)+roomWeather.z*vec3(.063,.083,.107);
        float beneath=1.-smoothstep(.0,.043,abs(pRoom.y-.19));
        float welt=1.-smoothstep(.0,.038,abs(pRoom.y-.203));
        float edgeSeat=(1.-smoothstep(.0,.19,abs(radRoom-2.59)))*nearSeat;
        corner*=1.-edgeSeat*(.22*beneath+.11*welt);
        outgoingLight*=corner*(vec3(1.)+rimBay*rim);
        #include <opaque_fragment>
      `)
    }
  }
  return ({weather:w})=>weight.value.set(w.sunset,w.night,w.rain)
}
