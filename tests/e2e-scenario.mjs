// 端到端演练：两个定位交接页并发签发同枚样章的两份单，验证不丢签、用途与凭证。
import { installBrowserEnv } from './env.mjs'

installBrowserEnv()
const { createWorkspace } = await import('../src/core/state.ts')
const { evaluate } = await import('../src/domain/analysis.ts')
const { seedRecords } = await import('../src/domain/records.ts')
const { shiftDecisions } = await import('../src/core/decision.ts')
const { buildCertificate } = await import('../src/core/exports.ts')

const base = { width: 64, height: 50, pinX: 30, pinY: 10, xMin: 24, band: 7, angle: 9, step: 2 }
function run(hole, id, pin) {
  const result = evaluate(seedRecords, { ...base, xMax: hole === 'jia' ? 34 : 36 })
  const findings = result.findings.filter(f => f.id !== 'relocation')
  findings.splice(1, 0, { id: 'relocation', title: '最近合格针位', tone: 'good',
    detail: `横 ${pin.x} mm · 纵 ${pin.y} mm · 距原位 ${pin.move} mm`, value: `${pin.lean}°` })
  return { id, at: new Date().toISOString(), scenario: '原版模定位',
    parameters: { ...base, xMax: hole === 'jia' ? 34 : 36 },
    inputs: seedRecords.map(i => i.name + ' · ' + i.id), result: { ...result, findings } }
}
const jia = run('jia', 'R-JIA', { x: 34, y: 10, lean: 7.98, move: 4 })
const yi = run('yi', 'R-YI', { x: 36, y: 10, lean: 0.87, move: 6 })

// 两个页签打开同一站点
const pageA = createWorkspace()
const pageB = createWorkspace()
pageA.role('reviewer'); pageB.role('reviewer')
globalThis.localStorage.setItem(
  'xuzhe-71-badge-balance:workspace:v1',
  JSON.stringify({ ...pageA.state(), runs: [jia, yi] }),
)
pageA.reload(); pageB.reload()

// 并发点击签发
const errs = [pageA.sign('R-JIA', '甲孔定位单原签发说明'), pageB.sign('R-YI', '乙孔定位单原签发说明')]
console.log('并发签发结果:', errs.map(e => e || '成功').join(' / '))

// 页签 A 立即关闭，页签 B 重开视角
pageA.dispose()
pageB.reload()
const reopened = createWorkspace()
const ids = reopened.state().handoffs.map(h => h.runId).sort()
console.log('重开后两份签发都在:', JSON.stringify(ids) === JSON.stringify(['R-JIA', 'R-YI']))

// 重试不重复签发
reopened.role('reviewer')
reopened.sign('R-JIA', '重试内容')
console.log('重试后凭证数仍为 2:', reopened.state().handoffs.length === 2)

const decision = shiftDecisions(reopened.state().runs, reopened.state().handoffs)[0]
console.log('签齐状态:', decision.bothSigned, '| 采用孔 runId:', decision.winnerId)
const hMap = Object.fromEntries(reopened.state().handoffs.map(h => [h.runId, h]))
const certA = buildCertificate(jia, hMap['R-JIA'], decision)
const certB = buildCertificate(yi, hMap['R-YI'], decision)
console.log('甲孔凭证用途:', certA.purpose, '| 乙孔凭证用途:', certB.purpose)
console.log('甲孔凭证保留原说明:', hMap['R-JIA'].note === '甲孔定位单原签发说明')
console.log('凭证取舍口径:', certA.decision.rule)
console.log('开孔规则:', certA.drillingRule)
console.log('--- 甲孔凭证理由 ---'); console.log(certA.rationale)
