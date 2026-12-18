/**
 * 把宿主接受的截图解码成 8 位 RGBA。
 *
 * PNG 在进程内自己解，不依赖任何库；JPEG/WebP/GIF 优先用宿主自带的 sharp
 *（macOS、Windows、Linux 的桌面版都从 app.asar 或 app 目录里带了一份），
 * macOS 上再用系统命令 sips 兜底。全程不上传、不联网。
 */

import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { decodePng, isPng } from './png.js'

const run = promisify(execFile)

/** @typedef {{ width: number, height: number, data: Uint8Array, format: string, decoder: string }} DecodedImage */

/**
 * 按文件签名识别支持的位图格式。
 * @param {Uint8Array} buffer
 * @returns {'png' | 'jpeg' | 'webp' | 'gif' | 'unknown'}
 */
export function sniffFormat(buffer) {
  if (isPng(buffer)) return 'png'
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg'
  const ascii = (offset, text) => {
    if (buffer.length < offset + text.length) return false
    for (let i = 0; i < text.length; i += 1) if (buffer[offset + i] !== text.charCodeAt(i)) return false
    return true
  }
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return 'gif'
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'webp'
  return 'unknown'
}

/** sharp 的候选入口，首次用到时才解析并缓存。 */
let sharpLoader

function sharpCandidates() {
  const bases = []
  const resources = process.resourcesPath
  if (typeof resources === 'string' && resources.length > 0) bases.push(resources)
  if (typeof process.execPath === 'string' && process.execPath.length > 0) {
    const executableDir = dirname(process.execPath)
    // macOS: <应用>/Contents/MacOS/<可执行文件> → <应用>/Contents
    // Windows/Linux: <安装目录>/<可执行文件> → 安装目录，资源在同级的 resources
    bases.push(dirname(executableDir))
    bases.push(executableDir)
  }
  // CLI 版或经由其它入口启动时，从入口脚本往上找 node_modules。
  const entry = process.argv[1]
  if (typeof entry === 'string' && entry.length > 0) {
    let directory = dirname(entry)
    for (let depth = 0; depth < 4; depth += 1) {
      bases.push(directory)
      const parent = dirname(directory)
      if (parent === directory) break
      directory = parent
    }
  }
  const layouts = [
    ['app.asar', 'dsh', 'node_modules'],
    ['app', 'dsh', 'node_modules'],
    ['app', 'node_modules'],
    ['node_modules'],
    ['dsh', 'node_modules'],
    ['resources', 'app.asar', 'dsh', 'node_modules'],
    ['resources', 'app', 'dsh', 'node_modules'],
    ['Resources', 'app.asar', 'dsh', 'node_modules'],
    ['Resources', 'app', 'dsh', 'node_modules'],
  ]
  const candidates = []
  const seen = new Set()
  for (const base of bases) {
    for (const parts of layouts) {
      const candidate = join(base, ...parts, 'sharp', 'dist', 'index.mjs')
      if (seen.has(candidate)) continue
      seen.add(candidate)
      candidates.push(candidate)
    }
  }
  return candidates
}

async function loadSharp() {
  if (sharpLoader !== undefined) return sharpLoader
  sharpLoader = (async () => {
    try {
      const module = await import('sharp')
      return module.default
    } catch {}
    for (const candidate of sharpCandidates()) {
      try {
        const module = await import(pathToFileURL(candidate).href)
        return module.default
      } catch {}
    }
    return null
  })()
  return sharpLoader
}

/**
 * 用宿主自带的 `sharp` 解码。
 * @param {Buffer} buffer
 * @returns {Promise<DecodedImage | null>}
 */
async function decodeWithSharp(buffer) {
  const sharp = await loadSharp()
  if (sharp === null) return null
  const image = sharp(buffer, { animated: false, failOn: 'none' })
  // .rotate() 无参数时按 EXIF Orientation 自动摆正：返回尺寸与像素坐标都以用户看到的图片为准。
  const { data, info } = await image.rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (info.channels !== 4) throw new Error(`Unexpected sharp channel count ${info.channels}`)
  const format = sniffFormat(buffer)
  return {
    width: info.width,
    height: info.height,
    data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    format: format === 'unknown' ? (info.format ?? 'unknown') : format,
    decoder: 'sharp',
  }
}

/**
 * 先经 macOS 的 `sips` 转成 PNG，再走自带的 PNG 解码器。
 * @param {Buffer} buffer
 * @returns {Promise<DecodedImage | null>}
 */
async function decodeWithSips(buffer) {
  if (process.platform !== 'darwin') return null
  const directory = await mkdtemp(join(tmpdir(), 'dsh-color-'))
  try {
    const source = join(directory, 'input.bin')
    const target = join(directory, 'output.png')
    await writeFile(source, buffer)
    await run('sips', ['-s', 'format', 'png', source, '--out', target], { timeout: 20_000 })
    const png = await readFile(target)
    const decoded = decodePng(png)
    const format = sniffFormat(buffer)
    return { ...decoded, format: format === 'unknown' ? 'png' : format, decoder: 'sips' }
  } catch {
    return null
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/**
 * 把一张图解码成 RGBA，先试最省事的方式。
 * @param {Buffer} buffer
 * @returns {Promise<DecodedImage>}
 */
export async function decodeImage(buffer) {
  const format = sniffFormat(buffer)
  if (format === 'png') {
    try {
      const decoded = decodePng(buffer)
      return { ...decoded, format: 'png', decoder: 'builtin' }
    } catch (error) {
      const fallback = await decodeWithSharp(buffer)
      if (fallback !== null) return { ...fallback, format: 'png' }
      throw error
    }
  }
  const sharpResult = await decodeWithSharp(buffer)
  if (sharpResult !== null) return { ...sharpResult, format }
  const sipsResult = await decodeWithSips(buffer)
  if (sipsResult !== null) return { ...sipsResult, format }
  const platformHint = process.platform === 'darwin'
    ? ' the harness image stack or macOS sips'
    : ' the image stack bundled with DeepSeek Harness'
  throw new Error(
    `Unsupported image format "${format}". PNG decodes without any dependency; `
    + `JPEG, WebP, and GIF need${platformHint}.`,
  )
}
