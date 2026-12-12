import type { Handoff, Snapshot } from './types'
import { holeLabelOf, purposeLabel, rationaleText } from './decision'
import type { ShiftDecision } from './decision'
import { meta } from './workspace'

export type ExportCertificate = {
  purpose: string
  hole: string
  decision: {
    adoptedRunId: string
    retainedRunId: string
    adoptedPosition: string
    retainedPosition: string
    bothSigned: boolean
    rule: string
  } | null
  rationale: string
  drillingRule: string
}

export function buildCertificate(run: Snapshot, handoff: Handoff | undefined, decision?: ShiftDecision): ExportCertificate | null {
  if (!handoff || !decision || !decision.runIds.includes(run.id)) return null
  const purpose = handoff.purpose ?? (run.id === decision.winnerId ? 'adopt' : 'retain')
  const adoptedRun = decision.runIds.find(id => id === decision.winnerId)!
  const retainedRun = decision.runIds.find(id => id !== decision.winnerId)!
  const loser = decision.losers[0]
  return {
    purpose: purposeLabel(purpose),
    hole: holeLabelOf(run.id, [decision]),
    decision: {
      adoptedRunId: adoptedRun,
      retainedRunId: retainedRun,
      adoptedPosition: `横 ${decision.winner.x} mm · 纵 ${decision.winner.y} mm · 移针 ${decision.winner.move} mm · 倾角 ${decision.winner.lean}°`,
      retainedPosition: loser
        ? `横 ${loser.x} mm · 纵 ${loser.y} mm · 移针 ${loser.move} mm · 倾角 ${loser.lean}°`
        : '',
      bothSigned: decision.bothSigned,
      rule: '移针距离最小者优先（夹具少挪动）；距离相同时取倾角绝对值更小者。',
    },
    rationale: rationaleText(decision, purpose),
    drillingRule: '两份定位单签齐前不得开孔；签齐后仅按「本班采用」针位钻一个孔，「留样」针位不钻孔。',
  }
}

export function exportHandoff(run: Snapshot, handoff: Handoff | undefined, decision?: ShiftDecision) {
  const certificate = buildCertificate(run, handoff, decision)
  const text = JSON.stringify({
    workspace: meta.title,
    run,
    handoff: handoff ?? null,
    certificate,
  }, null, 2)
  const suffix = certificate ? '-' + (handoff?.purpose === 'retain' ? 'retain' : 'adopt') : ''
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + run.id.slice(0, 8) + suffix + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
