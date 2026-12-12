#!/usr/bin/env node
// ai-flow CLI —— 零依赖。命令：init / new / status / gate / review / help
import path from 'node:path'
import fs from 'node:fs'
import { initFlow, newCard, statusRows, readState, flowRoot, claimCard } from '../lib/state.mjs'
import { readConfig, runGate } from '../lib/gate.mjs'
import { approve, checkMergeable, mergeCard } from '../lib/merge.mjs'
import { buildPacket, writePacket, gateTicket, callReview, renderTicket } from '../lib/review.mjs'

const VERSION = '0.2.0'
const args = process.argv.slice(2)
const cmd = args[0]
const flag = (n, d = '') => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d }
const root = path.resolve(flag('root', '.'))

const help = `ai-flow ${VERSION} —— 把「一个人拍板、AI 干活」做成可复用的开发流程

用法：
  flow init [--root <dir>]                       初始化 .flow/
  flow new <卡号> --title <标题> [--level L1|L2|L3]
                                                 建一张卡（卡号形如 core-001）
  flow status                                    看所有卡 + 门禁/审查状态
  flow gate <卡号> [--base main]                 跑门禁四项（测试/回放/零依赖/改动预算）
  flow review <卡号>                             生成审查包；配好 review 就自动出票
  flow claim <卡号> --who <人>                  认领一张卡（已被别人认领会拒绝）
  flow approve <卡号> [--who <人>]              L3 放行（写 .flow/approvals/）
  flow merge <卡号> [--yes] [--target main]     合并（默认 dry-run，加 --yes 才真合并）
  flow help                                      这份说明

配置：.flow/config.json
  commands.test / commands.replay   门禁命令（默认 node --test）
  diffBudget                        改动净增行数上限（默认 400）
  baseRef                           对比基线分支（默认 main）
  review.baseUrl / review.model / review.keyEnv   外部审查模型（OpenAI 兼容）
`

const fmtChecks = (g) => {
  const c = g.checks || {}
  const row = (k) => {
    if (!(k in c)) return null
    const v = c[k]
    if (v.skipped) return `  ${k}: 跳过`
    if (!v.ok) return `  ${k}: ✗ ${v.error || v.summary || ''}`.slice(0, 120)
    if (k === 'diff_budget') return `  ${k}: ✓ 净增 ${v.net} / ${v.limit}`
    if (k === 'zero_deps') return `  ${k}: ✓ 依赖 ${v.count}`
    return `  ${k}: ✓`
  }
  return [row('tests'), row('replay'), row('zero_deps'), row('diff_budget')].filter(Boolean).join('\n')
}

try {
  if (!cmd || cmd === 'help' || cmd === '--help') { console.log(help); process.exit(0) }

  if (cmd === 'init') {
    const dir = initFlow(root)
    console.log('已初始化：' + dir)
    console.log('下一步：flow new core-001 --title "第一个任务"')
    process.exit(0)
  }

  if (cmd === 'new') {
    const id = args[1]
    if (!id) { console.error('缺卡号：flow new <卡号> --title ...'); process.exit(2) }
    initFlow(root)
    const card = newCard(root, { id, title: flag('title'), level: flag('level', 'L2') })
    console.log('已建卡：.flow/cards/' + card + '.md')
    process.exit(0)
  }

  if (cmd === 'status') {
    const rows = statusRows(root)
    if (!rows.length) { console.log('（还没有卡）'); process.exit(0) }
    console.log('卡号\t等级\t状态\t负责人\t门禁\t审查\t标题')
    for (const r of rows) {
      let gate = '-'; let review = '-'
      try {
        const g = JSON.parse(fs.readFileSync(path.join(flowRoot(root), 'gates', r.id + '.json'), 'utf8'))
        gate = g.result
      } catch { /* 没跑过 */ }
      try {
        const t = fs.readFileSync(path.join(flowRoot(root), 'reviews', r.id + '-r1.md'), 'utf8')
        const g = gateTicket(t)
        review = 'B' + g.counts.BLOCK + ' N' + g.counts.NOTE + ' P' + g.counts.PASS
      } catch { /* 没有票 */ }
      console.log([r.id, r.level, r.status, r.owner || '-', gate, review, r.title].join('\t'))
    }
    process.exit(0)
  }

  if (cmd === 'claim') {
    const id = args[1]
    if (!id) { console.error('缺卡号：flow claim <卡号> --who <名字>'); process.exit(2) }
    const c = claimCard(root, id, flag('who'))
    console.log('已认领：' + id + '（' + c.owner + '）')
    process.exit(0)
  }

  if (cmd === 'approve') {
    const id = args[1]
    if (!id) { console.error('缺卡号：flow approve <卡号>'); process.exit(2) }
    const rec = approve(root, id, flag('who', 'owner'))
    console.log('已放行：' + id + '（' + rec.who + '）')
    process.exit(0)
  }

  if (cmd === 'merge') {
    const id = args[1]
    if (!id) { console.error('缺卡号：flow merge <卡号>'); process.exit(2) }
    const r = mergeCard(root, id, { yes: args.includes('--yes'), target: flag('target') || undefined })
    if (!r.ok) { console.error('不能合并：' + r.why); process.exit(1) }
    if (r.dryRun) { console.log('可以合并（dry-run）：' + r.source + ' → ' + r.target + '；加 --yes 执行'); process.exit(0) }
    console.log('已合并：' + r.source + ' → ' + r.target + ' @ ' + r.sha + '（回滚点 ' + r.rollbackPoint + '）')
    process.exit(0)
  }

  if (cmd === 'gate') {
    const id = args[1]
    if (!id) { console.error('缺卡号：flow gate <卡号>'); process.exit(2) }
    if (!readState(root).cards[id]) { console.error('没有这张卡：' + id); process.exit(2) }
    const config = readConfig(root)
    if (flag('base')) config.baseRef = flag('base')
    console.log('跑门禁：' + id + '（base=' + config.baseRef + '）…')
    const g = runGate(root, id, config)
    console.log(fmtChecks(g))
    console.log('结论：' + g.result + ' → ' + g.file)
    process.exit(g.result === 'green' ? 0 : 1)
  }

  if (cmd === 'review') {
    const id = args[1]
    if (!id) { console.error('缺卡号：flow review <卡号>'); process.exit(2) }
    const config = readConfig(root)
    const packet = buildPacket(root, id, config)
    const pfile = writePacket(root, id, packet)
    console.log('审查包：' + pfile + '（' + packet.length + ' 字符）')
    const r = config.review || {}
    if (!r.baseUrl || !r.model) {
      console.log('未配置 review.baseUrl/model——把审查包贴给外部模型，票存 .flow/reviews/' + id + '-r1.md')
      process.exit(0)
    }
    console.log('调用 ' + r.model + ' …')
    const { ticket, usage } = await callReview(packet, config)
    const g = gateTicket(ticket)
    fs.writeFileSync(path.join(flowRoot(root), 'reviews', id + '-r1.md'), ticket + '\n')
    console.log('\n' + renderTicket(ticket) + '\n')
    console.log('票：B' + g.counts.BLOCK + ' N' + g.counts.NOTE + ' P' + g.counts.PASS + (usage.total_tokens ? '（' + usage.total_tokens + ' tokens）' : ''))
    for (const line of g.report) console.log('  ' + line)
    process.exit(g.ok ? 0 : 1)
  }

  console.error('未知命令：' + cmd + '\n\n' + help)
  process.exit(2)
} catch (e) {
  console.error('错误：' + (e && e.message ? e.message : e))
  process.exit(1)
}
