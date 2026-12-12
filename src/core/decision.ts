import type { Handoff, HandoffPurpose, Snapshot } from './types'

export type Relocation = { x: number; y: number; lean: number; move: number; holeBandX: number; limit: number }
export type ShiftGroup = { key: string; runs: Array<{ run: Snapshot; relocation: Relocation }> }
export type ShiftDecision = {
  key: string
  runIds: string[]
  winnerId: string
  winner: Relocation
  losers: Relocation[]
  holeOrder: Array<{ runId: string; holeLabel: string }>
  bothSigned: boolean
}

const round2 = (value: number) => Math.round(value * 100) / 100

/** 从演算结论里取出「最近合格针位」；没有合格落点的演算不参与本班取舍。 */
export function relocationOf(run: Snapshot): Relocation | undefined {
  const finding = run.result.findings.find(item => item.id === 'relocation')
  if (!finding) return
  const match = finding.detail.match(/横\s*([\d.]+)\s*mm\s*·\s*纵\s*([\d.]+)\s*mm\s*·\s*距原位\s*([\d.]+)\s*mm/)
  const leanMatch = finding.value.match(/-?[\d.]+/)
  if (!match || !leanMatch) return
  const x = Number(match[1])
  const y = Number(match[2])
  const move = Number(match[3])
  const lean = Number(leanMatch[0])
  if (![x, y, move, lean].every(Number.isFinite)) return
  const holeBandX = Number(run.parameters.xMax)
  const limit = Number(run.parameters.angle)
  if (!Number.isFinite(holeBandX) || !Number.isFinite(limit)) return
  return { x, y, lean, move, holeBandX, limit }
}

/**
 * 同一枚样章的针位分组键：相同试算方案、同一套部件称量册输入、同一倾角上限的
 * 合格针位归为一组。两个班共用同一站点存储，本班只在同组内做采用/留样取舍，
 * 往班的凭证不参与分组，仍按原样可查。
 */
export function shiftKeyOf(run: Snapshot): string {
  return JSON.stringify([
    run.scenario,
    run.parameters.angle,
    [...run.inputs].sort(),
  ])
}

/** 把演算历史按样章针位分组，只保留有两处及以上合格针位的组。 */
export function buildShiftGroups(runs: Snapshot[]): ShiftGroup[] {
  const groups = new Map<string, ShiftGroup['runs']>()
  for (const run of runs) {
    const relocation = relocationOf(run)
    if (!relocation) continue
    const key = shiftKeyOf(run)
    const group = groups.get(key)
    if (group) group.push({ run, relocation })
    else groups.set(key, [{ run, relocation }])
  }
  return [...groups.entries()]
    .filter(([, entries]) => entries.length >= 2)
    .map(([key, entries]) => ({ key, runs: entries }))
}

/**
 * 本班采用规则（与试算页枚举网格的排序一致）：
 * 先比夹具挪动距离，移动越小越优先；距离相同再取倾角绝对值更小的针位。
 */
export function rankEntries(entries: ShiftGroup['runs']) {
  return [...entries].sort((a, b) =>
    a.relocation.move - b.relocation.move ||
    Math.abs(a.relocation.lean) - Math.abs(b.relocation.lean) ||
    a.relocation.y - b.relocation.y ||
    a.relocation.x - b.relocation.x)
}

export function decideShift(group: ShiftGroup, handoffs: Handoff[]): ShiftDecision {
  const ranked = rankEntries(group.runs)
  const winnerEntry = ranked[0]
  const runIds = ranked.map(entry => entry.run.id)
  const signedIds = new Set(handoffs.map(item => item.runId))
  const holeOrder = [...group.runs]
    .sort((a, b) => a.relocation.holeBandX - b.relocation.holeBandX)
    .map((entry, index) => ({ runId: entry.run.id, holeLabel: ['甲孔', '乙孔', '丙孔', '丁孔'][index] ?? `第${index + 1}孔` }))
  return {
    key: group.key,
    runIds,
    winnerId: winnerEntry.run.id,
    winner: winnerEntry.relocation,
    losers: ranked.slice(1).map(entry => entry.relocation),
    holeOrder,
    bothSigned: runIds.every(id => signedIds.has(id)),
  }
}

/** 汇总所有样章针位组的本班决定，供页面结论区与导出凭证共用。 */
export function shiftDecisions(runs: Snapshot[], handoffs: Handoff[]): ShiftDecision[] {
  return buildShiftGroups(runs).map(group => decideShift(group, handoffs))
}

export function purposeForRun(runId: string, decisions: ShiftDecision[]): HandoffPurpose | undefined {
  for (const decision of decisions) {
    if (!decision.runIds.includes(runId)) continue
    return runId === decision.winnerId ? 'adopt' : 'retain'
  }
}

export function purposeLabel(purpose: HandoffPurpose | undefined): string {
  if (purpose === 'adopt') return '本班采用'
  if (purpose === 'retain') return '留样'
  return '待签齐后定用途'
}

export function holeLabelOf(runId: string, decisions: ShiftDecision[]): string {
  for (const decision of decisions) {
    const found = decision.holeOrder.find(item => item.runId === runId)
    if (found) return found.holeLabel
  }
  return ''
}

export function relocationText(value: Relocation): string {
  return `横 ${round2(value.x)} mm · 纵 ${round2(value.y)} mm · 移针 ${round2(value.move)} mm · 倾角 ${round2(value.lean)}°`
}

/** 采用/留样的取舍理由，两份凭证各写一份，口径一致。 */
export function rationaleText(decision: ShiftDecision, purpose: HandoffPurpose): string {
  const loser = decision.losers[0]
  const head = purpose === 'adopt'
    ? '本班采用该针位：同组合格针位均在放宽后的倾角上限内，按夹具挪动最小优先。'
    : '该针位留样：同组合格针位均在放宽后的倾角上限内，本班采用夹具挪动更小的针位。'
  const lines = [
    head,
    `采用针位：${relocationText(decision.winner)}（孔带上限 ${decision.winner.holeBandX} mm，倾角上限 ${decision.winner.limit}°）。`,
  ]
  if (loser) {
    lines.push(`留样针位：${relocationText(loser)}（孔带上限 ${loser.holeBandX} mm，倾角上限 ${loser.limit}°）。`)
    lines.push(`取舍口径：先比移针距离（${round2(decision.winner.move)} mm 对 ${round2(loser.move)} mm），移动小者优先；距离相同再比倾角绝对值（${round2(Math.abs(decision.winner.lean))}° 对 ${round2(Math.abs(loser.lean))}°）。`)
  }
  lines.push(
    `本单用途：${purposeLabel(purpose)}。原针位与签发说明按试算原样保留。`,
    '两份单签齐前不得据此开孔；签齐后仅按「本班采用」针位钻一个孔，留样针位不钻孔。',
  )
  return lines.join('\n')
}

/** 给已签发记录盖上本班用途；不属于任何针位组的往班凭证保持原样。 */
export function stampPurposes(handoffs: Handoff[], decisions: ShiftDecision[]): Handoff[] {
  return handoffs.map(handoff => {
    const purpose = purposeForRun(handoff.runId, decisions)
    if (!purpose || handoff.purpose === purpose) return handoff
    return { ...handoff, purpose }
  })
}
