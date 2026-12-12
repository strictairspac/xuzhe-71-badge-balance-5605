import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {key:'mass',label:'部件质量',type:'number',min:0.1,max:1000,unit:'g',step:0.1},
  {key:'x',label:'部件中心横坐标（左起）',type:'number',min:0,max:180,unit:'mm',step:0.1},
  {key:'y',label:'部件中心纵坐标（上起）',type:'number',min:0,max:180,unit:'mm',step:0.1},
]

export const seedRecords: Item[] = [
  {id:'B-01',name:'背衬黄铜片',group:'基底',values:{mass:12.4,x:32,y:25},note:'底片近似均匀，以片心入账。'},
  {id:'B-02',name:'青色珐琅面',group:'表面',values:{mass:7.6,x:36,y:20},note:'图层略靠右，翻模后复称。'},
  {id:'B-03',name:'右侧挂珠',group:'垂饰',values:{mass:5.2,x:53,y:39},note:'下方固定小珠，按闭合位置估算。'},
  {id:'B-04',name:'底端编号章',group:'表面',values:{mass:2.4,x:31,y:42},note:'每批编号片的原位一致。'},
  {id:'B-05',name:'左肩压片',group:'夹件',values:{mass:2.7,x:15,y:16},note:'压片被装在左肩外缘。'},
  {id:'B-06',name:'右肩压片',group:'夹件',values:{mass:2.1,x:54,y:16},note:'右肩压片略薄。'},
]
