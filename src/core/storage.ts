import { meta } from './workspace'
import type { Handoff, State } from './types'

const key = meta.slug + ':workspace:v1'
const roles = ['operator', 'reviewer', 'reader']
const purposes = ['adopt', 'retain']

function normalizeHandoff(handoff: unknown): Handoff | undefined {
  if (!handoff || typeof handoff !== 'object') return
  const value = handoff as Record<string, unknown>
  if (typeof value.runId !== 'string' || typeof value.at !== 'string' || typeof value.note !== 'string') return
  const purpose = value.purpose
  if (purpose !== undefined && (typeof purpose !== 'string' || !purposes.includes(purpose))) return
  return { runId: value.runId, at: value.at, note: value.note, ...(purpose ? { purpose: purpose as Handoff['purpose'] } : {}) }
}

/** 解析站点存储里的工作区状态；数据缺失或损坏时返回 undefined，而不是抛错。 */
export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || typeof data !== 'object') return
    if (!Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!roles.includes(data.role)) return
    // 逐条校验签发记录，剔除结构损坏的条目，保留其余历史凭证可查。
    const handoffs = data.handoffs.map(normalizeHandoff).filter((item: Handoff | undefined): item is Handoff => Boolean(item))
    return {
      items: data.items,
      runs: data.runs,
      handoffs,
      role: data.role,
    }
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}

export function storageKey() {
  return key
}

/** 跨页签同步：另一个定位交接页写入后，本页重新装载站点存储里的最新状态。 */
export function watchStorage(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {}
  function listener(event: StorageEvent) {
    if (event.key === key) onChange()
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
