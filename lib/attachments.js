/**
 * Locate screenshots that already live in the harness attachment store.
 *
 * A user pastes a screenshot into the chat, then asks about one region of it.
 * The model has no attachment id for that image, so the newest stored object is
 * the useful default; every other call passes an explicit path.
 */

import { readdir, stat } from 'node:fs/promises'
import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Root of the local attachment object store.
 * @returns {string}
 */
function storeRoot() {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'attachments', 'v1', 'objects')
}

/**
 * Whether these bytes are one of the raster formats the harness accepts.
 * @param {Uint8Array} head
 * @returns {boolean}
 */
function looksLikeImage(head) {
  if (head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return true
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return true
  if (head.length >= 12) {
    const ascii = (offset, text) => {
      for (let i = 0; i < text.length; i += 1) if (head[offset + i] !== text.charCodeAt(i)) return false
      return true
    }
    if (ascii(0, 'GIF8')) return true
    if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return true
  }
  return false
}

/**
 * Read the first bytes of one stored object.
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
 * Newest stored image, skipping non-image attachments.
 * @param {number} [limit]
 * @returns {Promise<{ path: string, modified: number, size: number } | undefined>}
 */
export async function latestAttachmentImage(limit = 40) {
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
  files.sort((a, b) => b.modified - a.modified)
  for (const candidate of files.slice(0, limit)) {
    try {
      if (looksLikeImage(await readHead(candidate.path))) return candidate
    } catch {}
  }
  return undefined
}

/**
 * Human-readable age for a stored object.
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
