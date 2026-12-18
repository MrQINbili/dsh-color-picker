#!/usr/bin/env node
/**
 * 只读扫描本机 DSH v4 Session 日志，统计真实对话中 pick_color 的路径使用情况。
 *
 * 不联网、不修改日志，不输出用户提示词或颜色；只输出聚合结果与会话 id。
 */
import fs from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import zlib from 'node:zlib'
import { addTotals, analyzeSessionEvents, emptyTotals } from '../lib/session-audit.js'

function usage() {
  return [
    '用法：node scripts/audit-sessions.mjs [选项]',
    '',
    '选项：',
    '  --sessions-root <dir>   Session 日志根目录（默认 $DSH_HOME/sessions 或 ~/.dsh/sessions）',
    '  --workspace <text>      只统计 cwd 包含该文本的会话（不区分大小写）',
    '  --session <prefix>      只统计 session id 以该前缀开头的会话',
    '  --since <ISO date>      只统计创建时间不早于该时间的会话',
    '  --verbose               同时列出每个会话的带图轮次统计',
    '  --json                  输出 JSON',
    '  --help                  显示本帮助',
    '',
    '“一次传对”指：带用户图片的轮次里，首次 pick_color 调用显式传入图片，',
    '且成功读取的路径 / SHA-256 对应该轮用户附件。',
  ].join('\n')
}

function parseCli(argv) {
  const options = {
    dshHome: process.env.DSH_HOME ?? join(homedir(), '.dsh'),
    workspace: undefined,
    session: undefined,
    since: undefined,
    verbose: false,
    json: false,
    help: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = () => {
      const value = argv[index + 1]
      if (value === undefined) throw new Error(`${arg} 缺少参数`)
      index += 1
      return value
    }
    if (arg === '--sessions-root') options.sessionsRoot = resolve(next())
    else if (arg === '--workspace') options.workspace = next().toLowerCase()
    else if (arg === '--session') options.session = next()
    else if (arg === '--since') {
      const value = next()
      const time = Date.parse(value)
      if (!Number.isFinite(time)) throw new Error(`--since 不是有效日期：${value}`)
      options.since = time
    } else if (arg === '--verbose') options.verbose = true
    else if (arg === '--json') options.json = true
    else if (arg === '--help' || arg === '-h') options.help = true
    else throw new Error(`未知参数：${arg}`)
  }
  if (options.sessionsRoot === undefined) options.sessionsRoot = join(options.dshHome, 'sessions')
  return options
}

function collectFiles(root) {
  const files = []
  const walk = (directory, isRoot = false) => {
    let entries
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true })
    } catch (error) {
      if (isRoot) {
        const reason = error instanceof Error ? error.message : String(error)
        throw new Error(`无法读取 Session 日志根目录 "${root}"：${reason}`)
      }
      return
    }
    for (const entry of entries) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile() && entry.name === 'session.v4.jsonl.zstd') files.push(path)
    }
  }
  walk(root, true)
  return files.sort()
}

/**
 * 读取并分析一个日志文件；损坏或不支持的日志被跳过并由调用方计数。
 * @param {string} file
 */
export function readSessionAudit(file) {
  if (typeof zlib.zstdDecompressSync !== 'function') {
    throw new Error('当前 Node.js 不支持 zstdDecompressSync；请使用 Node.js 22.15+（本机已验证 26.x）。')
  }
  const compressed = fs.readFileSync(file)
  const raw = zlib.zstdDecompressSync(compressed).toString('utf8')
  const events = []
  for (const line of raw.split('\n')) {
    if (line.trim() === '') continue
    try {
      events.push(JSON.parse(line))
    } catch {}
  }
  return analyzeSessionEvents(events)
}

function percent(numerator, denominator) {
  if (denominator === 0) return '—'
  return `${(numerator / denominator * 100).toFixed(1)}%`
}

function printReport(report, options) {
  const t = report.totals
  console.log('pick_color 真实会话路径准确率审计（只读）')
  console.log(`日志根目录：${options.sessionsRoot}`)
  if (options.workspace !== undefined) console.log(`工作目录筛选：${options.workspace}`)
  if (options.session !== undefined) console.log(`会话筛选：${options.session}`)
  if (options.since !== undefined) console.log(`创建时间不早于：${new Date(options.since).toISOString()}`)
  console.log(`会话：${t.sessions} 个（含用户图片轮次 ${t.sessionsWithImages} 个；解析失败或跳过 ${report.skippedFiles} 个）`)
  console.log(`用户图片附件（去重）：${t.attachments}；带图轮次：${t.imageTurns}`)
  console.log('')
  console.log('带图轮次首次取色（核心指标）')
  console.log(`  调用 pick_color 的带图轮次：${t.attemptedImageTurns}`)
  console.log(`  一次传对并读对当前轮图片：${t.firstTryPassed} / ${t.attemptedImageTurns}（${percent(t.firstTryPassed, t.attemptedImageTurns)}）`)
  console.log(`  显式传参但读错图：${t.firstTryWrongImage}`)
  console.log(`  显式传参但工具报错：${t.firstTryErrors}`)
  console.log(`  省略 image 依赖最新附件：${t.firstTryImplicit}`)
  console.log(`  带图轮次没有调用 pick_color：${t.imageTurnsWithoutPickColor}`)
  console.log('')
  console.log('全部 pick_color 调用')
  console.log(`  总调用 ${t.calls}；显式调用 ${t.explicitCalls}（正确 ${t.explicitCorrect}，读错图 ${t.explicitWrongImage}，报错 ${t.explicitErrors}）`)
  console.log(`  旧式静默回退最新附件：${t.fallbackToLatest}；省略 image 的调用：${t.implicitCalls}`)
  if (options.verbose) {
    console.log('')
    console.log('逐会话（只显示存在尝试的带图轮次）')
    for (const session of report.sessions) {
      const attempts = session.firstAttempts.filter(item => item.status !== 'not-called')
      if (attempts.length === 0) continue
      const summary = attempts.map(item => `turn ${item.turn}:${item.status}`).join(', ')
      console.log(`  ${session.session.id || '(no id)'} | ${summary}`)
    }
  }
}

async function main() {
  const options = parseCli(process.argv.slice(2))
  if (options.help) {
    console.log(usage())
    return
  }
  if (typeof zlib?.zstdDecompressSync !== 'function') {
    throw new Error('当前 Node.js 不支持 zstdDecompressSync；请使用 Node.js 22.15+（本机已验证 26.x）。')
  }
  const totals = emptyTotals()
  const sessions = []
  let skippedFiles = 0
  for (const file of collectFiles(options.sessionsRoot)) {
    let audit
    try {
      audit = readSessionAudit(file)
    } catch {
      skippedFiles += 1
      continue
    }
    if (options.session !== undefined && !audit.session.id.startsWith(options.session)) continue
    if (options.workspace !== undefined && !audit.session.cwd.toLowerCase().includes(options.workspace)) continue
    if (options.since !== undefined && !(Number(audit.session.createdAt) >= options.since)) continue
    addTotals(totals, audit)
    sessions.push(audit)
  }
  const report = { totals, skippedFiles, sessions }
  if (options.json) console.log(JSON.stringify(report, null, 2))
  else printReport(report, options)
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isMain) {
  main().catch((error) => {
    console.error(`审计失败：${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
}
