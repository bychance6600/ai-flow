import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { initFlow, newCard, readState, setStatus, statusRows } from '../lib/state.mjs'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ai-flow-'))

test('init 生成 .flow 结构与状态文件', () => {
  const root = tmp()
  initFlow(root)
  for (const p of ['config.json', 'state.json', 'ledger.jsonl', 'cards', 'reviews', 'batches']) {
    assert.ok(fs.existsSync(path.join(root, '.flow', p)), p)
  }
  assert.deepEqual(readState(root).cards, {})
})

test('new 建卡：五要素模板 + 状态登记 + 台账', () => {
  const root = tmp()
  initFlow(root)
  newCard(root, { id: 'core-001', title: '修复登录', level: 'L2' })
  const card = fs.readFileSync(path.join(root, '.flow', 'cards', 'core-001.md'), 'utf8')
  for (const s of ['core-001', '修复登录', 'L2', '改哪些文件', '怎么验收', '禁止事项', '审查看哪里']) assert.ok(card.includes(s), s)
  assert.equal(readState(root).cards['core-001'].status, '草案')
  const ledger = fs.readFileSync(path.join(root, '.flow', 'ledger.jsonl'), 'utf8').trim().split('\n')
  assert.equal(ledger.length, 1)
})

test('卡号/等级校验；重复卡号拒绝', () => {
  const root = tmp()
  initFlow(root)
  assert.throws(() => newCard(root, { id: 'bad', title: 'x' }), /卡号/)
  assert.throws(() => newCard(root, { id: 'core-001', title: 'x', level: 'L9' }), /等级/)
  newCard(root, { id: 'core-001', title: 'x' })
  assert.throws(() => newCard(root, { id: 'core-001', title: 'y' }), /已存在/)
})

test('setStatus / statusRows', () => {
  const root = tmp()
  initFlow(root)
  newCard(root, { id: 'core-001', title: 'x' })
  setStatus(root, 'core-001', '实现中')
  assert.equal(statusRows(root).find((r) => r.id === 'core-001').status, '实现中')
})

import { gateTicket } from '../lib/review.mjs'
import { defaultConfig } from '../lib/gate.mjs'

test('票格式闸：PASS/NOTE 计数、BLOCK 无命令降级、空票不过', () => {
  const ok = gateTicket('总判：PASS\n[BLOCK] x\n依据：没有命令')
  assert.equal(ok.ok, true)
  assert.equal(ok.counts.BLOCK, 1)
  assert.equal(ok.downgrade, 1) // BLOCK 缺命令 → 降 NOTE

  const good = gateTicket('[BLOCK] y\n执行：`node --test`\n[PASS] z')
  assert.equal(good.counts.BLOCK, 1)
  assert.equal(good.downgrade, 0)

  assert.equal(gateTicket('').ok, false)
})

test('默认配置齐全', () => {
  assert.equal(defaultConfig.diffBudget, 400)
  assert.equal(defaultConfig.commands.test, 'node --test')
  assert.equal(defaultConfig.review.keyEnv, 'AI_FLOW_KEY')
})

import { approve, checkMergeable } from '../lib/merge.mjs'

test('approve 写放行记录；缺门禁时 merge 拒绝', () => {
  const root = tmp()
  initFlow(root)
  newCard(root, { id: 'core-001', title: 'x', level: 'L3' })
  const rec = approve(root, 'core-001', '主人')
  assert.equal(rec.who, '主人')
  assert.ok(fs.existsSync(path.join(root, '.flow', 'approvals', 'core-001.json')))
  const c = checkMergeable(root, 'core-001')
  assert.equal(c.ok, false)
  assert.match(c.why, /门禁/)
  assert.throws(() => approve(root, 'nope'), /没有这张卡/)
})

import { renderTicket } from '../lib/review.mjs'

test('renderTicket：JSON 票渲染成人话（⛔/⚠/✅ + 位置/依据）', () => {
  const t = renderTicket(JSON.stringify({
    '卡号': 'core-001',
    '结论': [
      { '级别': 'BLOCK', '点': 'a.mjs:1', '依据': '越界', '复跑': 'node --test' },
      { '级别': 'NOTE', '点': 'b.mjs:2', '依据': '措辞' },
      { '级别': 'PASS', '点': 'c.mjs:3', '依据': 'ok' },
    ],
    '总判': 'BLOCK',
  }))
  assert.match(t, /卡号：core-001/)
  assert.match(t, /\[BLOCK\]  a\.mjs:1/)
  assert.match(t, /\[NOTE\]  b\.mjs:2/)
  assert.match(t, /\[PASS\]  c\.mjs:3/)
  assert.match(t, /总判：BLOCK/)
  assert.equal(renderTicket('不是 JSON'), '不是 JSON')
})

import { claimCard } from '../lib/state.mjs'

test('claim：认领成功、重复认领他人被拒、卡文件负责人更新', () => {
  const root = tmp()
  initFlow(root)
  newCard(root, { id: 'core-001', title: 'x' })
  const c = claimCard(root, 'core-001', '兔子')
  assert.equal(c.owner, '兔子')
  assert.match(fs.readFileSync(path.join(root, '.flow', 'cards', 'core-001.md'), 'utf8'), /\| 负责人 \| 兔子 \|/)
  assert.throws(() => claimCard(root, 'core-001', '主人'), /已被 兔子 认领/)
  assert.equal(claimCard(root, 'core-001', '兔子').owner, '兔子')
})

test('卡模板包含收尾三问', () => {
  const root = tmp()
  initFlow(root)
  newCard(root, { id: 'core-001', title: 'x' })
  const card = fs.readFileSync(path.join(root, '.flow', 'cards', 'core-001.md'), 'utf8')
  for (const k of ['收尾三问', '回写：', '反向：', '引用点：']) assert.ok(card.includes(k), k)
})
