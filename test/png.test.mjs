/**
 * PNG 解码器回归测试：覆盖 16 位多像素、tRNS 透明色键、Adam7 隔行与损坏输入。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { decodePng } from '../lib/png.js'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}
function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const name = Buffer.from(type, 'ascii')
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])), 0)
  return Buffer.concat([length, name, data, checksum])
}
function makePng({ width, height, bitDepth, colorType, scanlines, extra = [], interlace = 0 }) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = bitDepth
  ihdr[9] = colorType
  ihdr[12] = interlace
  const parts = [SIGNATURE, chunk('IHDR', ihdr), ...extra.map(([type, data]) => chunk(type, data))]
  if (scanlines !== undefined) parts.push(chunk('IDAT', deflateSync(scanlines)))
  parts.push(chunk('IEND', Buffer.alloc(0)))
  return Buffer.concat(parts)
}
function bytes(...values) { return Uint8Array.from(values) }

test('16 位 PNG 的灰度、灰度+Alpha、RGB、RGBA 按正确字节偏移降为 8 位', () => {
  const gray = decodePng(makePng({
    width: 2, height: 1, bitDepth: 16, colorType: 0,
    scanlines: Buffer.from([0, 0xab, 0xcd, 0x12, 0x34]),
  }))
  assert.deepEqual([...gray.data], [0xab, 0xab, 0xab, 255, 0x12, 0x12, 0x12, 255])

  const grayAlpha = decodePng(makePng({
    width: 2, height: 1, bitDepth: 16, colorType: 4,
    scanlines: Buffer.from([0, 0xab, 0xcd, 0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc]),
  }))
  assert.deepEqual([...grayAlpha.data], [0xab, 0xab, 0xab, 0x12, 0x56, 0x56, 0x56, 0x9a])

  const rgb = decodePng(makePng({
    width: 2, height: 1, bitDepth: 16, colorType: 2,
    scanlines: Buffer.from([0, 0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0, 0x11, 0x22, 0x33, 0x44]),
  }))
  assert.deepEqual([...rgb.data], [0x12, 0x56, 0x9a, 255, 0xde, 0x11, 0x33, 255])

  const rgba = decodePng(makePng({
    width: 2, height: 1, bitDepth: 16, colorType: 6,
    scanlines: Buffer.from([
      0, 0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0,
      0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    ]),
  }))
  assert.deepEqual([...rgba.data], [0x12, 0x56, 0x9a, 0xde, 0x01, 0x03, 0x05, 0x07])
})

test('tRNS 透明色键支持 8/16 位灰度与真彩色，不把非匹配颜色误判为透明', () => {
  const rgbRed = decodePng(makePng({
    width: 1, height: 1, bitDepth: 8, colorType: 2,
    scanlines: Buffer.from([0, 0xff, 0, 0]),
    extra: [['tRNS', Buffer.from([0x00, 0xff, 0x00, 0x00, 0x00, 0x00])]],
  }))
  assert.deepEqual([...rgbRed.data], [255, 0, 0, 0])

  const rgbOther = decodePng(makePng({
    width: 1, height: 1, bitDepth: 8, colorType: 2,
    scanlines: Buffer.from([0, 0xfe, 0, 0]),
    extra: [['tRNS', Buffer.from([0x00, 0xff, 0x00, 0x00, 0x00, 0x00])]],
  }))
  assert.deepEqual([...rgbOther.data], [254, 0, 0, 255])

  const rgb16 = decodePng(makePng({
    width: 1, height: 1, bitDepth: 16, colorType: 2,
    scanlines: Buffer.from([0, 0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc]),
    extra: [['tRNS', Buffer.from([0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc])]],
  }))
  assert.deepEqual([...rgb16.data], [0x12, 0x56, 0x9a, 0])

  const gray = decodePng(makePng({
    width: 2, height: 1, bitDepth: 8, colorType: 0,
    scanlines: Buffer.from([0, 0x7f, 0x80]),
    extra: [['tRNS', Buffer.from([0x00, 0x7f])]],
  }))
  assert.deepEqual([...gray.data], [0x7f, 0x7f, 0x7f, 0, 0x80, 0x80, 0x80, 255])

  const gray4 = decodePng(makePng({
    width: 2, height: 1, bitDepth: 4, colorType: 0,
    scanlines: Buffer.from([0, 0x7a]),
    extra: [['tRNS', Buffer.from([0x00, 0x07])]],
  }))
  assert.deepEqual([...gray4.data], [0x77, 0x77, 0x77, 0, 0xaa, 0xaa, 0xaa, 255])
})

test('Adam7 交错 RGBA 8 位所有像素解码位置正确', () => {
  const width = 9
  const height = 7
  const pixels = []
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) pixels.push([x * 20, y * 30, (x + y) * 7, 255 - x])
  }
  const passes = [
    [0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
    [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2],
  ]
  const parts = []
  for (const [startX, startY, stepX, stepY] of passes) {
    const passWidth = Math.ceil((width - startX) / stepX)
    const passHeight = Math.ceil((height - startY) / stepY)
    if (passWidth <= 0 || passHeight <= 0) continue
    for (let py = 0; py < passHeight; py += 1) {
      parts.push(0)
      for (let px = 0; px < passWidth; px += 1) {
        const x = startX + px * stepX
        const y = startY + py * stepY
        parts.push(...pixels[y * width + x])
      }
    }
  }
  const decoded = decodePng(makePng({
    width, height, bitDepth: 8, colorType: 6, interlace: 1,
    scanlines: Buffer.from(parts),
  }))
  assert.equal(decoded.width, width)
  assert.equal(decoded.height, height)
  const expected = pixels.flat()
  assert.deepEqual([...decoded.data], expected)
})

test('非法颜色类型位深组合、缺失调色板或越界索引会被拒绝', () => {
  assert.throws(() => decodePng(makePng({
    width: 1, height: 1, bitDepth: 16, colorType: 3,
    scanlines: Buffer.from([0, 0]), extra: [['PLTE', Buffer.from([1, 2, 3])]],
  })), /bit depth 16 for color type 3/)
  assert.throws(() => decodePng(makePng({
    width: 1, height: 1, bitDepth: 4, colorType: 2,
    scanlines: Buffer.from([0, 0]),
  })), /bit depth 4 for color type 2/)
  assert.throws(() => decodePng(makePng({
    width: 1, height: 1, bitDepth: 8, colorType: 3,
    scanlines: Buffer.from([0, 1]), extra: [['PLTE', Buffer.from([1, 2, 3])]],
  })), /palette index is out of range/)
  assert.throws(() => decodePng(makePng({
    width: 1, height: 1, bitDepth: 8, colorType: 3,
    scanlines: Buffer.from([0, 0]),
  })), /missing PLTE/)
  assert.throws(() => decodePng(makePng({
    width: 1, height: 1, bitDepth: 8, colorType: 6,
  })), /missing IDAT/)
})

test('损坏 CRC 与超出像素上限的 PNG 被拒绝', () => {
  const valid = makePng({
    width: 1, height: 1, bitDepth: 8, colorType: 6,
    scanlines: Buffer.from([0, 1, 2, 3, 255]),
  })
  const idat = valid.indexOf(Buffer.from('IDAT'))
  assert.ok(idat > 0)
  const length = valid.readUInt32BE(idat - 4)
  const badCrc = Buffer.from(valid)
  badCrc[idat + 4 + length] ^= 0x01
  assert.throws(() => decodePng(badCrc), /invalid CRC/)

  const truncated = Buffer.from(valid.subarray(0, valid.length - 8))
  assert.throws(() => decodePng(truncated), /truncated|missing/)
  assert.throws(() => decodePng(makePng({
    width: 20_000, height: 6_000, bitDepth: 8, colorType: 6,
    scanlines: Buffer.from([0]),
  })), /supported limit/)
})
