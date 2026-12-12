import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {key:'width',label:'佩面宽',type:'number',min:15,max:180,unit:'mm'},
  {key:'height',label:'佩面高',type:'number',min:15,max:180,unit:'mm'},
  {key:'pinX',label:'现针横坐标',type:'number',min:0,max:180,unit:'mm',step:0.5},
  {key:'pinY',label:'现针纵坐标',type:'number',min:0,max:180,unit:'mm',step:0.5},
  {key:'xMin',label:'孔带最左位置',type:'number',min:0,max:180,unit:'mm'},
  {key:'xMax',label:'孔带最右位置',type:'number',min:0,max:180,unit:'mm'},
  {key:'band',label:'离边最小距离',type:'number',min:1,max:60,unit:'mm'},
  {key:'angle',label:'佩面倾角上限',type:'number',min:0,max:40,unit:'°',step:0.5},
  {key:'step',label:'钻孔网格步距',type:'number',min:0.5,max:20,unit:'mm',step:0.5},
]

export const scenarios: Scenario[] = [
  {name:'原版模定位',description:'保留 24–48 mm 的背针可布置孔带。',values:{width:64,height:50,pinX:30,pinY:10,xMin:24,xMax:48,band:7,angle:6,step:2}},
  {name:'固定窄孔带',description:'已装名牌占据中央，将背针限制在左侧孔带。',values:{width:64,height:50,pinX:30,pinY:10,xMin:20,xMax:29,band:7,angle:6,step:2}},
  {name:'细加工头复试',description:'改用 1 mm 小网格，并按展售倾角上限 3° 试排。',values:{width:64,height:50,pinX:36,pinY:8,xMin:28,xMax:46,band:8,angle:3,step:1}},
]
