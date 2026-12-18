/**
 * 在宿主的附件仓库里找已经存下来的截图。
 *
 * 用户把截图贴进对话，再问其中某一块的颜色。模型拿不到那张图的附件 id，
 * 所以「最新的一个图片对象」就是最合理的默认值；其余情况都走显式路径。
 */

import { readdir, stat } from 'node:fs/promises'
import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * 本地附件对象仓库的根目录。
 * @returns {string}
 */
function storeRoot() {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'attachments', 'v1', 'objects')
}

/**
 * 把 DSH 的附件 id（可带 sha256: 前缀）规范成 64 位小写十六进制。
 * @param {string} id
 * @returns {string}
 */
export function normalizeAttachmentId(id) {
  if (typeof id !== 'string') {
    throw new Error('Attachment id must be a 64-character hexadecimal string, optionally prefixed with sha256:.')
  }
  let normalized = id.trim().toLowerCase()
  if (normalized.startsWith('sha256:')) normalized = normalized.slice('sha256:'.length)
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    throw new Error('Attachment id must be a 64-character hexadecimal string, optionally prefixed with sha256:.')
  }
  return normalized
}

/**
 * 按附件 id 定位规范化对象路径。先校验十六进制摘要，避免路径穿越。
 * @param {string} id
 * @returns {string}
 */
export function attachmentObjectPath(id) {
  const normalized = normalizeAttachmentId(id)
  return join(storeRoot(), normalized.slice(0, 2), normalized)
}

/**
 * 这几个字节是否属于宿主支持的一种位图格式。
 * @param {Uint8Array} head
 * @returns {boolean}
 */
function looksLikeImage(head) {
  const ascii = (offset, text) => {
    if (head.length < offset + text.length) return false
    for (let i = 0; i < text.length; i += 1) if (head[offset + i] !== text.charCodeAt(i)) return false
    return true
  }
  // 与 lib/image.js 的 sniffFormat 保持同样严格的文件签名，避免把伪头部当成图片。
  if (head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
    && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a) return true
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return true
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return true
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return true
  return false
}

/**
 * 读取一个存储对象开头的几个字节。
 * @param {string} path
 * @returns {Promise<Uint8Array>}
 */
async function readHead(path) {
  const handle = await open(path, 'r')
  try {
    const buffer = Buffer.alloc(16)
    const { bytesRead } = await handle.read(buffer, 0, 16, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

/**
 * 最新的一个图片对象，非图片的附件会跳过。
 * @param {number} [limit]
 * @returns {Promise<{ path: string, modified: number, size: number } | undefined>}
 */
export async function latestAttachmentImage(limit = Number.POSITIVE_INFINITY) {
  const root = storeRoot()
  let shards
  try {
    shards = await readdir(root, { withFileTypes: true })
  } catch {
    return undefined
  }
  const files = []
  for (const shard of shards) {
    if (!shard.isDirectory()) continue
    let entries
    try {
      entries = await readdir(join(root, shard.name), { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const path = join(root, shard.name, entry.name)
      try {
        const info = await stat(path)
        files.push({ path, modified: info.mtimeMs, size: info.size })
      } catch {}
    }
  }
  files.sort((a, b) => b.modified - a.modified || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  for (const candidate of files.slice(0, limit)) {
    try {
      if (looksLikeImage(await readHead(candidate.path))) return candidate
    } catch {}
  }
  return undefined
}

/**
 * 把时间戳说成人话，比如「12 秒前」。
 * @param {number} modified
 * @returns {string}
 */
export function describeAge(modified) {
  const seconds = Math.max(0, Math.round((Date.now() - modified) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`
  if (seconds < 86_400) return `${Math.round(seconds / 3600)}h ago`
  return `${Math.round(seconds / 86_400)}d ago`
}
