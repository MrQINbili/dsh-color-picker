/**
 * 颜色统计算法回归：主色 alpha 必须按各自桶内均值计算。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { dominantColors, regionStats, transparencyNote } from '../lib/color.js'

test('主色透明度按每个桶自身像素平均，不受其他桶累加影响', () => {
  const width = 10
  const height = 10
  const data = new Uint8Array(width * height * 4)
  for (let index = 0; index < 100; index += 1) {
    const offset = index * 4
    if (index < 60) {
      data[offset] = 8
      data[offset + 3] = 255
    } else if (index < 90) {
      data[offset] = 100
      data[offset + 3] = 128
    } else {
      data[offset + 3] = 0
    }
  }
  const result = dominantColors(data, width, height, { x: 0, y: 0, width, height }, { count: 4 })
  assert.equal(result.length, 2)
  assert.deepEqual(result.map(entry => entry.color), [
    { r: 8, g: 0, b: 0, a: 255 },
    { r: 100, g: 0, b: 0, a: 128 },
  ])
  for (const entry of result) assert.ok(entry.color.a >= 0 && entry.color.a <= 255)
  assert.deepEqual(result.map(entry => entry.pixels), [60, 30])
})

test('区域统计排除全透明像素但保留可见半透明像素的 alpha', () => {
  const data = Uint8Array.from([
    255, 0, 0, 0,
    0, 255, 0, 128,
  ])
  const stats = regionStats(data, 2, 1, { x: 0, y: 0, width: 2, height: 1 })
  assert.equal(stats.samples, 1)
  assert.deepEqual(stats.mean, { r: 0, g: 255, b: 0, a: 128 })
  assert.equal(stats.median.a, 128)
  assert.equal(stats.opaqueRatio, 0, 'opaqueRatio 只统计完全不透明像素')
  assert.equal(stats.visibleRatio, 0.5, 'visibleRatio 统计所有非全透明像素')
  assert.equal(stats.fullyOpaqueSamples, 0)
  assert.equal(stats.min.a, 128)
  assert.equal(stats.max.a, 128)
})

test('近色主色桶的票数并入已有簇，份额与像素数不丢失', () => {
  const width = 10
  const height = 10
  const data = new Uint8Array(width * height * 4)
  for (let index = 0; index < 100; index += 1) {
    const offset = index * 4
    if (index < 60) data[offset] = 8
    data[offset + 3] = 255
  }
  const result = dominantColors(data, width, height, { x: 0, y: 0, width, height }, { count: 2 })
  assert.equal(result.length, 1)
  assert.equal(result[0].pixels, 100)
  assert.equal(result[0].share, 1)
  assert.equal(result[0].color.r, 5)
  assert.equal(result[0].hex, '#050000')
})

test('区域偶数样本中位数取中间两值平均，透明度说明区分全透明与半透明', () => {
  const bw = regionStats(Uint8Array.from([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1, { x: 0, y: 0, width: 2, height: 1 })
  assert.equal(bw.median.r, 128)
  assert.equal(bw.median.a, 255)
  const semi = regionStats(Uint8Array.from([255, 0, 0, 128, 0, 0, 255, 0]), 2, 1, { x: 0, y: 0, width: 2, height: 1 })
  assert.equal(semi.opaqueRatio, 0)
  assert.equal(semi.visibleRatio, 0.5)
  const note = transparencyNote(semi.opaqueRatio, semi.visibleRatio)
  assert.match(note, /0% of the sampled pixels are fully opaque/)
  assert.match(note, /Fully transparent pixels are excluded/)
  assert.match(note, /Semi-transparent pixels are included and retain their alpha/)
  assert.equal(transparencyNote(1, 1), undefined)
})
