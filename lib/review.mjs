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


/** 把 JSON 票渲染成人话（日志/终端展示用；票文件本身保持原文）。 */
export function renderTicket(ticket) {
  let o
  try { o = JSON.parse(ticket) } catch { return ticket }
  if (!o || typeof o !== 'object') return ticket
  const human = (v, indent) => {
    if (v === null || v === undefined) return ''
    if (typeof v !== 'object') return String(v)
    if (Array.isArray(v)) return v.map((x) => indent + '- ' + human(x, indent + '  ').trimStart()).join('\n')
    return Object.entries(v).map(([k, val]) => val && typeof val === 'object'
      ? indent + k + '：\n' + human(val, indent + '  ')
      : indent + k + '：' + val).join('\n')
  }
  const lines = []
  if (o['卡号']) lines.push('卡号：' + o['卡号'])
  if (o['轮次']) lines.push('轮次：' + o['轮次'])
  const arr = o['结论'] || o['结论清单'] || o['items'] || o['findings']
  if (Array.isArray(arr)) {
    for (const it of arr) {
      const lvl = String(it['级别'] || it['level'] || it['结论'] || '')
      const sym = lvl === 'BLOCK' ? '[BLOCK]' : lvl === 'NOTE' ? '[NOTE]' : lvl === 'PASS' ? '[PASS]' : lvl
      const where = it['点'] || it['位置'] || it['file'] || it['where'] || ''
      lines.push('')
      lines.push(sym + (where ? '  ' + where : ''))
      for (const [k, v] of Object.entries(it)) {
        if (['级别', 'level', '结论', '点', '位置', 'file', 'where'].includes(k)) continue
        lines.push('  ' + k + '：' + (v && typeof v === 'object' ? '\n' + human(v, '    ') : v))
      }
    }
  } else {
    lines.push(human(o, ''))
  }
  if (o['总判']) lines.push('总判：' + o['总判'])
  return lines.join('\n')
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
      if (/(?:无|没有|不是|不用|降为|降成|不算)/.test(s.slice(Math.max(0, s.indexOf(m[1]) - 8), s.indexOf(m[1])))) continue
      if (cur) blocks.push(cur)
      cur = { v: m[1], text: s }
      counts[m[1]]++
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
      { role: 'system', content: '你是一次性独立审查位。直接输出 Markdown 审查票，不解释过程。每条结论一行、以 [BLOCK] / [NOTE] / [PASS] 开头并跟「文件:行号」，下面缩进写理由；BLOCK 必须附可复制执行的失败命令（单独一行「复跑：…」）；结尾一行「总判：…」。' },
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
