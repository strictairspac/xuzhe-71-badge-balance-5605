import type { Item, Parameters, PlotPath, Result } from '../core/types'

type Point = { x: number; y: number }
type Candidate = Point & { lean: number; move: number }

const shown = (value: number) => Number(value.toFixed(2))
const tilt = (pin: Point, center: Point) => Math.atan2(center.x - pin.x, center.y - pin.y) * 180 / Math.PI
const validNumbers = (values: number[]) => values.every(value => Number.isFinite(value) && value >= 0)
const inside = (value: number, low: number, high: number) => value >= low && value <= high

export function evaluate(items: Item[], parameters: Parameters): Result {
  const [width,height,pinX,pinY,xMin,xMax,band,limit,step] = ['width','height','pinX','pinY','xMin','xMax','band','angle','step']
    .map(key => Number(parameters[key]))
  const valid = validNumbers([width,height,pinX,pinY,xMin,xMax,band,limit,step]) && width >= 15 && width <= 180 &&
    height >= 15 && height <= 180 && xMin <= xMax && step >= 0.5 && band > 0
  const findings: Result['findings'] = []
  const marks: Result['plot']['marks'] = []
  let total = 0
  let mx = 0
  let my = 0
  let unusable = 0
  const components: Array<{ point: Point; mass: number; name: string; id: string }> = []
  for (const item of valid ? items : []) {
    const [mass,x,y] = ['mass','x','y'].map(key => Number(item.values[key]))
    if (!validNumbers([mass,x,y]) || mass <= 0 || mass > 1000 || x > width || y > height) {
      unusable++
      findings.push({id:item.id,title:item.name,detail:'请检查部件质量为正，中心落在佩面内。',value:'位置或质量无效',tone:'warn'})
      continue
    }
    components.push({point:{x,y},mass,name:item.name,id:item.id})
    total += mass
    mx += mass*x
    my += mass*y
  }
  let layout: Result['plot']['layout']
  let current: number | undefined
  let best: Candidate | undefined
  let conforming = 0
  let currentValid = false
  if (total && !unusable) {
    const center = {x:mx/total,y:my/total}
    const pin = {x:pinX,y:pinY}
    const minX = Math.max(xMin,band)
    const maxX = Math.min(xMax,width-band)
    const yCeiling = height-band
    const safe = (p: Point) => inside(p.x,minX,maxX) && inside(p.y,band,yCeiling) && center.y - p.y >= 2
    current = tilt(pin,center)
    currentValid = safe(pin) && Math.abs(current)<=limit
    const sort = (a: Candidate, b: Candidate) => a.move-b.move || Math.abs(a.lean)-Math.abs(b.lean) || a.y-b.y || a.x-b.x
    for (let col=Math.ceil(minX/step);col<=Math.floor(maxX/step);col++) {
      for (let row=Math.ceil(band/step);row<=Math.floor(yCeiling/step);row++) {
        const candidate = {x:col*step,y:row*step}
        if (!safe(candidate)) continue
        const lean = tilt(candidate,center)
        if (Math.abs(lean)>limit) continue
        conforming++
        const option = {...candidate,lean,move:Math.hypot(candidate.x-pinX,candidate.y-pinY)}
        if (!best || sort(option,best)<0) best=option
      }
    }
    findings.push({
      id:'current-pin',title:'当前背针',detail:`横 ${pinX} mm · 纵 ${pinY} mm · ${safe(pin) ? '处于孔带且在质心上方' : '请核对孔带和质心上方余量'}`,
      value:`${shown(current)}°`,tone:currentValid?'good':'warn',
    })
    if (best) findings.push({id:'relocation',title:'最近合格针位',
      detail:`横 ${shown(best.x)} mm · 纵 ${shown(best.y)} mm · 距原位 ${shown(best.move)} mm`,
      value:`${shown(best.lean)}°`,tone:'good'})
    const [centerX, centerY] = [center.x,center.y]
    for (const part of components) {
      const moment = part.mass*(part.point.x-pinX)
      findings.push({
        id:`moment-${part.id}`,title:part.name,detail:`${part.mass} g · 相对现针横向质量矩 ${shown(moment)} g·mm`,
        value:part.point.x===pinX?'横向居中':part.point.x>pinX?'偏向右':'偏向左',tone:'neutral',
      })
      marks.push({label:part.name,value:shown(moment),group:part.point.x>pinX?'右侧':'左侧'})
    }
    const paths: PlotPath[] = [
      {points:[[centerX-1.5,centerY],[centerX+1.5,centerY]],tone:'neutral'},
      {points:[[centerX,centerY-1.5],[centerX,centerY+1.5]],tone:'neutral'},
      {points:[[pinX,pinY],[centerX,centerY]],tone:currentValid?'good':'warn'},
    ]
    if (best) paths.push({points:[[best.x,best.y],[centerX,centerY]],tone:'good'})
    layout = {
      width,height,
      blocks:maxX>minX && yCeiling>band ? [{x:minX,y:band,width:maxX-minX,height:yCeiling-band,tone:'neutral'}] : undefined,
      paths,
    }
  }
  return {
    headline:!items.length?'待登记部件质量':!valid?'待核对佩面和孔位设置':unusable?`${unusable} 件部件记录待修`:currentValid?'现针位置满足佩戴要求':best?'可重新定位背针':'当前孔带无合格定位',
    summary:valid?`倾角上限 ${limit}° · 孔带横向 ${xMin}–${xMax} mm · 背针至少比质心高 2 mm。`:'请输入有效佩面尺寸、有序孔带和加工步距。',
    metrics:[
      {label:'合计质量',value:total?`${shown(total)} g`:'—',detail:unusable?'仅计入有效部件':'已登记的部件总质量'},
      {label:'佩面质心',value:total && !unusable?`(${shown(mx/total)}, ${shown(my/total)}) mm`:'—',detail:'左上角为原点，向右和向下为正'},
      {label:'现针倾角',value:current===undefined?'—':`${shown(current)}°`,detail:'正值表示质心相对支点向右'},
      {label:'合格候选',value:`${conforming} 处`,detail:'满足边距、姿态与加工网格的孔位'},
    ],
    findings,
    plot:{title:'佩面质心、背针位置与部件横向质量矩',unit:'g·mm',variant:'bars',marks,layout},
  }
}
