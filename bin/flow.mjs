#!/usr/bin/env node
// ai-flow CLI —— 零依赖。命令：init / new / status / help
import path from 'node:path'
import { initFlow, newCard, statusRows } from '../lib/state.mjs'

const VERSION = '0.1.0'
const args = process.argv.slice(2)
const cmd = args[0]
const flag = (n, d = '') => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d }
const root = path.resolve(flag('root', '.'))

const help = `ai-flow ${VERSION} —— 把「一个人拍板、AI 干活」做成可复用的开发流程

用法：
  flow init [--root <dir>]                      初始化 .flow/（config/state/ledger + cards/reviews/batches）
  flow new <卡号> --title <标题> [--level L1|L2|L3] [--root <dir>]
                                                建一张卡（卡号形如 core-001）
  flow status [--root <dir>]                    看所有卡的状态
  flow help                                     这份说明

流程：S0 立项 → S1 拟卡 → S2 实现 → S3 门禁 → S4 外部审查 → S5 合并 → S6 真机 → S7 发版
`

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
    console.log('卡号\t等级\t状态\t标题')
    for (const r of rows) console.log([r.id, r.level, r.status, r.title].join('\t'))
    process.exit(0)
  }
  console.error('未知命令：' + cmd + '\n\n' + help)
  process.exit(2)
} catch (e) {
  console.error('错误：' + (e && e.message ? e.message : e))
  process.exit(1)
}
