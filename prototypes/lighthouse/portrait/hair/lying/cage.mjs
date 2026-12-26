// 整头头发当一片来弯用的格子。站着时每一点记成「脑后哪个方位、多高、离脖子多远」，格子上每个结点管一处挪到哪、朝外的方向怎么转。
// 一点落在四乘四个结点中间，按三次 B 样条取，弯起来处处顺，法线也跟着算得出来。着色器里和这里各有一份，算法一样。
const {atan2,hypot,sin,cos,PI,floor,max,min}=Math
// 方位从正后方量起，左右各 turn 度，每 step 度一列。从 top 那么高往下，每 drop 一行。脖子的轴在 z=axis。都是人物模型的单位，一格 .2 米。
export const GRID={turn:100,step:10,top:1.5,drop:.2,across:21,down:19,axis:.3}
const {turn,step,top,drop,across,down,axis}=GRID,rad=PI/180
export const count=across*down
/** 第 i 列在脑后哪个方位（弧度），第 j 行多高。 */
export const bearing=i=>(i*step-turn)*rad,level=j=>top-j*drop
/** 第 i 列第 j 行的结点站着时在哪，r 是离脖子多远。 */
export const spot=(i,j,r)=>[r*sin(bearing(i)),level(j),axis-r*cos(bearing(i))]
function spline(f,b){const g=1-f;b[0]=g*g*g/6;b[1]=(3*f*f*f-6*f*f+4)/6;b[2]=(-3*f*f*f+3*f*f+3*f+1)/6;b[3]=f*f*f/6}
const bu=[0,0,0,0],bv=[0,0,0,0]
/** 这一点夹在哪十六个结点中间，写进 at，各占几成，写进 share。返回它离脖子多远。 */
export function between(x,y,z,at,share){
  const u=(atan2(x,axis-z)/rad+turn)/step,v=(top-y)/drop,i=max(0,min(across-2,floor(u))),j=max(0,min(down-2,floor(v)))
  spline(max(0,min(1,u-i)),bu);spline(max(0,min(1,v-j)),bv)
  for(let a=0;a<4;a++)for(let b=0;b<4;b++){
    at[4*a+b]=max(0,min(across-1,i+a-1))+across*max(0,min(down-1,j+b-1))
    share[4*a+b]=bu[a]*bv[b]
  }
  return hypot(x,z-axis)
}
const near=new Int32Array(16),part=new Float64Array(16),sum=new Float64Array(9)
/**
 * 站着时在 (x,y,z) 的一点，比整个跟着头走多挪了多少，写进 to。middle 是每个结点那一处头发中间一层离脖子多远。
 * moves 九个数一组：中间那一层多挪多少，从那里往里走一格、往外走一格又各多挪多少。
 */
export function read(x,y,z,middle,moves,to){
  const r=between(x,y,z,near,part)
  let m=0
  sum.fill(0)
  for(let q=0;q<16;q++){
    m+=part[q]*middle[near[q]]
    for(let e=0;e<9;e++)sum[e]+=part[q]*moves[9*near[q]+e]
  }
  for(let e=0;e<3;e++)to[e]=sum[e]+(r-m)*sum[e+(r<m?3:6)]
  return to
}
const f=x=>x.toFixed(6)
/** 着色器里的那份。cage 是一张图，每个结点三格：（多挪多少，中间一层离脖子多远），往里走一格，往外走一格。cageHome 是头在哪，caged 是整头头发有几成照格子摆。 */
export const glsl=/* glsl */`
  uniform highp sampler2D cage;
  uniform mat4 cageHome;
  uniform float caged;
  // b 是十六个结点里横着或竖着的四份，d 是沿这个方向变多快。
  void cageSpline(float f,out vec4 b,out vec4 d){
    float g=1.-f,f2=f*f,f3=f2*f;
    b=vec4(g*g*g,3.*f3-6.*f2+4.,-3.*f3+3.*f2+3.*f+1.,f3)/6.;
    d=vec4(-g*g,3.*f2-4.*f,-3.*f2+2.*f+1.,f2)*.5;
  }
  // p、n 是站着时的位置和法线。q 是弯过以后在屋里哪，m 是法线，away 是从脖子往外的方向如今朝哪。
  void inCage(vec3 p,vec3 n,out vec3 q,out vec3 m,out vec3 away){
    vec2 o=vec2(p.x,${f(axis)}-p.z);
    float r=max(.02,length(o)),u=(atan(o.x,o.y)*${f(1/rad)}+${f(turn)})/${f(step)},v=(${f(top)}-p.y)/${f(drop)};
    vec2 k=clamp(floor(vec2(u,v)),vec2(0.),vec2(${f(across-2)},${f(down-2)})),f=clamp(vec2(u,v)-k,0.,1.);
    vec4 bu,du,bv,dv;cageSpline(f.x,bu,du);cageSpline(f.y,bv,dv);
    // 先看这一点在中间一层的里面还是外面。
    float mid=0.;
    for(int j=0;j<4;j++)for(int i=0;i<4;i++)mid+=bu[i]*bv[j]*texelFetch(cage,ivec2(clamp(int(k.x)+i-1,0,${across-1}),clamp(int(k.y)+j-1,0,${down-1})),0).w;
    int side=r<mid?${across}:${2*across};
    vec4 A=vec4(0.),Au=A,Av=A;vec3 B=vec3(0.),Bu=B,Bv=B;
    for(int j=0;j<4;j++)for(int i=0;i<4;i++){
      ivec2 c=ivec2(clamp(int(k.x)+i-1,0,${across-1}),clamp(int(k.y)+j-1,0,${down-1}));
      vec4 a=texelFetch(cage,c,0);vec3 b=texelFetch(cage,c+ivec2(side,0),0).xyz;
      float w=bu[i]*bv[j],wu=du[i]*bv[j],wv=bu[i]*dv[j];
      A+=w*a;Au+=wu*a;Av+=wv*a;B+=w*b;Bu+=wu*b;Bv+=wv*b;
    }
    mat3 turned=mat3(cageHome);
    q=(cageHome*vec4(p,1.)).xyz+A.xyz+(r-A.w)*B;
    // 沿着面往两个方向各走一点，看落到哪边。
    vec3 out1=vec3(o.x/r,0.,-o.y/r),round1=vec3(o.y,0.,o.x)/(r*r);
    vec3 a=normalize(abs(n.y)<.9?vec3(n.z,0.,-n.x):vec3(0.,-n.z,n.y)),b=cross(n,a);
    vec3 s=vec3(dot(round1,a)*${f(1/rad/step)},-a.y/${f(drop)},dot(out1,a)),t=vec3(dot(round1,b)*${f(1/rad/step)},-b.y/${f(drop)},dot(out1,b));
    vec3 da=turned*a+Au.xyz*s.x+Av.xyz*s.y+(s.z-Au.w*s.x-Av.w*s.y)*B+(r-A.w)*(Bu*s.x+Bv*s.y);
    vec3 db=turned*b+Au.xyz*t.x+Av.xyz*t.y+(t.z-Au.w*t.x-Av.w*t.y)*B+(r-A.w)*(Bu*t.x+Bv*t.y);
    m=normalize(cross(da,db));
    away=normalize(turned*out1+B);
  }
`
