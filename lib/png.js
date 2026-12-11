/**
 * Dependency-free PNG decoder.
 *
 * Screenshots are almost always non-interlaced 8-bit PNG, so this module covers
 * the full baseline format (palette, grayscale, RGB, alpha, 16-bit samples, and
 * Adam7 interlacing) and leaves JPEG/WebP/GIF to lib/image.js.
 */

import { inflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Channel count per PNG color type. */
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

/** Adam7 pass layout: x start, y start, x step, y step. */
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
]

/**
 * Whether these bytes start with the PNG signature.
 * @param {Uint8Array} buffer
 * @returns {boolean}
 */
export function isPng(buffer) {
  if (buffer.length < 8) return false
  for (let i = 0; i < 8; i += 1) if (buffer[i] !== SIGNATURE[i]) return false
  return true
}

function readChunks(buffer) {
  const chunks = []
  let offset = 8
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('latin1', offset + 4, offset + 8)
    const start = offset + 8
    const end = start + length
    if (end > buffer.length) break
    chunks.push({ type, data: buffer.subarray(start, end) })
    offset = end + 4
    if (type === 'IEND') break
  }
  return chunks
}

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

/**
 * Reverse the per-row filters of one (sub)image in place.
 * @param {Uint8Array} raw inflated scanlines, filter byte included
 * @param {number} width
 * @param {number} height
 * @param {number} bpp bytes per complete pixel
 * @param {number} stride bytes per row, filter byte excluded
 * @returns {Uint8Array} filtered scanlines without filter bytes
 */
function unfilter(raw, width, height, bpp, stride) {
  const out = new Uint8Array(stride * height)
  let inPos = 0
  let outPos = 0
  for (let y = 0; y < height; y += 1) {
    const filter = raw[inPos]
    inPos += 1
    const row = out.subarray(outPos, outPos + stride)
    const prev = y === 0 ? null : out.subarray(outPos - stride, outPos)
    for (let x = 0; x < stride; x += 1) {
      const value = raw[inPos + x]
      const left = x >= bpp ? row[x - bpp] : 0
      const up = prev === null ? 0 : prev[x]
      const upLeft = prev === null || x < bpp ? 0 : prev[x - bpp]
      switch (filter) {
        case 0: row[x] = value; break
        case 1: row[x] = (value + left) & 0xff; break
        case 2: row[x] = (value + up) & 0xff; break
        case 3: row[x] = (value + ((left + up) >> 1)) & 0xff; break
        case 4: row[x] = (value + paeth(left, up, upLeft)) & 0xff; break
        default: throw new Error(`Unsupported PNG filter type ${filter}`)
      }
    }
    inPos += stride
    outPos += stride
  }
  return out
}

function sampleAt(bytes, index, bitDepth) {
  if (bitDepth === 8) return bytes[index]
  if (bitDepth === 16) return bytes[index * 2]
  return 0
}

function expandBits(row, width, bitDepth) {
  if (bitDepth === 8) return row
  const out = new Uint8Array(width)
  const perByte = 8 / bitDepth
  const mask = (1 << bitDepth) - 1
  for (let x = 0; x < width; x += 1) {
    const byte = row[Math.floor(x / perByte)]
    const shift = 8 - bitDepth * ((x % perByte) + 1)
    out[x] = (byte >> shift) & mask
  }
  return out
}

/**
 * Decode a PNG file into 8-bit RGBA.
 * @param {Buffer|Uint8Array} input
 * @returns {{ width: number, height: number, data: Uint8Array }}
 */
export function decodePng(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input)
  if (!isPng(buffer)) throw new Error('Not a PNG file')
  const chunks = readChunks(buffer)

  let header
  let palette = null
  let transparency = null
  const idat = []
  for (const chunk of chunks) {
    if (chunk.type === 'IHDR') {
      header = {
        width: chunk.data.readUInt32BE(0),
        height: chunk.data.readUInt32BE(4),
        bitDepth: chunk.data[8],
        colorType: chunk.data[9],
        interlace: chunk.data[12],
      }
    } else if (chunk.type === 'PLTE') palette = chunk.data
    else if (chunk.type === 'tRNS') transparency = chunk.data
    else if (chunk.type === 'IDAT') idat.push(chunk.data)
  }
  if (header === undefined) throw new Error('PNG is missing IHDR')
  if (idat.length === 0) throw new Error('PNG is missing IDAT')

  const { width, height, bitDepth, colorType, interlace } = header
  if (width <= 0 || height <= 0) throw new Error('PNG has invalid dimensions')
  const channels = CHANNELS[colorType]
  if (channels === undefined) throw new Error(`Unsupported PNG color type ${colorType}`)
  if (![1, 2, 4, 8, 16].includes(bitDepth)) throw new Error(`Unsupported PNG bit depth ${bitDepth}`)

  const bitsPerPixel = channels * bitDepth
  const bpp = Math.max(1, Math.ceil(bitsPerPixel / 8))
  const raw = inflateSync(Buffer.concat(idat))
  const out = new Uint8Array(width * height * 4)

  const passes = interlace === 1 ? ADAM7 : [[0, 0, 1, 1]]
  let rawOffset = 0
  for (const [startX, startY, stepX, stepY] of passes) {
    const passWidth = Math.ceil((width - startX) / stepX)
    const passHeight = Math.ceil((height - startY) / stepY)
    if (passWidth <= 0 || passHeight <= 0) continue
    const stride = Math.ceil((passWidth * bitsPerPixel) / 8)
    const needed = (stride + 1) * passHeight
    if (rawOffset + needed > raw.length) throw new Error('PNG image data is truncated')
    const plane = unfilter(raw.subarray(rawOffset, rawOffset + needed), passWidth, passHeight, bpp, stride)
    rawOffset += needed

    for (let y = 0; y < passHeight; y += 1) {
      const row = plane.subarray(y * stride, (y + 1) * stride)
      const samples = bitDepth < 8 ? expandBits(row, passWidth * channels, bitDepth) : row
      for (let x = 0; x < passWidth; x += 1) {
        const target = ((startY + y * stepY) * width + (startX + x * stepX)) * 4
        let r = 0
        let g = 0
        let b = 0
        let a = 255
        if (colorType === 3) {
          const index = bitDepth < 8 ? samples[x] : row[x]
          if (palette === null) throw new Error('Palette PNG is missing PLTE')
          const base = index * 3
          r = palette[base]
          g = palette[base + 1]
          b = palette[base + 2]
          if (transparency !== null && index < transparency.length) a = transparency[index]
        } else if (colorType === 0 || colorType === 4) {
          const position = x * channels * (bitDepth / 8)
          const gray = bitDepth < 8
            ? Math.round((samples[x] * 255) / ((1 << bitDepth) - 1))
            : sampleAt(row, position, bitDepth)
          r = gray
          g = gray
          b = gray
          if (colorType === 4) a = sampleAt(row, position + bitDepth / 8, bitDepth)
        } else {
          const pixel = x * channels * (bitDepth / 8)
          const step = bitDepth / 8
          r = sampleAt(row, pixel, bitDepth)
          g = sampleAt(row, pixel + step, bitDepth)
          b = sampleAt(row, pixel + step * 2, bitDepth)
          if (colorType === 6) a = sampleAt(row, pixel + step * 3, bitDepth)
        }
        out[target] = r
        out[target + 1] = g
        out[target + 2] = b
        out[target + 3] = a
      }
    }
  }

  return { width, height, data: out }
}
