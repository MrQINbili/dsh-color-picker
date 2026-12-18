/**
 * 附件元数据上下文的纯函数与 pre-step 集成测试。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ATTACHMENT_CONTEXT_KIND,
  createAttachmentContextMessage,
  describeAttachedImages,
  insertContextBeforeSnapshots,
} from '../lib/attachment-context.js'
import { normalizeAttachmentId } from '../lib/attachments.js'
import { apply } from '../index.js'

const HEX_A = 'a'.repeat(64)
const HEX_B = 'b'.repeat(64)

function attachmentBlock(hex, overrides = {}) {
  return {
    type: 'image',
    attachment: {
      attachmentId: `sha256:${hex}`,
      mediaType: 'image/webp',
      width: 128,
      height: 190,
      bytes: 4096,
      name: 'upload.png',
      ...overrides,
    },
  }
}

function userMessage(content, source = { kind: 'user' }) {
  return { id: 'message-1', role: 'user', source, content }
}

function createHarness(attachments) {
  let definition
  const listeners = new Map()
  apply({
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    on(name, handler) {
      listeners.set(name, handler)
      return () => {}
    },
    get(name) {
      if (name === 'attachments') return attachments
      return undefined
    },
    tools: {
      register(value) {
        definition = value
        return () => {}
      },
    },
  })
  return {
    definition,
    preStep: (event, decision) => listeners.get('agent/pre-step')(event, async () => decision),
  }
}

test('normalizeAttachmentId 接受裸摘要与 sha256: 前缀并拒绝非法格式', () => {
  assert.equal(normalizeAttachmentId(HEX_A), HEX_A)
  assert.equal(normalizeAttachmentId(`sha256:${HEX_A}`), HEX_A)
  assert.equal(normalizeAttachmentId(`  SHA256:${HEX_A.toUpperCase()}  `), HEX_A)
  assert.throws(() => normalizeAttachmentId('sha256:1234'))
  assert.throws(() => normalizeAttachmentId(`sha256:../${HEX_A}`))
  assert.throws(() => normalizeAttachmentId(42))
})

test('describeAttachedImages 只读取真实用户图片块，使用附件服务路径并去重', () => {
  const seenRefs = []
  const attachments = {
    imageHostPath(ref) {
      seenRefs.push(ref)
      const hex = String(ref.attachmentId).slice('sha256:'.length)
      return `/mapped/objects/${hex.slice(0, 2)}/${hex}`
    },
  }
  const messages = [
    userMessage([
      { type: 'text', text: 'What color is this?' },
      attachmentBlock(HEX_A, { originalDimensions: { width: 256, height: 380 } }),
      attachmentBlock(HEX_A),
      attachmentBlock(HEX_B, { mediaType: 'image/png', width: 300, height: 200, name: 'second.png' }),
    ]),
    userMessage([attachmentBlock('c'.repeat(64))], { kind: 'runtime-context' }),
    userMessage([attachmentBlock('d'.repeat(64))], { kind: 'ptc-mode' }),
    { id: 'assistant', role: 'assistant', source: { kind: 'model' }, content: [attachmentBlock('e'.repeat(64))] },
  ]
  const before = process.env.DSH_HOME
  process.env.DSH_HOME = '/tmp/dsh-context-test-home'
  try {
    const entries = describeAttachedImages(messages, { attachments })
    assert.equal(entries.length, 2)
    assert.deepEqual(entries[0], {
      name: 'upload.png',
      attachmentId: `sha256:${HEX_A}`,
      sha256: HEX_A,
      path: `/mapped/objects/${HEX_A.slice(0, 2)}/${HEX_A}`,
      width: 128,
      height: 190,
      mediaType: 'image/webp',
      bytes: 4096,
      originalDimensions: { width: 256, height: 380 },
    })
    assert.equal(entries[1].sha256, HEX_B)
    assert.equal(entries[1].path, `/mapped/objects/bb/${HEX_B}`)
    assert.equal(seenRefs.length, 2)
    assert.equal(seenRefs[0].attachmentId, `sha256:${HEX_A}`)
  } finally {
    if (before === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = before
  }
})

test('describeAttachedImages 跳过缺字段引用，附件服务异常时回退规范化对象路径', () => {
  const attachments = { imageHostPath() { throw new Error('backend unavailable') } }
  const bad = [
    { type: 'image', attachment: { attachmentId: 'bad', mediaType: 'image/png', width: 1, height: 1, bytes: 1 } },
    { type: 'image', attachment: { attachmentId: `sha256:${HEX_A}`, mediaType: 'image/png', width: NaN, height: 1, bytes: 1 } },
    { type: 'image', attachment: { attachmentId: `sha256:${HEX_A}`, width: 1, height: 1, bytes: 1 } },
  ]
  assert.deepEqual(describeAttachedImages([userMessage(bad)], { attachments }), [])
  const entries = describeAttachedImages([userMessage([attachmentBlock(HEX_A)])], { attachments })
  assert.ok(entries[0].path.endsWith(`/attachments/v1/objects/aa/${HEX_A}`))
})

test('createAttachmentContextMessage 生成包含准确路径、尺寸、MIME 与校验值的通知', () => {
  const path = `/mapped/objects/${HEX_A.slice(0, 2)}/${HEX_A}`
  const attachments = { imageHostPath: () => path }
  const notice = createAttachmentContextMessage([userMessage([attachmentBlock(HEX_A)])], { attachments })
  assert.ok(notice)
  assert.equal(notice.role, 'user')
  assert.equal(notice.source.kind, ATTACHMENT_CONTEXT_KIND)
  assert.equal(notice.source.form, 'notice')
  assert.equal(notice.source.summary, 'image metadata: 1 attachment')
  assert.match(notice.id, /^[0-9a-f-]{36}$/)
  const text = notice.content[0].text
  assert.match(text, /Authoritative image metadata/)
  assert.match(text, /Never guess/)
  assert.match(text, /pass its exact .path. or .attachmentId./)
  assert.match(text, /verify resolved_path, width, height, format, and sha256/)
  const jsonLine = text.split('\n').find(line => line.startsWith('{"name"'))
  const parsed = JSON.parse(jsonLine)
  assert.equal(parsed.path, path)
  assert.equal(parsed.attachmentId, `sha256:${HEX_A}`)
  assert.equal(parsed.sha256, HEX_A)
  assert.equal(parsed.width, 128)
  assert.equal(parsed.height, 190)
  assert.equal(parsed.mediaType, 'image/webp')
  assert.equal(parsed.bytes, 4096)
  assert.equal(parsed.originalDimensions, undefined)
  assert.equal(createAttachmentContextMessage([userMessage([{ type: 'text', text: 'hi' }])]), undefined)
})

test('insertContextBeforeSnapshots 保留其他决策字段和原消息顺序', () => {
  const user = userMessage([{ type: 'text', text: 'color?' }])
  const snapshot = { id: 's', role: 'user', source: { kind: 'runtime-context', form: 'snapshot' }, content: [] }
  const evidence = { id: 'e', role: 'user', source: { kind: 'runtime-context', form: 'notice' }, content: [] }
  const notice = { id: 'n', role: 'user', source: { kind: 'color-picker' }, content: [] }
  const decision = { kind: 'enter', startsRequestSeries: true, messages: [user, snapshot] }
  const result = insertContextBeforeSnapshots(decision, notice)
  assert.notEqual(result, decision)
  assert.equal(result.startsRequestSeries, true)
  assert.equal(result.kind, 'enter')
  assert.deepEqual(result.messages.map(message => message.id), ['message-1', 'n', 's'])
  assert.deepEqual(decision.messages.map(message => message.id), ['message-1', 's'])
  const withoutSnapshot = insertContextBeforeSnapshots({ kind: 'enter', messages: [user, evidence] }, notice)
  assert.deepEqual(withoutSnapshot.messages.map(message => message.id), ['message-1', 'e', 'n'])
  assert.equal(insertContextBeforeSnapshots({ kind: 'reject' }, notice).kind, 'reject')
})

test('pre-step 只给真实用户图片注入元数据，不改变无图片、取消或合成上下文步骤', async () => {
  const attachments = { imageHostPath: ref => `/mapped/${String(ref.attachmentId).slice(7)}` }
  const { definition, preStep } = createHarness(attachments)
  assert.match(definition.parameters.properties.image.oneOf[1].properties.attachmentId.description, /sha256:/)
  const user = userMessage([
    { type: 'text', text: '请读取这张图的颜色' },
    attachmentBlock(HEX_A),
  ])
  const snapshot = {
    id: 'snapshot',
    role: 'user',
    source: { kind: 'runtime-context', form: 'snapshot' },
    content: [{ type: 'text', text: 'time snapshot' }],
  }
  const decision = { kind: 'enter', startsRequestSeries: true, messages: [user, snapshot] }
  const event = {
    agent: { id: 'test-agent' },
    messages: [user],
    signal: { aborted: false },
  }
  const injected = await preStep(event, decision)
  assert.equal(injected.kind, 'enter')
  assert.equal(injected.startsRequestSeries, true)
  assert.deepEqual(injected.messages.map(message => message.id), ['message-1', injected.messages[1].id, 'snapshot'])
  const notice = injected.messages[1]
  assert.equal(notice.source.kind, ATTACHMENT_CONTEXT_KIND)
  assert.match(notice.content[0].text, new RegExp(`/mapped/${HEX_A}`))
  assert.equal(decision.messages.length, 2)

  const plainDecision = { kind: 'enter', messages: [userMessage([{ type: 'text', text: 'hello' }]), snapshot] }
  const plain = await preStep({ agent: { id: 'test-agent' }, messages: plainDecision.messages, signal: { aborted: false } }, plainDecision)
  assert.equal(plain, plainDecision)

  const synthetic = userMessage([attachmentBlock(HEX_B)], { kind: 'ptc-mode' })
  const syntheticDecision = { kind: 'enter', messages: [synthetic] }
  const untouched = await preStep({ agent: { id: 'test-agent' }, messages: [synthetic], signal: { aborted: false } }, syntheticDecision)
  assert.equal(untouched, syntheticDecision)

  const aborted = await preStep({ agent: { id: 'test-agent' }, messages: [user], signal: { aborted: true } }, decision)
  assert.equal(aborted, decision)

  const reject = { kind: 'reject' }
  const stillRejected = await preStep({ agent: { id: 'test-agent' }, messages: [user], signal: { aborted: false } }, reject)
  assert.equal(stillRejected, reject)
})

test('工具执行不再被关键词意图守卫误拦截，测试色卡等非固定措辞可直接调用', async () => {
  const { definition, preStep } = createHarness(undefined)
  const user = userMessage([
    { type: 'text', text: '我给你丢了张图片，那你看看，你来测试吧' },
    attachmentBlock(HEX_A),
  ])
  const decision = { kind: 'enter', messages: [user] }
  await preStep({ agent: { id: 'intent-regression' }, messages: [user], signal: { aborted: false } }, decision)
  await assert.rejects(
    () => definition.execute(
      { image: { path: '/definitely/missing-intent-test.png' }, points: [{ x: 0, y: 0 }] },
      { agent: { id: 'intent-regression' } },
    ),
    (error) => {
      assert.notEqual(error.message.includes('has not asked for a color value'), true)
      assert.equal(error.code, 'IMAGE_NOT_FOUND')
      return true
    },
  )
})
