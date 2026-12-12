import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { flowRoot, readState, ledger } from './state.mjs'

export const defaultConfig = {
  baseRef: 'main',
  diffBudget: 400,
  commands: { test: 'node --test', replay: '' },
  review: { baseUrl: '', model: '', keyEnv: 'AI_FLOW_KEY', maxTokens: 24000 },
}

export function readConfig(root) {
  try {
    const f = path.join(flowRoot(root), 'config.json')
    return { ...defaultConfig, ...JSON.parse(fs.readFileSync(f, 'utf8')) }
  } catch { return { ...defaultConfig } }
}

export function writeGate(root, card, gate) {
  const dir = path.join(flowRoot(root), 'gates')
  fs.mkdirSync(dir, { recursive: true })
  const f = path.join(dir, card + '.json')
  fs.writeFileSync(f, JSON.stringify(gate, null, 2) + '\n')
  ledger(root, { type: '门禁', card, result: gate.result })
  return f
}

function sh(cmd, cwd) {
  // 保证门禁命令用的 node 与 CLI 自己一致（Windows 下 PATH 里可能没有 node）
  const nodeDir = path.dirname(process.execPath)
  const env = { ...process.env, PATH: nodeDir + (process.platform === 'win32' ? ';' : ':') + (process.env.PATH || '') }
  try {
    const out = execSync(cmd, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 300000 })
    return { exit: 0, out }
  } catch (e) {
    return { exit: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) }
  }
}

export function runGate(root, card, config = readConfig(root)) {
  const gate = { card, startedAt: new Date().toISOString(), checks: {} }
  const c = config.commands || {}

  // 1) 测试
  if (c.test) {
    const r = sh(c.test, root)
    const tail = r.out.trim().split('\n').slice(-6).join('\n')
    gate.checks.tests = { ok: r.exit === 0, exit: r.exit, summary: tail }
  } else gate.checks.tests = { ok: true, skipped: true }

  // 2) 回放（可选）
  if (c.replay) {
    const r = sh(c.replay, root)
    gate.checks.replay = { ok: r.exit === 0, exit: r.exit, summary: r.out.trim().split('\n').slice(-3).join('\n') }
  } else gate.checks.replay = { ok: true, skipped: true }

  // 3) 零依赖
  try {
    const p = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    const n = ['dependencies', 'peerDependencies', 'devDependencies']
      .reduce((m, k) => m + Object.keys(p[k] || {}).length, 0)
    gate.checks.zero_deps = { ok: n === 0, count: n }
  } catch { gate.checks.zero_deps = { ok: false, error: '没有 package.json' } }

  // 4) 改动预算（base..HEAD 的增删行数）
  const base = config.baseRef || 'main'
  const stat = sh('git diff --numstat ' + base + '..HEAD', root)
  if (stat.exit === 0) {
    let add = 0, del = 0
    for (const line of stat.out.split('\n').filter(Boolean)) {
      const [a, d] = line.split('\t')
      add += Number(a) || 0; del += Number(d) || 0
    }
    const net = add - del
    gate.checks.diff_budget = { ok: net <= (config.diffBudget || 400), net, add, del, limit: config.diffBudget || 400 }
  } else gate.checks.diff_budget = { ok: false, error: 'git diff 失败（base=' + base + '）' }

  // 5) 收尾三问（修完必答；空 = 没修完）
  try {
    const cardText = fs.readFileSync(path.join(root, '.flow', 'cards', card + '.md'), 'utf8')
    const missing = ['回写', '反向', '引用点'].filter((k) => !new RegExp(k + '[：:]\s*\S').test(cardText))
    gate.checks.three_questions = { ok: missing.length === 0, missing }
  } catch { gate.checks.three_questions = { ok: false, error: '没有卡文件' } }

  gate.result = Object.values(gate.checks).every((x) => x.ok) ? 'green' : 'red'
  gate.finishedAt = new Date().toISOString()
  gate.file = writeGate(root, card, gate)
  return gate
}
