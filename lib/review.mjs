import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { flowRoot, cardsDir } from './state.mjs'
import { readConfig } from './gate.mjs'

/** 生成审查包：卡全文 + 门禁摘要 + diff 全文（纯文本）。 */
export function buildPacket(root, card, config = readConfig(root)) {
  const cardText = (() => {
    try { return fs.readFileSync(path.join(cardsDir(root), card + '.md'), 'utf8').trim() } catch { return '（没有卡文件）' }
  })()
  const gateText = (() => {
    try {
      const g = JSON.parse(fs.readFileSync(path.join(flowRoot(root), 'gates', card + '.json'), 'utf8'))
      const c = g.checks || {}
      const row = (k) => k in c ? `${k}: ${c[k].ok ? 'green' : 'red'}${c[k].summary ? ' — ' + String(c[k].summary).split('\n')[0] : ''}${c[k].skipped ? '（跳过）' : ''}` : ''
      return ['门禁结论：' + g.result, ...[row('tests'), row('replay'), row('zero_deps'), row('diff_budget')]].filter(Boolean).join('\n')
    } catch { return '（没有门禁结果，先跑 flow gate）' }
  })()
  const base = config.baseRef || 'main'
  let diff = '（无法生成 diff）'
  try { diff = execSync('git diff --no-color ' + base + '..HEAD', { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }) || '（无改动）' } catch { /* ignore */ }
  return [
    'ai-flow 外部审查包',
    '==================',
    '卡号：' + card,
    '生成：' + new Date().toISOString(),
    '审查位约束：只依据本文件出票；不得执行工具、读本地文件、要求补材料。',
    '票格式：每条结论 BLOCK / NOTE / PASS 三选一；BLOCK 必须附可复制执行的失败命令。',
    '',
    '==================== 1. 任务卡 ====================',
    cardText,
    '',
    '==================== 2. 门禁摘要 ====================',
    gateText,
    '',
    '==================== 3. git diff ====================',
    diff,
    '',
  ].join('\n')
}

export function writePacket(root, card, packet) {
  const dir = path.join(flowRoot(root), 'reviews')
  fs.mkdirSync(dir, { recursive: true })
  const f = path.join(dir, card + '-r1.txt')
  fs.writeFileSync(f, packet)
  return f
}

/** 票的机械闸：结论计数；BLOCK 必须附可跑命令；引用行号落在 diff 内（宽松版）。 */
export function gateTicket(ticket) {
  const text = String(ticket || '')
  const lines = text.split('\n')
  const counts = { BLOCK: 0, NOTE: 0, PASS: 0, summary: 0 }
  const blocks = []
  let cur = null
  for (const raw of lines) {
    const s = raw.replace(/\*\*/g, '')
    if (/(?:总判|结论|判定|结果)\s*[：:]\s*(BLOCK|NOTE|PASS)\b/.test(s)) { counts.summary++; if (cur) { blocks.push(cur); cur = null } continue }
    const m = s.match(/(?:^|[\s"'“”「：:—\-（(#[【])(BLOCK|NOTE|PASS)\b/)
    if (m) {
      if (/(?:无|没有|不是|不用|降为|降成|不算)/.test(s.slice(Math.max(0, s.indexOf(m[2]) - 8), s.indexOf(m[2])))) continue
      if (cur) blocks.push(cur)
      cur = { v: m[2], text: s }
      counts[m[2]]++
    } else if (cur) cur.text += '\n' + s
  }
  if (cur) blocks.push(cur)
  const report = []
  if (!counts.BLOCK && !counts.NOTE && !counts.PASS && !counts.summary) return { ok: false, counts, report: ['票里没有任何 BLOCK/NOTE/PASS 结论'] }
  let downgrade = 0
  for (const b of blocks) {
    if (b.v !== 'BLOCK') continue
    const hasCmd = /`(?:cd |node |npm |npx |git |bash |test )[^`]*`/.test(b.text) || /(?:^|\n)\s*(?:cd|node|npm|npx|git|bash|test)\s+\S/m.test(b.text)
    if (!hasCmd) { downgrade++; report.push('BLOCK 缺复现命令，降 NOTE：' + b.text.split('\n')[0].slice(0, 70)) }
  }
  return {
    ok: true,
    counts,
    downgrade,
    report: [`BLOCK ${counts.BLOCK} / NOTE ${counts.NOTE} / PASS ${counts.PASS}` + (counts.summary ? `（总判 ${counts.summary}）` : ''), `BLOCK 降 NOTE ${downgrade} 条`].concat(report),
  }
}

/** 调用外部模型（OpenAI 兼容），返回票文本。 */
export async function callReview(packet, config) {
  const r = config.review || {}
  if (!r.baseUrl || !r.model) throw new Error('未配置 review.baseUrl / review.model（在 .flow/config.json 里配）')
  const key = process.env[r.keyEnv || 'AI_FLOW_KEY']
  if (!key) throw new Error('环境变量 ' + (r.keyEnv || 'AI_FLOW_KEY') + ' 是空的')
  const body = {
    model: r.model,
    max_tokens: r.maxTokens || 24000,
    messages: [
      { role: 'system', content: '你是一次性独立审查位。直接输出审查票，不解释过程。每条结论只能 BLOCK / NOTE / PASS；BLOCK 必须附可复制执行的失败命令。' },
      { role: 'user', content: packet },
    ],
  }
  const res = await fetch(r.baseUrl.replace(/\/+$/, '') + '/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 160))
  const o = await res.json()
  return { ticket: String(o?.choices?.[0]?.message?.content || '').trim(), usage: o?.usage || {} }
}
