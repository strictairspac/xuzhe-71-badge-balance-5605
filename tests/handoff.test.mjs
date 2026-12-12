import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installBrowserEnv, freshWorkspace } from './env.mjs'
import { evaluate } from '../src/domain/analysis.ts'
import { seedRecords } from '../src/domain/records.ts'
import {
  buildShiftGroups,
  decideShift,
  holeLabelOf,
  purposeForRun,
  rationaleText,
  relocationOf,
  shiftDecisions,
  stampPurposes,
} from '../src/core/decision.ts'
import { buildCertificate } from '../src/core/exports.ts'

installBrowserEnv()

const baseParams = { width: 64, height: 50, pinX: 30, pinY: 10, xMin: 24, band: 7, angle: 9, step: 2 }
const runParams = {
  jia: { ...baseParams, xMax: 34 },
  yi: { ...baseParams, xMax: 36 },
}
// 场景给定的两个合格针位：甲孔（孔带上限 34）移 4mm、倾角 7.98°；乙孔（孔带上限 36）移 6mm、倾角 0.87°。
const scenarioPins = {
  jia: { x: 34, y: 10, lean: 7.98, move: 4 },
  yi: { x: 36, y: 10, lean: 0.87, move: 6 },
}

function makeRun(hole, id = crypto.randomUUID()) {
  const parameters = runParams[hole]
  const pin = scenarioPins[hole]
  const result = evaluate(seedRecords, parameters)
  // 用场景指定的合格针位覆盖「最近合格针位」发现项，保持与交接单数据一致。
  const findings = result.findings.filter(item => item.id !== 'relocation')
  findings.splice(1, 0, {
    id: 'relocation',
    title: '最近合格针位',
    detail: `横 ${pin.x} mm · 纵 ${pin.y} mm · 距原位 ${pin.move} mm`,
    value: `${pin.lean}°`,
    tone: 'good',
  })
  return {
    id,
    at: new Date().toISOString(),
    scenario: '原版模定位',
    parameters: { ...parameters },
    inputs: seedRecords.map(item => item.name + ' · ' + item.id),
    result: { ...result, findings },
  }
}

test('两枚针位均合格，且数值与场景一致（甲孔移4mm/7.98°，乙孔移6mm/0.87°）', () => {
  const jia = relocationOf(makeRun('jia', 'run-jia'))
  const yi = relocationOf(makeRun('yi', 'run-yi'))
  assert.ok(jia, '甲孔应有合格针位')
  assert.ok(yi, '乙孔应有合格针位')
  assert.equal(jia.move, 4)
  assert.equal(jia.lean, 7.98)
  assert.equal(jia.holeBandX, 34)
  assert.equal(yi.move, 6)
  assert.equal(yi.lean, 0.87)
  assert.equal(yi.holeBandX, 36)
  assert.ok(Math.abs(jia.lean) <= 9 && Math.abs(yi.lean) <= 9, '两枚针位都在放宽后的 9° 上限内')
})

test('同枚样章分组：甲孔为「本班采用」、乙孔为「留样」，标签与孔号正确', () => {
  const runs = [makeRun('yi', 'run-yi'), makeRun('jia', 'run-jia')]
  const groups = buildShiftGroups(runs)
  assert.equal(groups.length, 1)
  const decision = decideShift(groups[0], [])
  assert.equal(decision.winnerId, 'run-jia')
  assert.deepEqual(decision.runIds, ['run-jia', 'run-yi'])
  assert.equal(holeLabelOf('run-jia', [decision]), '甲孔')
  assert.equal(holeLabelOf('run-yi', [decision]), '乙孔')
  assert.equal(purposeForRun('run-jia', [decision]), 'adopt')
  assert.equal(purposeForRun('run-yi', [decision]), 'retain')
  assert.equal(decision.bothSigned, false)
})

test('取舍理由同时写明采用与留样针位，并保留各自原针位数据', () => {
  const runs = [makeRun('jia', 'run-jia'), makeRun('yi', 'run-yi')]
  const decision = decideShift(buildShiftGroups(runs)[0], [])
  const adoptText = rationaleText(decision, 'adopt')
  const retainText = rationaleText(decision, 'retain')
  for (const text of [adoptText, retainText]) {
    assert.match(text, /移针 4 mm · 倾角 7\.98°/)
    assert.match(text, /移针 6 mm · 倾角 0\.87°/)
    assert.match(text, /签齐前不得据此开孔/)
  }
  assert.match(adoptText, /本班采用/)
  assert.match(retainText, /留样/)
})

test('签发幂等：重复签发不产生重复凭证，已定的孔不改换', async () => {
  const ws = await freshWorkspace()
  ws.role('reviewer')
  const [jia, yi] = [makeRun('jia', 'run-jia'), makeRun('yi', 'run-yi')]
  // 直接通过存储准备演算历史。
  const state = ws.state()
  const seeded = { ...state, runs: [jia, yi, ...state.runs] }
  globalThis.localStorage.setItem(
    'xuzhe-71-badge-balance:workspace:v1',
    JSON.stringify(seeded),
  )
  ws.reload()

  assert.equal(ws.sign('run-jia', '甲孔交接说明'), '')
  assert.equal(ws.sign('run-jia', '重复签发应被忽略'), '')
  const jiaHandoffs = ws.state().handoffs.filter(item => item.runId === 'run-jia')
  assert.equal(jiaHandoffs.length, 1)
  assert.equal(jiaHandoffs[0].note, '甲孔交接说明')

  assert.equal(ws.sign('run-yi', '乙孔交接说明'), '')
  const decisions = shiftDecisions(ws.state().runs, ws.state().handoffs)
  assert.equal(decisions[0].bothSigned, true)
  const stamped = stampPurposes(ws.state().handoffs, decisions)
  const byRun = Object.fromEntries(stamped.map(item => [item.runId, item.purpose]))
  assert.equal(byRun['run-jia'], 'adopt')
  assert.equal(byRun['run-yi'], 'retain')
  // 再重试两次，孔位用途保持不变。
  ws.sign('run-jia', '重试')
  ws.sign('run-yi', '重试')
  const again = shiftDecisions(ws.state().runs, ws.state().handoffs)
  assert.equal(again[0].winnerId, 'run-jia')
  assert.equal(ws.state().handoffs.length, 2)
  ws.dispose()
})

test('并发签发：两个页签各自从内存旧状态提交，两份签发都不丢失', async () => {
  const wsA = await freshWorkspace()
  const wsB = await freshWorkspace()
  wsA.role('reviewer')
  wsB.role('reviewer')
  const jia = makeRun('jia', 'run-jia')
  const yi = makeRun('yi', 'run-yi')
  const base = { ...wsA.state(), runs: [jia, yi] }
  globalThis.localStorage.setItem('xuzhe-71-badge-balance:workspace:v1', JSON.stringify(base))
  wsA.reload()
  wsB.reload()

  // 模拟两个页签几乎同时点击签发（均基于各自装载时的内存状态）。
  const errA = wsA.sign('run-jia', '甲页签发')
  const errB = wsB.sign('run-yi', '乙页签发')
  assert.equal(errA, '')
  assert.equal(errB, '')
  wsA.reload()
  wsB.reload()

  const ids = wsA.state().handoffs.map(item => item.runId).sort()
  assert.deepEqual(ids, ['run-jia', 'run-yi'])
  assert.deepEqual(wsB.state().handoffs.map(item => item.runId).sort(), ['run-jia', 'run-yi'])
  const decisions = shiftDecisions(wsA.state().runs, wsA.state().handoffs)
  assert.equal(decisions[0].bothSigned, true)
  assert.equal(decisions[0].winnerId, 'run-jia')
  wsA.dispose()
  wsB.dispose()
})

test('任一页签成功后关闭，另一页签仍可签完，重开后两份签发都在', async () => {
  const wsA = await freshWorkspace()
  const wsB = await freshWorkspace()
  wsA.role('reviewer')
  wsB.role('reviewer')
  const base = { ...wsA.state(), runs: [makeRun('jia', 'run-jia'), makeRun('yi', 'run-yi')] }
  globalThis.localStorage.setItem('xuzhe-71-badge-balance:workspace:v1', JSON.stringify(base))
  wsA.reload(); wsB.reload()

  assert.equal(wsA.sign('run-jia', '甲页先签'), '')
  wsA.dispose() // 关闭成功页签
  assert.equal(wsB.sign('run-yi', '乙页签完'), '')

  const reopened = await freshWorkspace() // 重开页面
  const ids = reopened.state().handoffs.map(item => item.runId).sort()
  assert.deepEqual(ids, ['run-jia', 'run-yi'])
  reopened.dispose()
  wsB.dispose()
})

test('800 份演算、798 份往班已签场景：并发两份签发均在 150ms 内完成', async () => {
  const ws = await freshWorkspace()
  ws.role('reviewer')
  const historyRuns = []
  const oldHandoffs = []
  for (let i = 0; i < 798; i++) {
    const id = `old-run-${i}`
    // 往班演算不产生「最近合格针位」，不参与本班分组。
    const run = makeRun('jia', id)
    run.result = { ...run.result, findings: run.result.findings.filter(item => item.id !== 'relocation') }
    historyRuns.push(run)
    oldHandoffs.push({ runId: id, at: new Date().toISOString(), note: `往班凭证 ${i}` })
  }
  const jia = makeRun('jia', 'shift-jia')
  const yi = makeRun('yi', 'shift-yi')
  const base = { ...ws.state(), runs: [jia, yi, ...historyRuns], handoffs: oldHandoffs }
  globalThis.localStorage.setItem('xuzhe-71-badge-balance:workspace:v1', JSON.stringify(base))
  ws.reload()
  assert.equal(ws.state().runs.length, 800)
  assert.equal(ws.state().handoffs.length, 798)

  const t0 = performance.now()
  assert.equal(ws.sign('shift-jia', '本班甲孔'), '')
  const t1 = performance.now()
  assert.equal(ws.sign('shift-yi', '本班乙孔'), '')
  const t2 = performance.now()
  assert.ok(t1 - t0 <= 150, `第一次签发耗时 ${t1 - t0}ms 超过 150ms`)
  assert.ok(t2 - t1 <= 150, `第二次签发耗时 ${t2 - t1}ms 超过 150ms`)

  assert.equal(ws.state().handoffs.length, 800)
  const decision = shiftDecisions(ws.state().runs, ws.state().handoffs)[0]
  assert.equal(decision.winnerId, 'shift-jia')
  assert.equal(decision.bothSigned, true)
  // 往班凭证原样保留，可查且无用途标记。
  const oldOne = ws.state().handoffs.find(item => item.runId === 'old-run-1')
  assert.equal(oldOne.note, '往班凭证 1')
  assert.equal(oldOne.purpose, undefined)
  ws.dispose()
})

test('损坏的单条签发记录被剔除，其余历史凭证仍可读取', async () => {
  const good = { runId: 'r1', at: new Date().toISOString(), note: '完好凭证' }
  globalThis.localStorage.setItem(
    'xuzhe-71-badge-balance:workspace:v1',
    JSON.stringify({
      items: seedRecords,
      runs: [],
      handoffs: [good, { runId: 42, note: '结构损坏' }, 'not-an-object'],
      role: 'reviewer',
    }),
  )
  const ws = await freshWorkspace()
  assert.equal(ws.state().handoffs.length, 1)
  assert.equal(ws.state().handoffs[0].note, '完好凭证')
  ws.dispose()
})

test('不同倾角上限或不同输入的演算不会被误分到同一针位组', () => {
  const jia = makeRun('jia', 'run-jia')
  const otherAngle = makeRun('jia', 'run-angle')
  otherAngle.parameters = { ...otherAngle.parameters, angle: 6 }
  const otherInput = makeRun('jia', 'run-input')
  otherInput.inputs = [...jia.inputs.slice(1)]
  assert.equal(buildShiftGroups([jia, otherAngle]).length, 0)
  assert.equal(buildShiftGroups([jia, otherInput]).length, 0)
})

test('第二份签齐时回填第一份的用途；只签一份时用途未定且禁止开孔', async () => {
  const ws = await freshWorkspace()
  ws.role('reviewer')
  const base = { ...ws.state(), runs: [makeRun('jia', 'run-jia'), makeRun('yi', 'run-yi')] }
  globalThis.localStorage.setItem('xuzhe-71-badge-balance:workspace:v1', JSON.stringify(base))
  ws.reload()

  ws.sign('run-jia', '先签甲孔')
  let decision = shiftDecisions(ws.state().runs, ws.state().handoffs)[0]
  assert.equal(decision.bothSigned, false)
  assert.equal(purposeForRun('run-jia', [decision]), 'adopt', '针位取舍本身可先判定，但凭证用途待签齐')
  assert.equal(ws.state().handoffs[0].purpose, undefined, '未签齐前不落用途标记')

  ws.sign('run-yi', '再签乙孔')
  decision = shiftDecisions(ws.state().runs, ws.state().handoffs)[0]
  assert.equal(decision.bothSigned, true)
  const stamped = stampPurposes(ws.state().handoffs, [decision])
  const byRun = Object.fromEntries(stamped.map(item => [item.runId, item.purpose]))
  assert.equal(byRun['run-jia'], 'adopt')
  assert.equal(byRun['run-yi'], 'retain')
  ws.dispose()
})

test('导出凭证写明用途与取舍理由，且保留原针位和签发说明', () => {
  const jia = makeRun('jia', 'run-jia')
  const yi = makeRun('yi', 'run-yi')
  const handoffs = [
    { runId: 'run-jia', at: '2026-12-12T10:00:00.000Z', note: '甲孔原签发说明', purpose: 'adopt' },
    { runId: 'run-yi', at: '2026-12-12T10:01:00.000Z', note: '乙孔原签发说明', purpose: 'retain' },
  ]
  const decision = decideShift(buildShiftGroups([jia, yi])[0], handoffs)
  assert.equal(decision.bothSigned, true)

  const adoptCert = buildCertificate(jia, handoffs[0], decision)
  const retainCert = buildCertificate(yi, handoffs[1], decision)
  assert.equal(adoptCert.purpose, '本班采用')
  assert.equal(adoptCert.hole, '甲孔')
  assert.equal(retainCert.purpose, '留样')
  assert.equal(retainCert.hole, '乙孔')
  assert.match(adoptCert.rationale, /移针 4 mm · 倾角 7\.98°/)
  assert.match(adoptCert.rationale, /移针 6 mm · 倾角 0\.87°/)
  assert.match(retainCert.rationale, /本班采用夹具挪动更小的针位/)
  assert.match(adoptCert.drillingRule, /签齐前不得开孔/)
  assert.equal(adoptCert.decision.bothSigned, true)
  assert.equal(adoptCert.decision.adoptedRunId, 'run-jia')
  assert.equal(adoptCert.decision.retainedRunId, 'run-yi')

  // 未签齐时不生成用途凭证；不属于针位组的往班单也不生成。
  const partial = decideShift(buildShiftGroups([jia, yi])[0], [handoffs[0]])
  assert.equal(buildCertificate(jia, handoffs[0], partial).decision.bothSigned, false)
  const lone = makeRun('jia', 'lone-run')
  assert.equal(buildCertificate(lone, { runId: 'lone-run', at: '', note: '往班' }, undefined), null)
})
