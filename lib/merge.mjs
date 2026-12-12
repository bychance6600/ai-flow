import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { flowRoot, readState, ledger } from './state.mjs'
import { readConfig } from './gate.mjs'
import { gateTicket } from './review.mjs'

const sh = (cmd, cwd) => {
  const nodeDir = path.dirname(process.execPath)
  const env = { ...process.env, PATH: nodeDir + (process.platform === 'win32' ? ';' : ':') + (process.env.PATH || '') }
  return execSync(cmd, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
}

export function approve(root, id, who = 'owner') {
  const state = readState(root)
  if (!state.cards[id]) throw new Error('没有这张卡：' + id)
  const dir = path.join(flowRoot(root), 'approvals')
  fs.mkdirSync(dir, { recursive: true })
  const rec = { card: id, who, at: new Date().toISOString() }
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(rec, null, 2) + '\n')
  ledger(root, { type: '放行', card: id, who, text: state.cards[id].title || '' })
  return rec
}

export function checkMergeable(root, id, config = readConfig(root)) {
  const state = readState(root)
  const card = state.cards[id]
  if (!card) return { ok: false, why: '没有这张卡：' + id }
  let gate
  try { gate = JSON.parse(fs.readFileSync(path.join(flowRoot(root), 'gates', id + '.json'), 'utf8')) } catch { return { ok: false, why: '没跑过门禁（flow gate ' + id + '）' } }
  if (gate.result !== 'green') return { ok: false, why: '门禁不是 green（' + gate.result + '）' }
  let ticket
  try { ticket = fs.readFileSync(path.join(flowRoot(root), 'reviews', id + '-r1.md'), 'utf8') } catch { return { ok: false, why: '没有审查票（flow review ' + id + '）' } }
  const t = gateTicket(ticket)
  const realBlocks = t.counts.BLOCK - (t.downgrade || 0)
  if (realBlocks > 0) return { ok: false, why: '票里还有 ' + realBlocks + ' 条 BLOCK' }
  if (card.level === 'L3') {
    const ap = path.join(flowRoot(root), 'approvals', id + '.json')
    if (!fs.existsSync(ap)) return { ok: false, why: 'L3 需要先放行（flow approve ' + id + '）' }
  }
  return { ok: true, ticket: t }
}

export function mergeCard(root, id, opts = {}) {
  const config = readConfig(root)
  const target = opts.target || config.merge?.target || config.baseRef || 'main'
  const check = checkMergeable(root, id, config)
  if (!check.ok) return { ok: false, why: check.why }

  // 只把代码改动算「不干净」；.flow/ 是流程产物（卡/门禁/票/状态），不阻塞合并
  const dirty = sh('git status --porcelain', root).split('\n').filter((l) => {
    const s = l.trim()
    if (!s) return false
    return !s.split(/\s+/).slice(1).join(' ').startsWith('.flow/')
  })
  if (dirty.length) return { ok: false, why: '工作区不干净，先提交或 stash（.flow/ 不计）' }
  let source
  try { source = sh('git rev-parse --abbrev-ref HEAD', root).trim() } catch { return { ok: false, why: '读不出当前分支' } }
  if (source === target) return { ok: false, why: '当前就在 ' + target + ' 上，先切到功能分支再 merge' }

  if (!opts.yes) return { ok: true, dryRun: true, target, source, why: 'dry-run：加 --yes 才真正合并' }

  let before
  try { before = sh('git rev-parse ' + target, root).trim() } catch { return { ok: false, why: '目标分支不存在：' + target } }
  try {
    sh('git checkout ' + target, root)
    sh('git merge --no-ff ' + source + ' -m "merge(' + id + '): ' + (readState(root).cards[id].title || '') + '"', root)
  } catch (e) {
    try { sh('git merge --abort', root) } catch { /* ignore */ }
    try { sh('git checkout ' + source, root) } catch { /* ignore */ }
    return { ok: false, why: '合并失败，已回滚：' + String(e.message || e).split('\n')[0] }
  }
  const after = sh('git rev-parse HEAD', root).trim()
  try { sh('git checkout ' + source, root) } catch { /* ignore */ }
  const state = readState(root)
  state.cards[id].status = '已合并'
  state.cards[id].mergedAt = new Date().toISOString()
  state.cards[id].mergeSha = after
  fs.writeFileSync(path.join(flowRoot(root), 'state.json'), JSON.stringify(state, null, 2) + '\n')
  ledger(root, { type: '合并', card: id, sha: after, rollbackPoint: before })
  return { ok: true, target, source, sha: after, rollbackPoint: before }
}
