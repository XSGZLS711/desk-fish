// 枕头是上下两张格子，在四边的缝上合到一起。离线算（build/）和页面里铺（../pillow.mjs）都照这里数。
// i 从屋里往墙那边数，j 从床头往脚那边数。
export const cols=39,rows=27
/** 平放着、没人枕时多宽、多深、多厚，中间在屋里哪儿。 */
export const size={wide:.74,deep:.52,thick:.20},centre=[1.868,-.378]
// 下面只留靠边这么多格，再往里压在床上看不见。
const RIM=7
const edge=(i,j)=>Math.min(i,cols-1-i,j,rows-1-j)
const under=new Int32Array(cols*rows).fill(-1)
let made=cols*rows
for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){const k=i*rows+j,d=edge(i,j);if(!d)under[k]=k;else if(d<RIM)under[k]=made++}
/** 一共多少个点。上面的排在前面，连着缝；下面的接着排。 */
export const count=made
/** 第 (i,j) 格是第几个点，below 是要下面那一张的，没有存就是 -1。 */
export const at=(i,j,below)=>below?under[i*rows+j]:i*rows+j
