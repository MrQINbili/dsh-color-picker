/**
 * 近似颜色名称映射测试：固定色卡名称、三原色、透明通道与稳定性。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { colorName } from '../lib/color-name.js'

function rgb(hex) {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  }
}

test('真实色卡的十个色块与白色背景对应到稳定、通俗的近似名称', () => {
  const cases = [
    ['#292D3E', '深海军蓝', 'deep navy'],
    ['#D6D2C3', '暖米灰', 'warm beige gray'],
    ['#999B9F', '中灰', 'medium gray'],
    ['#F0B334', '金黄色', 'golden yellow'],
    ['#FF6800', '亮橙色', 'vivid orange'],
    ['#B8DEE1', '浅青蓝', 'light cyan'],
    ['#696259', '深灰褐', 'dark taupe'],
    ['#D9D9D7', '浅灰', 'light gray'],
    ['#05AED5', '亮青蓝', 'vivid cyan'],
    ['#88764A', '橄榄棕', 'olive brown'],
    ['#FFFFFF', '白色', 'white'],
  ]
  for (const [hex, zh, en] of cases) {
    assert.deepEqual(colorName(rgb(hex)), { zh, en }, hex)
  }
})

test('基础颜色用日常名称，邻近色落到合理色系', () => {
  assert.equal(colorName({ r: 255, g: 0, b: 0 }).zh, '红色')
  assert.equal(colorName({ r: 0, g: 0, b: 255 }).zh, '蓝色')
  assert.equal(colorName({ r: 0, g: 128, b: 0 }).zh, '绿色')
  assert.equal(colorName({ r: 255, g: 255, b: 0 }).zh, '黄色')
  assert.equal(colorName({ r: 255, g: 165, b: 0 }).zh, '橙色')
  assert.equal(colorName({ r: 128, g: 0, b: 128 }).zh, '紫色')
  assert.equal(colorName({ r: 0, g: 0, b: 0 }).zh, '黑色')
  assert.equal(colorName({ r: 254, g: 2, b: 2 }).zh, '红色')
  assert.equal(colorName({ r: 1, g: 1, b: 254 }).zh, '蓝色')
  assert.equal(colorName({ r: 254, g: 254, b: 254 }).zh, '白色')
})

test('近似名称忽略 alpha，可重复且支持越界通道钳制', () => {
  const opaque = colorName({ r: 5, g: 174, b: 213, a: 255 })
  const translucent = colorName({ r: 5, g: 174, b: 213, a: 32 })
  assert.deepEqual(opaque, translucent)
  assert.deepEqual(colorName({ r: 999, g: 0, b: -50 }), colorName({ r: 255, g: 0, b: 0 }))
  for (let run = 0; run < 5; run += 1) assert.deepEqual(colorName(rgb('#B8DEE1')), { zh: '浅青蓝', en: 'light cyan' })
})
