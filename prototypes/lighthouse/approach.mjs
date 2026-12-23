// 朝目标走一步，share 是走掉剩下路程的几分之几。差得看不出来就到位，不无限逼近。
// 镜头、天色和灯真的停下来，画面的底图才存得住。
export const approach=(now,to,share,close=1e-4)=>Math.abs(to-now)<close?to:now+(to-now)*share
