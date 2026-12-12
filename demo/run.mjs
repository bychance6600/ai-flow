#!/usr/bin/env node
// demo/run.mjs —— 在临时目录里跑完一张卡（init → new → 实现 → gate → review → merge）。
// 用法：node demo/run.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { renderTicket } from '../lib/review.mjs'

const CLI = path.join(import.meta.dirname, '..', 'bin', 'flow.mjs')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-flow-demo-'))
const flow = (...args) => execSync(process.execPath + ' ' + JSON.stringify(CLI) + ' ' + args.map((a) => JSON.stringify(a)).join(' '), { cwd: root, encoding: 'utf8' })
const git = (cmd) => execSync('git ' + cmd, { cwd: root, encoding: 'utf8', stdio: 'pipe' })
const step = (title, out = '') => console.log('\n── ' + title + ' ──' + (out ? '\n' + out.trim() : ''))

console.log('ai-flow demo：在临时目录里走完一张卡\n目录：' + root)

git('init -q -b main')
git('config user.email demo@ai-flow.local')
git('config user.name demo')
fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '0.0.0' }, null, 2) + '\n')
fs.writeFileSync(path.join(root, 'calc.mjs'), 'export const add = (a, b) => a + b\n')
fs.writeFileSync(path.join(root, 'calc.test.mjs'), "import test from 'node:test'\nimport assert from 'node:assert'\nimport { add } from './calc.mjs'\ntest('add', () => assert.equal(add(1, 2), 3))\n")
git('add -A && git commit -qm "init"')

step('flow init', flow('init'))
step('flow new core-001', flow('new', 'core-001', '--title', '给 add 加一个用例', '--level', 'L2'))
git('add -A && git commit -qm "card"')

step('实现（切分支，加乘法）')
git('checkout -qb feature/core-001')
fs.appendFileSync(path.join(root, 'calc.mjs'), 'export const mul = (a, b) => a * b\n')
fs.appendFileSync(path.join(root, 'calc.test.mjs'), "import { mul } from './calc.mjs'\ntest('mul', () => assert.equal(mul(2, 3), 6))\n")
git('add -A && git commit -qm "feat: add mul"')

step('flow gate core-001', flow('gate', 'core-001'))
step('flow review core-001（未配模型时只生成审查包）', flow('review', 'core-001'))

// 模拟外部审查位返回的票（JSON），演示人话渲染
const ticket = JSON.stringify({
  '卡号': 'core-001',
  '结论': [
    { '级别': 'NOTE', '点': 'calc.mjs:2', '依据': '乘法未处理负数' },
    { '级别': 'PASS', '点': 'calc.test.mjs:4', '依据': '用例覆盖基本路径' },
  ],
  '总判': 'NOTE',
})
fs.writeFileSync(path.join(root, '.flow', 'reviews', 'core-001-r1.md'), ticket + '\n')
console.log('\n── 审查票（人话版） ──\n' + renderTicket(ticket))

step('flow merge core-001 --yes', flow('merge', 'core-001', '--yes'))
step('flow status', flow('status'))
git('checkout -q main')
step('最终 git log（main）', git('log --oneline -4'))
console.log('\n完成。产物在 ' + root + '（可删）。')
