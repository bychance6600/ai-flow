import fs from 'node:fs'
import path from 'node:path'

export const FLOW_DIR = '.flow'

export const flowRoot = (root) => path.join(root, FLOW_DIR)
export const cardsDir = (root) => path.join(flowRoot(root), 'cards')
export const reviewsDir = (root) => path.join(flowRoot(root), 'reviews')
export const batchesDir = (root) => path.join(flowRoot(root), 'batches')

export function initFlow(root, opts = {}) {
  const dir = flowRoot(root)
  fs.mkdirSync(dir, { recursive: true })
  for (const d of ['cards', 'reviews', 'batches']) fs.mkdirSync(path.join(dir, d), { recursive: true })
  const config = path.join(dir, 'config.json')
  if (!fs.existsSync(config)) {
    fs.writeFileSync(config, JSON.stringify({ name: path.basename(root), createdAt: new Date().toISOString(), ...opts }, null, 2) + '\n')
  }
  const state = path.join(dir, 'state.json')
  if (!fs.existsSync(state)) fs.writeFileSync(state, JSON.stringify({ cards: {} }, null, 2) + '\n')
  const ledger = path.join(dir, 'ledger.jsonl')
  if (!fs.existsSync(ledger)) fs.writeFileSync(ledger, '')
  return dir
}

export function readState(root) {
  const f = path.join(flowRoot(root), 'state.json')
  try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return { cards: {} } }
}

export function writeState(root, state) {
  fs.writeFileSync(path.join(flowRoot(root), 'state.json'), JSON.stringify(state, null, 2) + '\n')
}

export function ledger(root, entry) {
  fs.appendFileSync(path.join(flowRoot(root), 'ledger.jsonl'), JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n')
}

export function newCard(root, { id, title, level = 'L2' }) {
  if (!/^[a-z]+-\d{3}$/.test(id)) throw new Error('卡号必须形如 core-001（域-三位数）')
  if (!['L1', 'L2', 'L3'].includes(level)) throw new Error('等级必须是 L1 / L2 / L3')
  const state = readState(root)
  if (state.cards[id]) throw new Error('卡号已存在：' + id)
  const tpl = path.join(import.meta.dirname, '..', 'templates', 'card.md')
  let text = fs.readFileSync(tpl, 'utf8')
    .replaceAll('{{id}}', id)
    .replaceAll('{{title}}', title || '(未命名)')
    .replaceAll('{{level}}', level)
    .replaceAll('{{status}}', '草案')
    .replaceAll('{{owner}}', '未认领')
  fs.writeFileSync(path.join(cardsDir(root), id + '.md'), text)
  state.cards[id] = { title: title || '(未命名)', level, status: '草案', owner: '', createdAt: new Date().toISOString() }
  writeState(root, state)
  ledger(root, { type: '立项', card: id, level, text: title || '' })
  return id
}

export function claimCard(root, id, who) {
  if (!who) throw new Error('缺 --who <谁>')
  const state = readState(root)
  const c = state.cards[id]
  if (!c) throw new Error('没有这张卡：' + id)
  if (c.owner && c.owner !== who) throw new Error('这张卡已被 ' + c.owner + ' 认领')
  c.owner = who
  writeState(root, state)
  const f = path.join(cardsDir(root), id + '.md')
  try {
    let t = fs.readFileSync(f, 'utf8')
    t = t.replace(/^\| 负责人 \|.*\|$/m, '| 负责人 | ' + who + ' |')
    fs.writeFileSync(f, t)
  } catch { /* 卡文件不在也不阻塞 */ }
  ledger(root, { type: '认领', card: id, who })
  return c
}

export function setStatus(root, id, status) {
  const state = readState(root)
  if (!state.cards[id]) throw new Error('没有这张卡：' + id)
  state.cards[id].status = status
  writeState(root, state)
}

export function statusRows(root) {
  const state = readState(root)
  return Object.entries(state.cards).map(([id, v]) => ({ id, ...v }))
}
