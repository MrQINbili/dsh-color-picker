/**
 * 把本轮用户消息里的图片附件元数据整理成一条本地可审计的上下文消息。
 *
 * DSH 的 ImageBlock 已经携带校验过的附件引用；这里只补充模型调用
 * pick_color 时可直接复制的路径、尺寸、MIME 与 SHA-256，不读取或上传图片。
 */

import { randomUUID } from 'node:crypto'
import { attachmentObjectPath, normalizeAttachmentId } from './attachments.js'

export const ATTACHMENT_CONTEXT_KIND = 'color-picker'

/**
 * 只接受用户自己发出的消息，不把运行时快照、技能目录或工具图片当成附件。
 * @param {any} message
 * @returns {boolean}
 */
export function isUserAuthoredMessage(message) {
  if (message === null || typeof message !== 'object' || message.role !== 'user') return false
  const kind = message.source?.kind
  return kind === undefined || kind === 'user'
}

/**
 * 读取本机附件服务给出的存储路径；服务缺失时退回 DSH 规范化对象路径。
 * @param {any} ref
 * @param {string} hex
 * @param {any} attachments
 * @returns {string | undefined}
 */
function resolveStoredPath(ref, hex, attachments) {
  try {
    const path = attachments?.imageHostPath?.(ref)
    if (typeof path === 'string' && path.trim() !== '') return path
  } catch {}
  try {
    return attachmentObjectPath(hex)
  } catch {
    return undefined
  }
}

/**
 * 从用户消息的 ImageBlock 中提取去重后的元数据条目。
 * @param {readonly any[]} messages
 * @param {{ attachments?: any }} [options]
 * @returns {Record<string, unknown>[]}
 */
export function describeAttachedImages(messages, options = {}) {
  if (!Array.isArray(messages)) return []
  const seen = new Set()
  const entries = []
  for (const message of messages) {
    if (!isUserAuthoredMessage(message) || !Array.isArray(message.content)) continue
    for (const block of message.content) {
      if (block === null || typeof block !== 'object' || block.type !== 'image') continue
      const ref = block.attachment
      if (ref === null || typeof ref !== 'object') continue
      let hex
      try {
        hex = normalizeAttachmentId(ref.attachmentId)
      } catch {
        continue
      }
      if (seen.has(hex)) continue
      const width = Number(ref.width)
      const height = Number(ref.height)
      const bytes = Number(ref.bytes)
      if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(bytes)) continue
      if (typeof ref.mediaType !== 'string' || ref.mediaType === '') continue
      seen.add(hex)
      const path = resolveStoredPath(ref, hex, options.attachments)
      const entry = {
        ...(typeof ref.name === 'string' && ref.name !== '' ? { name: ref.name } : {}),
        attachmentId: `sha256:${hex}`,
        sha256: hex,
        ...(path === undefined ? {} : { path }),
        width,
        height,
        mediaType: ref.mediaType,
        bytes,
        ...(ref.originalDimensions !== undefined ? { originalDimensions: ref.originalDimensions } : {}),
      }
      entries.push(entry)
    }
  }
  return entries
}

/**
 * 构造一条可进入 Session 日志的 user 角色上下文消息。
 * @param {readonly any[]} messages
 * @param {{ attachments?: any }} [options]
 * @returns {{ id: string, role: 'user', content: { type: 'text', text: string }[], source: Record<string, unknown> } | undefined}
 */
export function createAttachmentContextMessage(messages, options = {}) {
  const entries = describeAttachedImages(messages, options)
  if (entries.length === 0) return undefined
  const plural = entries.length === 1 ? 'attachment' : 'attachments'
  const text = [
    '[color-picker] Authoritative image metadata from a user message in this conversation (from DSH durable attachment references):',
    'When calling pick_color for one of these images, pass its exact `path` or `attachmentId` from the JSON entries below. If this notice comes from an earlier turn, treat it as historical and use the image from the current user message. Never guess, shorten, add or remove an extension, or silently substitute the latest upload. Use `attachmentId` when `path` is absent.',
    'These values describe the stored normalized image that pick_color reads. If `originalDimensions` is present, it describes the source before DSH normalization.',
    ...entries.map(entry => JSON.stringify(entry)),
    'After the call, verify resolved_path, width, height, format, and sha256 against the intended entry. If they differ or the tool reports an error, treat the call as failed and do not report its colors.',
  ].join('\n')
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: ATTACHMENT_CONTEXT_KIND,
      form: 'notice',
      summary: `image metadata: ${entries.length} ${plural}`,
    },
  }
}

/**
 * 把元数据通知放在本轮输入之后、运行时 snapshot 之前。
 * @param {any} decision
 * @param {any} message
 * @returns {any}
 */
export function insertContextBeforeSnapshots(decision, message) {
  if (decision?.kind !== 'enter' || !Array.isArray(decision.messages)) return decision
  const snapshotIndex = decision.messages.findIndex((entry) => entry?.source?.form === 'snapshot')
  const at = snapshotIndex === -1 ? decision.messages.length : snapshotIndex
  return {
    ...decision,
    messages: [
      ...decision.messages.slice(0, at),
      message,
      ...decision.messages.slice(at),
    ],
  }
}
