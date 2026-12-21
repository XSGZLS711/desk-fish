// 塔墙的反向天光、檐下的遮蔽和礁石潮痕。外景层不写入室内主光的阴影贴图。
export function coastalLight(group,weather){
  const seen=new Set()
  group.traverse(o=>{
    const m=o.material
    if(!m?.isMeshStandardMaterial||seen.has(m))return
    seen.add(m)
    m.envMapIntensity=.29
    m.onBeforeCompile=shader=>{
      shader.uniforms.season=weather
      shader.vertexShader='varying vec3 shorePoint;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`
        #include <worldpos_vertex>
        shorePoint=(modelMatrix*vec4(transformed,1.)).xyz;
      `)
      shader.fragmentShader='varying vec3 shorePoint;uniform vec3 season;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 p=shorePoint;
        vec3 unitNormal=inverseTransformDirection(normal,viewMatrix);
        vec2 sunDir=vec2(.171,-.9853);
        float direct=dot(unitNormal,vec3(.153,.44,-.885));
        float radius=length(p.xz);
        float axial=dot(p.xz,sunDir);
        float lateral=dot(p.xz,vec2(.9853,.171));
        float side=smoothstep(-.74,.63,direct);
        float tower=(1.-smoothstep(2.48,3.44,abs(lateral)))*(1.-smoothstep(-1.95,1.,axial))*(1.-smoothstep(-.78,.42,p.y));
        float eaves=1.-smoothstep(.06,.334,abs(p.y-2.13));
        float deck=1.-smoothstep(.06,.49,abs(p.y+.278));
        float gloom=max(eaves,deck)*(1.-smoothstep(2.767,3.021,radius));
        float shade=max(tower*.81,1.-side)*(.57*season.x+.48*season.y+.25*season.z);
        vec3 cool=vec3(.091,.137,.205)*diffuseColor.rgb;
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.32,.441,.653)+cool,shade);
        outgoingLight*=1.-.36*gloom;
        outgoingLight+=diffuseColor.rgb*vec3(.217,.081,.032)*side*side*(1.-tower)*season.x;
        float wave=sin(p.x*11.)*.027+cos(p.z*13.)*.033;
        float wet=1.-smoothstep(-3.21,-3.026,p.y+wave);
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.43,.58,.76),wet);
        float edge=1.-smoothstep(-2.41,-1.92,p.y);
        outgoingLight+=diffuseColor.rgb*vec3(.033,.061,.099)*edge*max(0.,.5+unitNormal.y*.5);
        #include <opaque_fragment>
      `)
    }
  })
}
