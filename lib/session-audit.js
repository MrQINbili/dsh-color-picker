/**
 * 只读分析 DSH v4 Session 事件里的真实取色行为。
 *
 * 不读取提示词正文，也不输出像素颜色；只比较用户图片附件引用与
 * pick_color 的入参、输出路径 / SHA-256。可用于持续统计
 * “带图轮次首次调用是否一次把路径传对”。
 */

import { isAbsolute, resolve } from 'node:path'
import { normalizeAttachmentId } from './attachments.js'

function parseJson(value) {
  if (value !== null && typeof value === 'object') return value
  if (typeof value !== 'string') return {}
  try {
    const parsed = JSON.parse(value)
    return parsed !== null && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function contentText(content) {
  if (!Array.isArray(content)) return typeof content === 'string' ? content : ''
  return content
    .filter((block) => block !== null && typeof block === 'object' && block.type === 'text')
    .map((block) => String(block.text ?? ''))
    .join('\n')
}

function hexFromPath(value) {
  if (typeof value !== 'string') return undefined
  const match = /[\\/]objects[\\/]([0-9a-f]{2})[\\/]([0-9a-f]{64})$/i.exec(value.trim())
  if (match === null || match[1].toLowerCase() !== match[2].slice(0, 2).toLowerCase()) return undefined
  return match[2].toLowerCase()
}

function parseResult(isError, content) {
  const text = contentText(content).trim()
  if (isError) {
    const code = /"error"\s*:\s*"([A-Z0-9_]+)"/.exec(text)?.[1]
    return { ok: false, errorCode: code ?? 'TOOL_ERROR' }
  }
  const lines = text.split(/\r?\n/)
  const head = /^Image (\d+)×(\d+) ([A-Za-z0-9]+) \(([^)]*)\)$/.exec(lines[0]?.trim() ?? '')
  if (head === null) return { ok: true, parsed: false }
  const detail = head[4]
  const provenance = detail.startsWith('latest uploaded image')
    ? 'latest-upload'
    : detail === 'explicit attachment id'
      ? 'attachment-id'
      : detail === 'explicit path'
        ? 'explicit-path'
        : 'unknown'
  const resultPath = lines[1]?.trim() ?? ''
  const shaLine = lines.slice(2).map(line => /^SHA-256 ([0-9a-f]{64})$/.exec(line.trim())?.[1]).find(Boolean)
  const hex = shaLine ?? hexFromPath(resultPath)
  return {
    ok: true,
    parsed: true,
    width: Number(head[1]),
    height: Number(head[2]),
    format: head[3].toLowerCase(),
    provenance,
    path: resultPath,
    hex,
  }
}

function classifyCall(call, cwd) {
  const args = parseJson(call.arguments)
  const imageArg = args.image
  const explicit = imageArg !== undefined
  let requestedKind = 'implicit'
  let requestedPath
  let requestedHex
  if (explicit) {
    if (typeof imageArg === 'string') {
      requestedKind = imageArg.trim() === '' ? 'invalid' : 'path'
      requestedPath = imageArg.trim()
    } else if (imageArg !== null && typeof imageArg === 'object' && !Array.isArray(imageArg)) {
      const hasPath = typeof imageArg.path === 'string' && imageArg.path.trim() !== ''
      const hasId = typeof imageArg.attachmentId === 'string' && imageArg.attachmentId.trim() !== ''
      if (hasPath && hasId) requestedKind = 'invalid'
      else if (hasPath) {
        requestedKind = 'path'
        requestedPath = imageArg.path.trim()
      } else if (hasId) {
        try {
          requestedHex = normalizeAttachmentId(imageArg.attachmentId)
          requestedKind = 'attachmentId'
        } catch {
          requestedKind = 'invalid'
        }
      } else requestedKind = 'invalid'
    } else requestedKind = 'invalid'
  }
  const result = parseResult(call.isError === true, call.content)
  let outcome
  if (!explicit) outcome = 'implicit'
  else if (!result.ok) outcome = 'error'
  else if (requestedKind === 'invalid' || result.parsed !== true) outcome = 'error'
  else if (requestedKind === 'attachmentId') {
    outcome = result.hex !== undefined && result.hex === requestedHex ? 'correct' : 'wrong-image'
  } else if (requestedKind === 'path') {
    const expected = isAbsolute(requestedPath) ? resolve(requestedPath) : resolve(cwd, requestedPath)
    outcome = result.path !== undefined && resolve(result.path) === expected ? 'correct' : 'wrong-image'
  } else outcome = 'error'
  return {
    turn: call.turn,
    explicit,
    requestedKind,
    requestedPath,
    requestedHex,
    outcome,
    result,
    fellBackToLatest: explicit && result.ok === true && result.provenance === 'latest-upload',
  }
}

/**
 * @param {readonly Record<string, any>[]} events 已解析的 session.v4 事件。
 * @returns {any}
 */
export function analyzeSessionEvents(events) {
  const header = events.find(event => event?.type === 'session') ?? {}
  let currentCwd = typeof header.cwd === 'string' && header.cwd !== '' ? header.cwd : process.cwd()
  // fork/子代理日志在 session/end-seed 之前是继承的父会话历史，不能重复审计。
  const seedEnd = events.findIndex(event => event?.type === 'session/end-seed')
  const activeEvents = seedEnd >= 0 ? events.slice(seedEnd + 1) : events
  let currentTurn = 0
  const turns = new Map()
  const allCalls = []
  const pendingNative = new Map()
  const attachments = new Map()

  const getTurn = (turn) => {
    if (!turns.has(turn)) turns.set(turn, { turn, images: new Set(), calls: [] })
    return turns.get(turn)
  }

  const finish = (rawCall, callCwd = currentCwd) => {
    const analyzed = classifyCall(rawCall, callCwd)
    allCalls.push(analyzed)
    getTurn(rawCall.turn ?? currentTurn).calls.push(analyzed)
  }

  for (const event of activeEvents) {
    if (event === null || typeof event !== 'object') continue
    const data = event.data ?? {}
    if (event.type === 'workspace-root/change' && typeof data.cwd === 'string' && data.cwd !== '') {
      currentCwd = data.cwd
      continue
    }
    if (event.type === 'turn/start') {
      if (Number.isFinite(Number(data.turn))) currentTurn = Number(data.turn)
      getTurn(currentTurn)
      continue
    }
    if (event.type === 'user/message') {
      if (data.source?.kind !== 'user' || !Array.isArray(data.content)) continue
      for (const block of data.content) {
        if (block?.type !== 'image') continue
        const ref = block.attachment
        if (ref === null || typeof ref !== 'object') continue
        let hex
        try {
          hex = normalizeAttachmentId(ref.attachmentId)
        } catch {
          continue
        }
        const meta = {
          hex,
          width: Number(ref.width),
          height: Number(ref.height),
          mediaType: ref.mediaType,
          bytes: Number(ref.bytes),
        }
        if (Number.isFinite(meta.width) && Number.isFinite(meta.height) && typeof meta.mediaType === 'string') {
          attachments.set(hex, meta)
          getTurn(currentTurn).images.add(hex)
        }
      }
      continue
    }
    if (event.type === 'tool/ptc-dispatch' && data.name === 'pick_color') {
      finish({
        turn: currentTurn,
        arguments: data.arguments,
        isError: data.isError,
        content: data.content,
      })
      continue
    }
    if (event.type === 'tool/call' && data.name === 'pick_color') {
      pendingNative.set(String(data.callId ?? event.seq ?? allCalls.length), {
        turn: Number.isFinite(Number(data.turn)) ? Number(data.turn) : currentTurn,
        cwd: currentCwd,
        arguments: data.arguments,
      })
      continue
    }
    if (event.type === 'tool/result' && data.message !== null && typeof data.message === 'object') {
      const callId = String(data.message.toolCallId ?? '')
      const pending = pendingNative.get(callId)
      if (pending === undefined) continue
      pendingNative.delete(callId)
      finish({
        turn: pending.turn,
        arguments: pending.arguments,
        isError: data.message.isError === true,
        content: data.message.content,
      }, pending.cwd)
    }
  }

  const firstAttempts = []
  let imageTurns = 0
  for (const turn of [...turns.values()].sort((a, b) => a.turn - b.turn)) {
    if (turn.images.size === 0) continue
    imageTurns += 1
    const firstCall = turn.calls[0]
    if (firstCall === undefined) {
      firstAttempts.push({ turn: turn.turn, status: 'not-called', explicit: false, targetsCurrentImage: false })
      continue
    }
    const targetsCurrentImage = firstCall.outcome === 'correct'
      && firstCall.result.hex !== undefined
      && turn.images.has(firstCall.result.hex)
    const status = !firstCall.explicit
      ? 'implicit'
      : firstCall.outcome === 'error'
        ? 'error'
        : targetsCurrentImage
          ? 'passed'
          : 'wrong-image'
    firstAttempts.push({
      turn: turn.turn,
      status,
      explicit: firstCall.explicit,
      requestedKind: firstCall.requestedKind,
      targetsCurrentImage,
      outcome: firstCall.outcome,
    })
  }

  const count = (list, predicate) => list.filter(predicate).length
  const explicitCalls = allCalls.filter(call => call.explicit)
  return {
    session: {
      id: String(header.id ?? ''),
      cwd: currentCwd,
      createdAt: header.createdAt,
    },
    totals: {
      attachments: attachments.size,
      imageTurns,
      calls: allCalls.length,
      explicitCalls: explicitCalls.length,
      explicitCorrect: count(explicitCalls, call => call.outcome === 'correct'),
      explicitWrongImage: count(explicitCalls, call => call.outcome === 'wrong-image'),
      explicitErrors: count(explicitCalls, call => call.outcome === 'error'),
      fallbackToLatest: count(explicitCalls, call => call.fellBackToLatest),
      implicitCalls: count(allCalls, call => call.outcome === 'implicit'),
      attemptedImageTurns: count(firstAttempts, attempt => attempt.status !== 'not-called'),
      firstTryPassed: count(firstAttempts, attempt => attempt.status === 'passed'),
      firstTryWrongImage: count(firstAttempts, attempt => attempt.status === 'wrong-image'),
      firstTryErrors: count(firstAttempts, attempt => attempt.status === 'error'),
      firstTryImplicit: count(firstAttempts, attempt => attempt.status === 'implicit'),
      imageTurnsWithoutPickColor: count(firstAttempts, attempt => attempt.status === 'not-called'),
    },
    firstAttempts,
    calls: allCalls.map(call => ({
      turn: call.turn,
      explicit: call.explicit,
      requestedKind: call.requestedKind,
      outcome: call.outcome,
      fellBackToLatest: call.fellBackToLatest,
      resultPath: call.result.path,
      requestedPath: call.requestedPath,
    })),
  }
}

export function emptyTotals() {
  return {
    sessions: 0,
    sessionsWithImages: 0,
    attachments: 0,
    imageTurns: 0,
    calls: 0,
    explicitCalls: 0,
    explicitCorrect: 0,
    explicitWrongImage: 0,
    explicitErrors: 0,
    fallbackToLatest: 0,
    implicitCalls: 0,
    attemptedImageTurns: 0,
    firstTryPassed: 0,
    firstTryWrongImage: 0,
    firstTryErrors: 0,
    firstTryImplicit: 0,
    imageTurnsWithoutPickColor: 0,
  }
}

export function addTotals(target, audit) {
  target.sessions += 1
  if (audit.totals.imageTurns > 0) target.sessionsWithImages += 1
  target.attachments += audit.totals.attachments
  for (const key of [
    'imageTurns', 'calls', 'explicitCalls', 'explicitCorrect', 'explicitWrongImage',
    'explicitErrors', 'fallbackToLatest', 'implicitCalls', 'attemptedImageTurns',
    'firstTryPassed', 'firstTryWrongImage', 'firstTryErrors', 'firstTryImplicit',
    'imageTurnsWithoutPickColor',
  ]) target[key] += audit.totals[key]
  return target
}
