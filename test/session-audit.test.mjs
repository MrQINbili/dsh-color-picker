/**
 * 真实会话审计器测试：用构造的 DSH v4 事件覆盖正确、错图、隐式、报错与原生调用路径。
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { addTotals, analyzeSessionEvents, emptyTotals } from '../lib/session-audit.js'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const hexOf = ch => ch.repeat(64)
const idOf = hex => 'sha256:' + hex
const pathOf = hex => '/home/test/.dsh/attachments/v1/objects/' + hex.slice(0, 2) + '/' + hex

function userEvent(seq, hex, kind = 'user') {
  return {
    type: 'user/message',
    seq,
    time: seq,
    data: {
      id: 'u' + seq,
      role: 'user',
      source: { kind },
      content: [
        { type: 'text', text: 'SECRET_PROMPT_TEXT please read color' },
        { type: 'image', attachment: { attachmentId: idOf(hex), mediaType: 'image/webp', width: 128, height: 190, bytes: 4096 } },
      ],
    },
  }
}

function resultText(hex, width = 128, height = 190, provenance = 'explicit path', withSha = true) {
  return [
    'Image ' + width + '×' + height + ' WEBP (' + provenance + ')',
    pathOf(hex),
    ...(withSha ? ['SHA-256 ' + hex] : []),
    'Point (0, 0): #112233 · rgb(17, 34, 51) · hsl(210, 50%, 13.3%)',
  ].join('\n')
}

function dispatch(seq, args, text, isError = false) {
  return {
    type: 'tool/ptc-dispatch',
    seq,
    time: seq,
    data: {
      name: 'pick_color',
      arguments: args,
      isError,
      content: [{ type: 'text', text }],
    },
  }
}

function fixtureEvents() {
  const A = hexOf('a')
  const B = hexOf('b')
  const C = hexOf('c')
  const D = hexOf('d')
  const E = hexOf('e')
  const F = hexOf('f')
  const G = hexOf('1')
  const H = hexOf('2')
  return [
    { type: 'session', id: 'session-fixture', cwd: '/workspace/demo', createdAt: 1_700_000_000_000 },
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    userEvent(2, A),
    dispatch(3, { image: { path: pathOf(A) }, points: [{ x: 0, y: 0 }] }, resultText(A)),
    { type: 'turn/start', seq: 4, data: { turn: 2 } },
    userEvent(5, B),
    dispatch(6, { image: { path: pathOf(B) }, points: [{ x: 0, y: 0 }] }, resultText(A, 1290, 2796, 'latest uploaded image, 1m ago', false)),
    dispatch(7, { image: pathOf(B), points: [{ x: 0, y: 0 }] }, resultText(B)),
    { type: 'turn/start', seq: 8, data: { turn: 3 } },
    userEvent(9, C),
    dispatch(10, { mode: 'palette' }, resultText(C, 100, 50, 'latest uploaded image, 2s ago')),
    { type: 'turn/start', seq: 11, data: { turn: 4 } },
    userEvent(12, D),
    dispatch(13, { image: { path: '/missing.png' } }, 'Error: {"error":"IMAGE_NOT_FOUND","message":"missing"}', true),
    { type: 'turn/start', seq: 14, data: { turn: 5 } },
    userEvent(15, E),
    userEvent(16, F, 'ptc-mode'),
    { type: 'turn/start', seq: 17, data: { turn: 6 } },
    userEvent(18, G),
    {
      type: 'tool/call',
      seq: 19,
      data: { turn: 6, step: 1, callId: 'call-native-1', name: 'pick_color', arguments: JSON.stringify({ image: { path: pathOf(G) } }) },
    },
    {
      type: 'tool/result',
      seq: 20,
      data: { turn: 6, step: 1, message: { toolCallId: 'call-native-1', isError: false, content: [{ type: 'text', text: resultText(G) }] } },
    },
    { type: 'turn/start', seq: 21, data: { turn: 7 } },
    userEvent(22, H),
    dispatch(23, { image: { attachmentId: idOf(H) } }, resultText(H, 128, 190, 'explicit attachment id')),
  ]
}

test('analyzeSessionEvents 统计带图轮次首次传参、错图、隐式、报错与原生调用', () => {
  const audit = analyzeSessionEvents(fixtureEvents())
  assert.equal(audit.session.id, 'session-fixture')
  assert.equal(audit.session.cwd, '/workspace/demo')
  assert.deepEqual(audit.totals, {
    attachments: 7,
    imageTurns: 7,
    calls: 7,
    explicitCalls: 6,
    explicitCorrect: 4,
    explicitWrongImage: 1,
    explicitErrors: 1,
    fallbackToLatest: 1,
    implicitCalls: 1,
    attemptedImageTurns: 6,
    firstTryPassed: 3,
    firstTryWrongImage: 1,
    firstTryErrors: 1,
    firstTryImplicit: 1,
    imageTurnsWithoutPickColor: 1,
  })
  assert.deepEqual(audit.firstAttempts.map(item => [item.turn, item.status]), [
    [1, 'passed'], [2, 'wrong-image'], [3, 'implicit'], [4, 'error'], [5, 'not-called'], [6, 'passed'], [7, 'passed'],
  ])
  assert.equal(audit.calls[1].fellBackToLatest, true)
  assert.equal(audit.calls[3].outcome, 'implicit')
  assert.equal(audit.calls[4].outcome, 'error')
  assert.equal(audit.calls[5].outcome, 'correct')
  assert.equal(audit.calls[6].requestedKind, 'attachmentId')
  assert.equal(audit.calls[6].outcome, 'correct')
})

test('analyzeSessionEvents 不把合成上下文的图片计入附件或轮次', () => {
  const events = [
    { type: 'session', id: 's', cwd: '/workspace' },
    { type: 'turn/start', data: { turn: 1 } },
    userEvent(1, hexOf('a'), 'ptc-mode'),
    userEvent(2, hexOf('b'), 'runtime-context'),
    userEvent(3, hexOf('c'), 'agent-message'),
  ]
  const audit = analyzeSessionEvents(events)
  assert.equal(audit.totals.attachments, 0)
  assert.equal(audit.totals.imageTurns, 0)
  assert.equal(audit.totals.calls, 0)
})

test('空统计与聚合函数可重复累加会话', () => {
  const totals = emptyTotals()
  addTotals(totals, analyzeSessionEvents(fixtureEvents()))
  addTotals(totals, analyzeSessionEvents([{ type: 'session', id: 'empty', cwd: '/x' }]))
  assert.equal(totals.sessions, 2)
  assert.equal(totals.sessionsWithImages, 1)
  assert.equal(totals.firstTryPassed, 3)
  assert.equal(totals.attemptedImageTurns, 6)
})

test('审计 CLI 可读取 zstd 会话并输出 JSON，且不泄漏提示词正文', t => {
  if (typeof zlib.zstdCompressSync !== 'function') {
    t.skip('当前 Node.js 不支持 zstdCompressSync')
    return
  }
  const root = mkdtempSync(join(tmpdir(), 'dsh-audit-cli-'))
  try {
    const dir = join(root, 'workspace', 'session-fixture')
    mkdirSync(dir, { recursive: true })
    const raw = fixtureEvents().map(event => JSON.stringify(event)).join('\n') + '\n'
    writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(raw)))
    const out = execFileSync(process.execPath, [
      'scripts/audit-sessions.mjs',
      '--sessions-root', root,
      '--json',
    ], { cwd: projectRoot, encoding: 'utf8' })
    const report = JSON.parse(out)
    assert.equal(report.skippedFiles, 0)
    assert.equal(report.totals.sessions, 1)
    assert.equal(report.totals.attemptedImageTurns, 6)
    assert.equal(report.totals.firstTryPassed, 3)
    assert.equal(report.totals.firstTryWrongImage, 1)
    assert.equal(report.totals.explicitWrongImage, 1)
    assert.equal(out.includes('SECRET_PROMPT_TEXT'), false)
    assert.equal(out.includes('#112233'), false)

    const human = execFileSync(process.execPath, [
      'scripts/audit-sessions.mjs',
      '--sessions-root', root,
    ], { cwd: projectRoot, encoding: 'utf8' })
    assert.match(human, /一次传对并读对当前轮图片：3 \/ 6（50\.0%）/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})


test('会话内工作目录切换后按最新 cwd 判定相对路径', () => {
  const A = hexOf('a')
  const events = [
    { type: 'session', id: 'cwd-change', cwd: '/old-workspace', createdAt: 1_700_000_000_000 },
    { type: 'turn/start', data: { turn: 1 } },
    userEvent(1, A),
    { type: 'workspace-root/change', data: { cwd: '/new-workspace' } },
    dispatch(2, { image: 'shot.png' }, [
      'Image 2×2 PNG (explicit path)',
      '/new-workspace/shot.png',
      'SHA-256 ' + A,
    ].join('\n')),
  ]
  const audit = analyzeSessionEvents(events)
  assert.equal(audit.session.cwd, '/new-workspace')
  assert.equal(audit.totals.explicitCorrect, 1)
  assert.equal(audit.totals.explicitWrongImage, 0)
  assert.equal(audit.firstAttempts[0].status, 'passed')
})

test('session/end-seed 之前继承的父会话历史不重复计入当前会话', () => {
  const A = hexOf('a')
  const B = hexOf('b')
  const events = [
    { type: 'session', id: 'fork-child', cwd: '/workspace', createdAt: 1_700_000_000_000 },
    { type: 'turn/start', data: { turn: 1 } },
    userEvent(1, A),
    dispatch(2, { image: { path: pathOf(A) }, points: [{ x: 0, y: 0 }] }, resultText(A)),
    { type: 'session/end-seed', seq: 3, data: {} },
    { type: 'turn/start', data: { turn: 2 } },
    userEvent(4, B),
    dispatch(5, { image: { path: pathOf(B) }, points: [{ x: 0, y: 0 }] }, resultText(B)),
  ]
  const audit = analyzeSessionEvents(events)
  assert.equal(audit.totals.attachments, 1)
  assert.equal(audit.totals.imageTurns, 1)
  assert.equal(audit.totals.calls, 1)
  assert.equal(audit.totals.firstTryPassed, 1)
  assert.deepEqual(audit.firstAttempts.map(item => [item.turn, item.status]), [[2, 'passed']])
})

test('审计 CLI 对不存在的日志根目录返回非零退出码和明确错误', () => {
  const missing = join(tmpdir(), 'dsh-audit-missing-root-' + process.pid + '-' + Date.now())
  assert.throws(
    () => execFileSync(process.execPath, ['scripts/audit-sessions.mjs', '--sessions-root', missing, '--json'], {
      cwd: projectRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
    (error) => {
      assert.notEqual(error.status, 0)
      assert.match(String(error.stderr), /无法读取 Session 日志根目录/)
      return true
    },
  )
})
