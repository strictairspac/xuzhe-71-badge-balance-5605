import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, watchStorage, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import { shiftDecisions, stampPurposes } from './decision'
import type { Item, Parameters, Role, Snapshot, State } from './types'

const maxRetries = 4

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator' }
  const observers = new Set<() => void>()

  function publish(next: State) {
    current = next
    for (const refresh of observers) refresh()
  }

  /** 重新装载站点存储里的最新状态，供跨页签同步和冲突重试使用。 */
  function reload() {
    const latest = readState()
    if (latest) publish(latest)
    return latest
  }

  /**
   * 以存储里的最新状态为基准提交变更。并发签发时另一个页签可能已抢先写入，
   * 因此不直接沿用本页内存状态，而是重新读取后重放一次变更，避免后写覆盖先写。
   * 返回空串表示成功，否则为给用户的错误提示。
   */
  function commit(mutator: (base: State) => State | string, retries = maxRetries): string {
    const base = readState() ?? current
    const next = mutator(base)
    if (typeof next === 'string') return next
    const error = writeState(next)
    if (error) return error
    publish(next)
    if (!retries) return ''
    // 写入后立即回读：若与刚写入的内容不一致，说明期间被另一个页签抢先写入，
    // 在最新状态上重放一次，保证两边的签发都不丢。
    const stored = readState()
    if (stored && JSON.stringify(stored) !== JSON.stringify(next)) {
      return commit(mutator, retries - 1)
    }
    return ''
  }
  // 另一个页签完成签发后，本页实时刷新，重开页面同样能读到两份签发。
  const stopWatching = watchStorage(() => { reload() })

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    dispose: stopWatching,
    reload,
    role(role: Role) {
      return commit(base => ({ ...base, role }))
    },
    save(source: Item) {
      return commit(base => {
        if (base.role !== 'operator') return '当前身份仅可查看原始记录。'
        const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
        if (!item.name || !item.group) return '请填写记录名称和分组。'
        const error = validateFields(fields, item.values)
        if (error) return error
        if (!item.id) return { ...base, items: [...base.items, { ...item, id: crypto.randomUUID() }] }
        return { ...base, items: base.items.map(existing => existing.id === item.id ? item : existing) }
      })
    },
    remove(id: string) {
      return commit(base => {
        if (base.role !== 'operator') return '当前身份仅可查看原始记录。'
        return { ...base, items: base.items.filter(item => item.id !== id) }
      })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      return commit(base => {
        if (base.role === 'reader') return '访客仅可查看已有结论。'
        const items = base.items.filter(item => selected.includes(item.id))
        if (!items.length) return '请至少选择一条记录。'
        const error = validateFields(controls, parameters)
        if (error) return error
        try {
          const snapshot: Snapshot = {
            id: crypto.randomUUID(),
            at: new Date().toISOString(),
            scenario,
            parameters: { ...parameters },
            inputs: items.map(item => item.name + ' · ' + item.id),
            result: evaluate(items, parameters),
          }
          return { ...base, runs: [snapshot, ...base.runs] }
        } catch {
          return '演算未完成，请检查当前输入和参数。'
        }
      })
    },
    /**
     * 签发背针定位单。幂等：同一演算重复签发直接按已存在的签发成功返回，
     * 不会产生重复凭证；同枚样章两枚针位的用途在每次提交时按最新状态重算，
     * 已确定的孔不会因重试或并发而改换。
     */
    sign(runId: string, note: string) {
      return commit(base => {
        if (base.role !== 'reviewer') return '请切换到复核员后签发。'
        if (!note.trim()) return '请填写交接说明。'
        if (!base.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
        const existing = base.handoffs.find(handoff => handoff.runId === runId)
        if (existing) return base
        const added: State['handoffs'] = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...base.handoffs]
        // 用途只在同枚样章的针位组全部签齐后落章；未签齐的单不提前标记，也不能用于开孔。
        const decisions = shiftDecisions(base.runs, added)
        const ready = decisions.some(decision => decision.runIds.includes(runId) && decision.bothSigned)
        const handoffs = ready ? stampPurposes(added, decisions) : added
        return { ...base, handoffs }
      })
    },
  }
}

export const workspace = createWorkspace()
