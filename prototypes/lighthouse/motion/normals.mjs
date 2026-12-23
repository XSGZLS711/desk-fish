// 平滑法线：每个面按面积把朝向加到三个角上，再归一。算法和结果同 three 的 computeVertexNormals，
// 只是直接读写数组，并且可以只算挑出来的面和点。每帧都要变形的布面用它，省下大半时间。
export function smoothNormals(normal,position,index,faces,points){
  for(let k=0;k<points.length;k++){
    const j=3*points[k]
    normal[j]=normal[j+1]=normal[j+2]=0
  }
  for(let k=0;k<faces.length;k++){
    const f=3*faces[k],a=3*index[f],b=3*index[f+1],c=3*index[f+2]
    const bx=position[b],by=position[b+1],bz=position[b+2]
    const ux=position[c]-bx,uy=position[c+1]-by,uz=position[c+2]-bz
    const vx=position[a]-bx,vy=position[a+1]-by,vz=position[a+2]-bz
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
    normal[a]+=x;normal[a+1]+=y;normal[a+2]+=z
    normal[b]+=x;normal[b+1]+=y;normal[b+2]+=z
    normal[c]+=x;normal[c+1]+=y;normal[c+2]+=z
  }
  for(let k=0;k<points.length;k++){
    const j=3*points[k],x=normal[j],y=normal[j+1],z=normal[j+2]
    const scale=1/(Math.sqrt(x*x+y*y+z*z)||1)
    normal[j]=x*scale;normal[j+1]=y*scale;normal[j+2]=z*scale
  }
}
export const all=count=>Uint32Array.from({length:count},(_,i)=>i)
