// 测试用 ESM 钩子：补全无扩展名的 TS 相对导入，支持 JSON 配置导入。
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('.json')) {
    return { url: new URL(specifier, context.parentURL).href, format: 'json', shortCircuit: true }
  }
  if (specifier.startsWith('.') && !/\.[cm]?[jt]s$|\.vue$|\.json$/.test(specifier)) {
    const base = new URL(specifier, context.parentURL)
    const path = fileURLToPath(base)
    for (const candidate of [path + '.ts', path + '.js', path + '/index.ts']) {
      if (existsSync(candidate)) return nextResolve(pathToFileURL(candidate).href, context)
    }
  }
  return nextResolve(specifier, context)
}

export async function load(url, context, nextLoad) {
  if (context.format === 'json' || url.endsWith('.json')) {
    const source = readFileSync(fileURLToPath(url), 'utf8')
    return { format: 'json', source, shortCircuit: true }
  }
  return nextLoad(url, context)
}
