// 手臂在一圈步子里怎么摆，照现成的动作来，不自己猜。
// 数据取自 Quaternius 的 Universal Animation Library（CC0 1.0，https://quaternius.com/packs/universalanimationlibrary.html），
// 走路用 Walk_Loop，小跑用 Jog_Fwd_Loop。把左右两侧对齐后取平均，压成每条曲线的平均值加两次谐波。走路误差不到 2 度，小跑最多 8 度。
// 单位是弧度。角度从身侧垂直向下量起，正数在身前。cycle 为 0 时右脚刚落地，左臂摆到最前。
const clips={
 walk:{
  arm:[-.190,.270,.046,.069,.010],
  fore:[.424,.307,.071,.056,.006],
  hand:[.713,.350,.248,.054,.004]
 },
 run:{
  arm:[-.720,.704,-.277,.086,.056],
  fore:[.828,.600,-.016,-.037,.123],
  hand:[1.121,.550,-.016,.036,.089]
 }
}
const {cos,sin}=Math
const wave=([,a,b,c,d],t)=>a*cos(t)+b*sin(t)+c*cos(2*t)+d*sin(2*t)
// 只取围绕平均位置的摆动，平均位置按她的短臂和裙子另定。右臂比左臂晚半圈。
export const swingOf=(clip,joint,cycle,side)=>wave(clips[clip][joint],side==='L'?cycle:cycle+Math.PI)
