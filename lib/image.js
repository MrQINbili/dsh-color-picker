/**
 * Decode any screenshot the harness accepts into 8-bit RGBA.
 *
 * PNG is handled in-process with no dependency. JPEG/WebP/GIF need a decoder:
 * the harness ships sharp, so its install path is probed, and macOS adds `sips`
 * as a last resort. Nothing is uploaded and no network access happens.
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
 * Identify a supported raster from its signature.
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

/** Candidate `sharp` entry points, resolved lazily and remembered. */
let sharpLoader

function sharpCandidates() {
  const candidates = []
  const resources = process.resourcesPath
  if (typeof resources === 'string' && resources.length > 0) {
    candidates.push(join(resources, 'app', 'dsh', 'node_modules', 'sharp', 'dist', 'index.mjs'))
    candidates.push(join(resources, 'app', 'node_modules', 'sharp', 'dist', 'index.mjs'))
  }
  if (typeof process.execPath === 'string') {
    // <app>/Contents/MacOS/<binary> → <app>/Contents/Resources/app/dsh/node_modules
    const contents = dirname(dirname(process.execPath))
    candidates.push(join(contents, 'Resources', 'app', 'dsh', 'node_modules', 'sharp', 'dist', 'index.mjs'))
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
 * Decode with the shipped `sharp`.
 * @param {Buffer} buffer
 * @returns {Promise<DecodedImage | null>}
 */
async function decodeWithSharp(buffer) {
  const sharp = await loadSharp()
  if (sharp === null) return null
  const image = sharp(buffer, { animated: false, failOn: 'none' })
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (info.channels !== 4) throw new Error(`Unexpected sharp channel count ${info.channels}`)
  return {
    width: info.width,
    height: info.height,
    data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    format: info.format ?? 'unknown',
    decoder: 'sharp',
  }
}

/**
 * Convert through macOS `sips`, then decode the resulting PNG.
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
    return { ...decoded, format: 'png', decoder: 'sips' }
  } catch {
    return null
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/**
 * Decode one image buffer to RGBA, trying the cheapest decoder first.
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
      if (fallback !== null) return fallback
      throw error
    }
  }
  const sharpResult = await decodeWithSharp(buffer)
  if (sharpResult !== null) return sharpResult
  const sipsResult = await decodeWithSips(buffer)
  if (sipsResult !== null) return sipsResult
  throw new Error(
    `Unsupported image format "${format}". PNG decodes without any dependency; `
    + 'JPEG, WebP, and GIF need the harness image stack or macOS sips.',
  )
}
