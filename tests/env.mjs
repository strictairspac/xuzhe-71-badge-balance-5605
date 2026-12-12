// 浏览器全局对象的最小模拟，供状态/存储层在 Node 下运行。
export function installBrowserEnv() {
  const store = new Map()
  const listeners = new Set()
  globalThis.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(key, String(value))
      // 真实浏览器只向“其他页签”派发 storage 事件。
      for (const listener of listeners) listener({ key, newValue: String(value) })
    },
    removeItem: key => store.delete(key),
    clear: () => store.clear(),
    _store: store,
  }
  globalThis.window = {
    addEventListener: (_type, fn) => listeners.add(fn),
    removeEventListener: (_type, fn) => listeners.delete(fn),
  }
  let seq = 0
  Object.defineProperty(globalThis, 'crypto', {
    value: { randomUUID: () => `test-uuid-${++seq}` },
    configurable: true,
    writable: true,
  })
  return { store, listeners }
}

export async function freshWorkspace() {
  const { createWorkspace } = await import('../src/core/state.ts')
  return createWorkspace()
}
