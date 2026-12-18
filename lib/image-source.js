/**
 * 把模型传入的图片引用解析成一次确定的本机文件读取。
 *
 * 显式路径只尝试该路径；只有完全省略 image 时才读取最新上传的图片。
 */

import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { latestAttachmentImage, attachmentObjectPath, normalizeAttachmentId } from './attachments.js'
import { ColorPickerError } from './errors.js'

/**
 * @typedef {{ kind: 'path', path: string } | { kind: 'attachmentId', attachmentId: string }} ImageReference
 * @typedef {{ path: string, buffer: Buffer, source: 'path' | 'attachment' | 'attachment-id', modified?: number }} ResolvedImage
 */

/**
 * 校验 image 参数。undefined 表示调用方完全省略了它，才允许使用最新附件。
 * @param {unknown} value
 * @returns {ImageReference | undefined}
 */
export function parseImageReference(value) {
  if (value === undefined) return undefined

  if (typeof value === 'string') {
    if (value.trim() === '') {
      throw new ColorPickerError('INVALID_IMAGE_PATH', 'The explicit image path is empty.')
    }
    // 只判空时 trim；实际文件名保留原样，允许首尾空格等合法路径字符。
    return { kind: 'path', path: value }
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ColorPickerError(
      'INVALID_IMAGE',
      'image must be a path string or an object like {"path":"/path/to/image"}.',
    )
  }

  const record = /** @type {Record<string, unknown>} */ (value)
  const hasPath = Object.hasOwn(record, 'path') && record.path !== undefined
  const hasId = Object.hasOwn(record, 'attachmentId') && record.attachmentId !== undefined
  if (hasPath && hasId) {
    throw new ColorPickerError(
      'AMBIGUOUS_IMAGE_SOURCE',
      'Pass either image.path or image.attachmentId, not both.',
    )
  }

  if (hasPath) {
    if (typeof record.path !== 'string' || record.path.trim() === '') {
      throw new ColorPickerError('INVALID_IMAGE_PATH', 'image.path must be a non-empty string.')
    }
    return { kind: 'path', path: record.path }
  }

  if (hasId) {
    let attachmentId
    try {
      attachmentId = normalizeAttachmentId(record.attachmentId)
    } catch {
      throw new ColorPickerError(
        'INVALID_ATTACHMENT_ID',
        'image.attachmentId must be a 64-character hexadecimal id, optionally prefixed with sha256:.',
      )
    }
    return { kind: 'attachmentId', attachmentId }
  }

  throw new ColorPickerError(
    'INVALID_IMAGE',
    'image object must contain a non-empty path or a valid attachmentId.',
  )
}

/**
 * 把文件系统异常翻译成稳定错误码；绝不在这里查询最新附件。
 * @param {unknown} error
 * @param {string} path
 * @param {string} action
 * @returns {ColorPickerError}
 */
function fileError(error, path, action) {
  const code = error !== null && typeof error === 'object' && 'code' in error ? String(error.code) : undefined
  if (code === 'ENOENT' || code === 'ENOTDIR') {
    return new ColorPickerError(
      'IMAGE_NOT_FOUND',
      `Cannot ${action} image at "${path}": the file does not exist. Explicit image sources never fall back to the latest upload.`,
      { path },
    )
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return new ColorPickerError(
      'IMAGE_UNREADABLE',
      `Cannot ${action} image at "${path}": permission denied. Explicit image sources never fall back to the latest upload.`,
      { path },
    )
  }
  return new ColorPickerError(
    'IMAGE_UNREADABLE',
    `Cannot ${action} image at "${path}"${code === undefined ? '' : ` (${code})`}. Explicit image sources never fall back to the latest upload.`,
    { path },
  )
}

/**
 * 读取一个确定存在的文件，不按扩展名过滤，也不尝试其他路径。
 * @param {string} path
 * @param {'path' | 'attachment' | 'attachment-id'} source
 * @param {number} [knownModified]
 * @returns {Promise<ResolvedImage>}
 */
async function readResolvedFile(path, source, knownModified) {
  let info
  try {
    info = await stat(path)
  } catch (error) {
    throw fileError(error, path, 'stat')
  }
  if (!info.isFile()) {
    throw new ColorPickerError(
      'IMAGE_NOT_FILE',
      `Cannot read image at "${path}": this path is not a regular file. Explicit image sources never fall back to the latest upload.`,
      { path },
    )
  }

  let buffer
  try {
    buffer = await readFile(path)
  } catch (error) {
    throw fileError(error, path, 'read')
  }
  return { path, buffer, source, modified: knownModified ?? info.mtimeMs }
}

/**
 * 解析并只读取请求指定的那一张图。
 * @param {ImageReference | undefined} reference
 * @param {string} cwd
 * @param {{ latest?: { path?: string, attachmentId?: string, modified?: number } }} [session]
 * @returns {Promise<ResolvedImage>}
 */
export async function resolveImage(reference, cwd, session) {
  if (reference?.kind === 'path') {
    const requested = reference.path
    const resolved = isAbsolute(requested) ? resolve(requested) : resolve(cwd, requested)
    return readResolvedFile(resolved, 'path')
  }

  if (reference?.kind === 'attachmentId') {
    let path
    try {
      path = attachmentObjectPath(reference.attachmentId)
    } catch (error) {
      throw new ColorPickerError(
        'INVALID_ATTACHMENT_ID',
        error instanceof Error ? error.message : 'Invalid attachment id.',
      )
    }
    return readResolvedFile(path, 'attachment-id')
  }

  if (session !== undefined) {
    const latest = session.latest
    if (latest === undefined) {
      throw new ColorPickerError(
        'NO_LATEST_IMAGE',
        'No image path was given and no image has been uploaded in this conversation. Pass the screenshot path explicitly, for example "/tmp/shot.png".',
      )
    }
    let path
    if (typeof latest.path === 'string' && latest.path.trim() !== '') path = latest.path
    else if (typeof latest.attachmentId === 'string') path = attachmentObjectPath(normalizeAttachmentId(latest.attachmentId))
    else {
      throw new ColorPickerError('NO_LATEST_IMAGE', 'The latest image in this conversation has no usable path or attachmentId.')
    }
    return readResolvedFile(path, 'attachment', latest.modified)
  }

  const latest = await latestAttachmentImage()
  if (latest === undefined) {
    throw new ColorPickerError(
      'NO_LATEST_IMAGE',
      'No image path was given and the attachment store holds no stored image. Pass the screenshot path, for example "/tmp/shot.png".',
    )
  }
  return readResolvedFile(latest.path, 'attachment', latest.modified)
}
