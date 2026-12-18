/**
 * pick_color 宿主工具回归测试。
 *
 * 所有图片和附件仓库都在临时目录生成，不读取真实用户附件，也不改全局状态。
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { toHex } from '../lib/color.js'
import { ColorPickerError } from '../lib/errors.js'
import { apply } from '../index.js'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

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

/** 生成 8 位 RGBA、非交错的 PNG。 */
function makePng(width, height, pixel) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = pixel(x, y)
      const offset = row + 1 + x * 4
      raw[offset] = r
      raw[offset + 1] = g
      raw[offset + 2] = b
      raw[offset + 3] = a
    }
  }
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function createTool(cwd, ensure = async () => cwd) {
  let definition
  let prompt
  let preStepHandler
  apply({
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    on(name, handler) {
      if (name === 'agent/pre-step') preStepHandler = handler
      return () => {}
    },
    get(name) {
      if (name === 'workingDirectory') return { ensure }
      if (name === 'systemPrompt') {
        return { section(value) { prompt = value; return () => {} } }
      }
      return undefined
    },
    tools: {
      register(value) {
        definition = value
        return () => {}
      },
    },
  })
  assert.ok(definition, 'pick_color should register')
  return {
    definition,
    prompt,
    async preStep(userMessages, agentId = 'test-agent') {
      if (typeof preStepHandler !== 'function') throw new Error('pre-step handler was not registered')
      return preStepHandler(
        { agent: { id: agentId }, messages: userMessages, signal: { aborted: false } },
        async () => ({ kind: 'enter', messages: userMessages }),
      )
    },
    call(args, agentId = 'test-agent') {
      return definition.execute(args, { agent: { id: agentId } })
    },
    render(args, value) {
      return definition.output.render(args, value)[0].text
    },
  }
}

async function withStore(run) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-color-picker-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = root
  const store = {
    root,
    async add(buffer, nearSeconds) {
      const id = sha256(buffer)
      const path = join(root, 'attachments', 'v1', 'objects', id.slice(0, 2), id)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, buffer)
      if (nearSeconds !== undefined) await utimes(path, nearSeconds, nearSeconds)
      return { id, path, buffer, sha256: id }
    },
  }
  try {
    await run(store)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    await rm(root, { recursive: true, force: true })
  }
}

const lightBlue = (width = 128, height = 190) =>
  makePng(width, height, () => [192, 235, 254, 255])

test('parameters 使用合法 JSON Schema，image 同时接受字符串和 {path}', () => {
  const { definition, prompt, render } = createTool(process.cwd())
  const parameters = definition.parameters
  assert.equal(parameters.type, 'object')
  assert.equal(parameters.properties.image.oneOf[0].type, 'string')
  assert.equal(parameters.properties.image.oneOf[1].properties.path.type, 'string')
  assert.ok(definition.description.includes('never falls back'))
  assert.ok(definition.description.includes('complete Markdown table'))
  assert.ok(definition.description.includes('HEX, RGB, and HSL'))
  assert.ok(definition.description.includes('屋顶上那本书'))
  assert.ok(definition.description.includes('location description'))
  assert.ok(definition.description.includes('anchor'))
  assert.ok(parameters.properties.points.items.properties.location.description.includes('屋顶上那本书'))
  assert.ok(parameters.properties.region.properties.location.description.includes('屋顶上那本书'))
  assert.ok(parameters.properties.location.description.includes('屋顶上那本书'))
  assert.equal(parameters.properties.location.type, 'string')
  assert.equal(parameters.properties.points.items.properties.location.type, 'string')
  assert.equal(parameters.properties.region.properties.location.type, 'string')
  assert.deepEqual(definition.output.schema.properties.report, { type: 'array' })
  assert.deepEqual(definition.output.schema.properties.location, { type: 'string' })
  assert.ok(prompt.text.includes('never falls back'))
  assert.ok(prompt.text.includes('five columns'))
  assert.ok(prompt.text.includes('屋顶上那本书的颜色是红色'))
  assert.ok(prompt.text.includes('屋顶上那本书'))
  assert.ok(prompt.text.includes('烟囱旁那棵树'))
  assert.ok(prompt.text.includes('位置描述 | 颜色名称 | HEX | RGB | HSL'))
  assert.ok(prompt.text.includes('location description'))
  assert.ok(prompt.text.includes('Markdown'))
  assert.deepEqual(
    definition.output.schema.properties.image.properties.resolved_path,
    { type: 'string' },
  )
  assert.deepEqual(definition.output.schema.properties.image.properties.sha256, { type: 'string' })
  const text = render({}, {
    image: { path: '/tmp/a', resolved_path: '/tmp/a', sha256: 'abc', width: 1, height: 1, format: 'png', source: 'path' },
    mode: 'region',
    region: {
      x: 0, y: 0, width: 1, height: 1,
      location: '屋顶',
      meanName: '浅天蓝', meanNameEn: 'light sky blue', mean: '#C0EBFE',
      medianName: '浅天蓝', medianNameEn: 'light sky blue', median: '#C0EBFE',
      rgb: 'rgb(192, 235, 254)', hsl: 'hsl(198.4, 96.9%, 87.5%)',
      medianRgb: 'rgb(192, 235, 254)', medianHsl: 'hsl(198.4, 96.9%, 87.5%)',
      spread: 0, samples: 1,
    },
  })
  assert.match(text, /Image 1×1 PNG \(explicit path\)/)
  assert.match(text, /SHA-256 abc/)
  assert.ok(text.includes('| Location description | Color name | HEX | RGB | HSL |'))
  assert.ok(text.includes('| 屋顶 · 均值 | 浅天蓝 (light sky blue) | #C0EBFE | rgb(192, 235, 254) | hsl(198.4, 96.9%, 87.5%) |'))
  assert.ok(text.includes('| 屋顶 · 中位数 | 浅天蓝 (light sky blue) | #C0EBFE | rgb(192, 235, 254) | hsl(198.4, 96.9%, 87.5%) |'))
})

test('模型看到的颜色结果用五列 Markdown 表格，坐标为内部附注且不进入表格', () => {
  const { render } = createTool(process.cwd())
  const value = {
    image: { path: '/tmp/palette', width: 100, height: 20, format: 'webp', source: 'path', sha256: 'abc' },
    mode: 'point',
    points: [{
      x: 112, y: 130,
      location: '屋顶',
      colorName: '深海军蓝', colorNameEn: 'deep navy',
      hex: '#292D3E', rgb: 'rgb(41, 45, 62)', hsl: 'hsl(228.6, 20.4%, 20.2%)',
    }],
    region: {
      x: 0, y: 0, width: 100, height: 20,
      location: '屋顶',
      meanName: '浅青蓝', meanNameEn: 'light cyan', mean: '#B8DEE1',
      medianName: '亮青蓝', medianNameEn: 'vivid cyan', median: '#05AED5',
      rgb: 'rgb(184, 222, 225)', hsl: 'hsl(184.4, 40.6%, 80.2%)',
      medianRgb: 'rgb(5, 174, 213)', medianHsl: 'hsl(191.3, 95.4%, 42.7%)',
      spread: 10, samples: 2000,
    },
    palette: [{
      location: '屋顶',
      colorName: '亮橙色', colorNameEn: 'vivid orange', hex: '#FF6800',
      rgb: 'rgb(255, 104, 0)', hsl: 'hsl(24.5, 100%, 50%)', share: 0.25, pixels: 500,
    }],
    grid: {
      columns: 2, rows: 1, cellWidth: 50, cellHeight: 20,
      matrix: [['#F0B334', '#FFFFFF']],
      names: [['金黄色', '白色']],
      namesEn: [['golden yellow', 'white']],
    },
  }
  const text = render({}, value)
  const lines = text.split('\n')
  const header = '| Location description | Color name | HEX | RGB | HSL |'
  assert.equal(lines.filter(line => line === header).length, 1)
  const sample = '| 屋顶 | 深海军蓝 (deep navy) | #292D3E | rgb(41, 45, 62) | hsl(228.6, 20.4%, 20.2%) |'
  const sampleIndex = lines.indexOf(sample)
  assert.ok(sampleIndex > 0)
  const coordsIndex = lines.findIndex(line => line.startsWith('Sample coordinates'))
  assert.ok(coordsIndex > sampleIndex)
  assert.match(lines[coordsIndex], /1=\(112, 130\)/)
  assert.equal(sample.includes('112'), false)
  assert.ok(lines.includes('| 屋顶 · 均值 | 浅青蓝 (light cyan) | #B8DEE1 | rgb(184, 222, 225) | hsl(184.4, 40.6%, 80.2%) |'))
  assert.ok(lines.includes('| 屋顶 · 中位数 | 亮青蓝 (vivid cyan) | #05AED5 | rgb(5, 174, 213) | hsl(191.3, 95.4%, 42.7%) |'))
  assert.ok(lines.includes('| 屋顶 | 亮橙色 (vivid orange) | #FF6800 | rgb(255, 104, 0) | hsl(24.5, 100%, 50%) |'))
  assert.match(text, /Palette share: 1=25\.0%/)
  assert.match(text, /#F0B334\(金黄色\) #FFFFFF\(白色\)/)
})

test('房屋示意图按可见部位标注：屋顶、烟囱、外墙、门各自带完整颜色行', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-color-house-'))
  const path = join(root, 'house.png')
  const pixel = (x, y) => {
    if (x === 6 && y <= 1) return [128, 128, 128, 255] // 烟囱
    if (y < 3) return [255, 0, 0, 255] // 红色屋顶
    if (x >= 3 && x <= 4 && y >= 4) return [139, 90, 43, 255] // 棕色门
    return [192, 235, 254, 255] // 浅天蓝外墙
  }
  try {
    await writeFile(path, makePng(8, 8, pixel))
    const { call, render, definition, prompt } = createTool(process.cwd())
    const result = await call({
      image: path,
      points: [
        { x: 1, y: 1, location: '屋顶' },
        { x: 6, y: 0, location: '烟囱' },
        { x: 0, y: 6, location: '外墙' },
        { x: 3, y: 4, location: '门' },
      ],
    })
    assert.deepEqual(result.points.map(point => point.location), ['屋顶', '烟囱', '外墙', '门'])
    assert.deepEqual(result.report[0], {
      kind: 'point',
      location: '屋顶',
      colorName: '红色',
      colorNameEn: 'red',
      hex: '#FF0000',
      rgb: 'rgb(255, 0, 0)',
      hsl: 'hsl(0, 100%, 50%)',
    })
    assert.equal(result.report[1].location, '烟囱')
    assert.equal(result.report[1].colorName, '灰色')
    assert.equal(result.report[1].hex, '#808080')
    assert.equal(result.report[2].location, '外墙')
    assert.equal(result.report[2].colorName, '浅天蓝')
    assert.equal(result.report[2].hex, '#C0EBFE')
    assert.equal(result.report[3].location, '门')
    assert.equal(result.report[3].colorName, '棕色')
    assert.equal(result.report[3].hex, '#8B5A2B')

    const text = render({}, result)
    assert.ok(text.includes('| Location description | Color name | HEX | RGB | HSL |'))
    assert.ok(text.includes('| 屋顶 | 红色 (red) | #FF0000 | rgb(255, 0, 0) | hsl(0, 100%, 50%) |'))
    assert.ok(text.includes('| 烟囱 | 灰色 (gray) | #808080 | rgb(128, 128, 128) |'))
    assert.ok(text.includes('| 外墙 | 浅天蓝 (light sky blue) | #C0EBFE | rgb(192, 235, 254) |'))
    assert.ok(text.includes('| 门 | 棕色 (brown) | #8B5A2B | rgb(139, 90, 43) |'))
    const tableLines = text.split('\n').filter(line => line.startsWith('|'))
    assert.ok(tableLines.every(line => !line.includes('(1, 1)') && !line.includes('(6, 0)')))
    assert.ok(text.includes('Sample coordinates (internal only; omit from user report'))
    assert.ok(definition.description.includes('屋顶'))
    assert.ok(prompt.text.includes('烟囱旁那棵树'))
    assert.ok(prompt.text.includes('屋檐下那只风铃'))
    assert.equal(definition.presentCall({ mode: 'point', points: [{ x: 1, y: 1, location: '屋顶' }] }).title, 'Pick color (point) · 屋顶')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('屋顶上的小书用“屋顶上那本书”完整指代，类似关系短语原样进入表格与调用卡片', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-color-relation-'))
  const path = join(root, 'house-with-book.png')
  const pixel = (x, y) => {
    if (x === 1 && y === 1) return [255, 0, 0, 255] // 屋顶上那本书：红色
    if (y < 2) return [0, 0, 255, 255] // 蓝色屋顶
    return [192, 235, 254, 255] // 浅天蓝外墙
  }
  try {
    await writeFile(path, makePng(4, 4, pixel))
    const { call, render, definition, prompt } = createTool(process.cwd())
    const result = await call({
      image: path,
      points: [
        { x: 1, y: 1, location: '屋顶上那本书' },
        { x: 0, y: 0, location: '屋顶' },
        { x: 2, y: 2, location: '烟囱旁那棵树' },
      ],
    })
    assert.deepEqual(result.points.map(point => point.location), ['屋顶上那本书', '屋顶', '烟囱旁那棵树'])
    assert.deepEqual(result.report[0], {
      kind: 'point',
      location: '屋顶上那本书',
      colorName: '红色',
      colorNameEn: 'red',
      hex: '#FF0000',
      rgb: 'rgb(255, 0, 0)',
      hsl: 'hsl(0, 100%, 50%)',
    })
    const text = render({}, result)
    assert.ok(text.includes('| Location description | Color name | HEX | RGB | HSL |'))
    assert.ok(text.includes('| 屋顶上那本书 | 红色 (red) | #FF0000 | rgb(255, 0, 0) | hsl(0, 100%, 50%) |'))
    assert.ok(text.includes('| 屋顶 | 蓝色 (blue) | #0000FF | rgb(0, 0, 255) | hsl(240, 100%, 50%) |'))
    assert.ok(text.includes('| 烟囱旁那棵树 | 浅天蓝 (light sky blue) | #C0EBFE |'))
    assert.equal(definition.presentCall({ mode: 'point', points: [{ x: 1, y: 1, location: '屋顶上那本书' }] }).title, 'Pick color (point) · 屋顶上那本书')
    assert.ok(prompt.text.includes('屋顶上那本书的颜色是红色'))
    assert.ok(prompt.text.includes('the book on the roof'))
    assert.ok(definition.description.includes('anchor'))
    assert.ok(definition.description.includes('屋顶上那本书'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('区域均值、中位数和主色共用位置描述，整图主色可标为整栋房子', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-color-house-region-'))
  const path = join(root, 'house.png')
  const pixel = (x, y) => {
    if (x === 6 && y <= 1) return [128, 128, 128, 255]
    if (y < 3) return [255, 0, 0, 255]
    if (x >= 3 && x <= 4 && y >= 4) return [139, 90, 43, 255]
    return [192, 235, 254, 255]
  }
  try {
    await writeFile(path, makePng(8, 8, pixel))
    const { call, render } = createTool(process.cwd())
    const regionResult = await call({
      image: path,
      mode: 'region',
      region: { x: 0, y: 0, width: 3, height: 3, location: '屋顶' },
      count: 1,
    })
    assert.equal(regionResult.region.location, '屋顶')
    assert.ok(regionResult.palette.every(entry => entry.location === '屋顶'))
    const meanRow = regionResult.report.find(row => row.kind === 'region-mean')
    const medianRow = regionResult.report.find(row => row.kind === 'region-median')
    assert.equal(meanRow.location, '屋顶 · 均值')
    assert.equal(meanRow.colorName, '红色')
    assert.equal(meanRow.hex, '#FF0000')
    assert.equal(medianRow.location, '屋顶 · 中位数')
    assert.equal(medianRow.hex, '#FF0000')
    assert.ok(regionResult.report.filter(row => row.kind === 'palette').every(row => row.location === '屋顶'))
    const regionText = render({}, regionResult)
    assert.ok(regionText.includes('| 屋顶 · 均值 | 红色 (red) | #FF0000 | rgb(255, 0, 0) | hsl(0, 100%, 50%) |'))
    assert.ok(regionText.includes('| 屋顶 · 中位数 | 红色 (red) | #FF0000 | rgb(255, 0, 0) | hsl(0, 100%, 50%) |'))

    const paletteResult = await call({ image: path, mode: 'palette', location: '整栋房子', count: 4 })
    assert.equal(paletteResult.location, '整栋房子')
    assert.ok(paletteResult.palette.length > 1)
    assert.ok(paletteResult.palette.every(entry => entry.location === '整栋房子'))
    const paletteRows = paletteResult.report.filter(row => row.kind === 'palette')
    assert.ok(paletteRows.length > 1)
    assert.ok(paletteRows.every(row => row.location === '整栋房子'))
    assert.ok(paletteResult.report.filter(row => row.kind === 'region-mean').every(row => row.location === '整栋房子 · 均值'))
    assert.ok(paletteResult.report.filter(row => row.kind === 'region-median').every(row => row.location === '整栋房子 · 中位数'))
    assert.ok(render({}, paletteResult).includes('| 整栋房子 |'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('未提供位置描述时使用自然回退名，位置里的竖线和换行不会破坏表格', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-color-house-fallback-'))
  const path = join(root, 'house.png')
  try {
    await writeFile(path, makePng(4, 4, () => [255, 0, 0, 255]))
    const { call, render } = createTool(process.cwd())
    const fallback = await call({ image: path, points: [{ x: 1, y: 1 }] })
    assert.equal(fallback.points[0].location, '取色点 1')
    assert.equal(fallback.report[0].location, '取色点 1')
    assert.ok(render({}, fallback).includes('| 取色点 1 | 红色 (red) | #FF0000 |'))

    const escaped = await call({
      image: path,
      points: [{ x: 1, y: 1 }],
      location: '屋顶 | 东侧\n斜梁',
    })
    assert.equal(escaped.points[0].location, '屋顶 | 东侧 斜梁')
    assert.equal(escaped.report[0].location, '屋顶 | 东侧 斜梁')
    const text = render({}, escaped)
    const row = text.split('\n').find(line => line.includes('#FF0000'))
    assert.equal(row, '| 屋顶 \\| 东侧 斜梁 | 红色 (red) | #FF0000 | rgb(255, 0, 0) | hsl(0, 100%, 50%) |')
    assert.equal(row.match(/(?<!\\)\|/g).length, 6)

    await assert.rejects(
      () => call({ image: path, points: [{ x: 1, y: 1, location: 42 }] }),
      /location must be a string/,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('连续上传两张图后，较早图片的显式路径（字符串或对象）仍读取较早那张', async () => {
  await withStore(async (store) => {
    const early = await store.add(lightBlue(), 1_700_000_000)
    const late = await store.add(makePng(12, 7, () => [255, 0, 0, 255]), 1_800_000_000)
    const tool = createTool(process.cwd())

    for (const args of [
      { image: { path: early.path }, region: { x: 0, y: 0, width: 128, height: 190 } },
      { image: early.path, region: { x: 0, y: 0, width: 128, height: 190 } },
    ]) {
      const result = await tool.call(args)
      assert.equal(result.image.path, early.path)
      assert.equal(result.image.resolved_path, early.path)
      assert.equal(result.image.sha256, early.sha256)
      assert.equal(result.image.width, 128)
      assert.equal(result.image.height, 190)
      assert.equal(result.image.format, 'png')
      assert.equal(result.image.source, 'path')
      assert.equal(result.region.mean, '#C0EBFE')
      assert.equal(result.region.meanName, '浅天蓝')
      assert.equal(result.region.meanNameEn, 'light sky blue')
      assert.equal(result.region.medianName, '浅天蓝')
      assert.equal(result.region.rgb, 'rgb(192, 235, 254)')
      assert.equal(result.region.hsl, 'hsl(198.4, 96.9%, 87.5%)')
      assert.equal(result.region.medianRgb, 'rgb(192, 235, 254)')
      assert.equal(result.region.medianHsl, 'hsl(198.4, 96.9%, 87.5%)')
      assert.equal(result.region.samples, 128 * 190)
      assert.notEqual(result.image.path, late.path)
    }

    const latest = await tool.call({ mode: 'palette' })
    assert.equal(latest.image.path, late.path)
    assert.equal(latest.image.width, 12)
    assert.equal(latest.image.source, 'attachment')
    assert.equal(latest.palette[0].colorName, '红色')
    assert.equal(latest.palette[0].colorNameEn, 'red')
    assert.equal(latest.palette[0].rgb, 'rgb(255, 0, 0)')
    assert.equal(latest.palette[0].hsl, 'hsl(0, 100%, 50%)')
  })
})

test('无扩展名的规范化 PNG 路径与相对路径都能按文件头读取，附件 id 也可显式定位', async () => {
  await withStore(async (store) => {
    const image = await store.add(lightBlue())
    assert.equal(basename(image.path).includes('.'), false)
    const tool = createTool(process.cwd())

    const result = await tool.call({
      image: { path: image.path },
      mode: 'region',
      region: { x: 0, y: 0, width: 128, height: 190 },
    })
    assert.equal(result.image.resolved_path, image.path)
    assert.equal(result.image.sha256, image.sha256)
    assert.equal(result.image.width, 128)
    assert.equal(result.image.height, 190)
    assert.equal(result.image.format, 'png')
    assert.equal(result.region.mean, '#C0EBFE')
    assert.equal(result.region.rgb, 'rgb(192, 235, 254)')
    assert.equal(result.region.median, '#C0EBFE')
    const rendered = tool.render({}, result)
    assert.match(rendered, /Image 128×190 PNG \(explicit path\)/)
    assert.match(rendered, new RegExp(image.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    assert.match(rendered, new RegExp('SHA-256 ' + image.sha256))

    for (const attachmentId of [image.id, `sha256:${image.id}`]) {
      const byId = await tool.call({
        image: { attachmentId },
        region: { x: 0, y: 0, width: 128, height: 190 },
      })
      assert.equal(byId.image.path, image.path)
      assert.equal(byId.image.source, 'attachment-id')
      assert.equal(byId.image.sha256, image.sha256)
      assert.equal(byId.region.mean, '#C0EBFE')
    }

    const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-cwd-'))
    try {
      const gradient = makePng(3, 2, (x, y) => [x * 100, y * 200, 40, 255])
      await writeFile(join(workspace, 'relative.png'), gradient)
      const relativeTool = createTool(workspace)
      const point = await relativeTool.call({
        image: { path: 'relative.png' },
        points: [{ x: 2, y: 1 }],
      })
      assert.equal(point.image.resolved_path, join(workspace, 'relative.png'))
      assert.equal(point.image.sha256, sha256(gradient))
      assert.equal(point.points[0].hex, toHex({ r: 200, g: 200, b: 40 }))
      assert.deepEqual([point.points[0].x, point.points[0].y], [2, 1])
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })
})

test('同一张图的 1x 与 2x 附件路径、尺寸、SHA 和像素互不混淆', async () => {
  await withStore(async (store) => {
    const onePixels = [[255, 0, 0], [0, 255, 0], [255, 255, 255], [0, 0, 255]]
    const onePng = makePng(2, 2, (x, y) => [...onePixels[y * 2 + x], 255])
    const twoPng = makePng(4, 4, (x, y) => [...onePixels[Math.floor(y / 2) * 2 + Math.floor(x / 2)], 255])
    const one = await store.add(onePng, 1_700_000_000)
    const two = await store.add(twoPng, 1_800_000_000)
    assert.notEqual(one.sha256, two.sha256)
    const tool = createTool(process.cwd())

    const readOne = async () => {
      const result = await tool.call({ image: { path: one.path }, points: [{ x: 1, y: 0 }] })
      assert.equal(result.image.resolved_path, one.path)
      assert.equal(result.image.sha256, one.sha256)
      assert.equal(result.image.width, 2)
      assert.equal(result.image.height, 2)
      assert.equal(result.points[0].hex, '#00FF00')
      return result.image
    }
    const readTwo = async () => {
      const result = await tool.call({ image: { path: two.path }, points: [{ x: 1, y: 0 }] })
      assert.equal(result.image.resolved_path, two.path)
      assert.equal(result.image.sha256, two.sha256)
      assert.equal(result.image.width, 4)
      assert.equal(result.image.height, 4)
      assert.equal(result.points[0].hex, '#FF0000')
      return result.image
    }

    await readOne()
    await readTwo()
    await readOne()
  })
})

test('显式路径不存在、不可读或不是图片时返回结构化错误，绝不回退最新附件', async () => {
  await withStore(async (store) => {
    const latest = await store.add(makePng(12, 7, () => [255, 0, 0, 255]), 1_800_000_000)
    const tool = createTool(process.cwd())
    const missing = join(store.root, 'definitely-missing')
    const notImage = join(store.root, 'not-image.png')
    await writeFile(notImage, 'plain text, not an image')
    const corrupt = join(store.root, 'corrupt.png')
    await writeFile(corrupt, Buffer.concat([PNG_SIGNATURE, Buffer.from('broken')]))

    const expectError = async (args, code) => {
      await assert.rejects(
        () => tool.call(args),
        (error) => {
          assert.ok(error instanceof ColorPickerError)
          assert.equal(error.code, code)
          assert.equal(error.name, 'ColorPickerError')
          const parsed = JSON.parse(error.message)
          assert.equal(parsed.error, code)
          assert.equal(typeof parsed.message, 'string')
          assert.equal(error.message.includes(latest.path), false)
          return true
        },
      )
    }

    await expectError({ image: { path: missing }, points: [{ x: 0, y: 0 }] }, 'IMAGE_NOT_FOUND')
    await expectError({ image: missing, points: [{ x: 0, y: 0 }] }, 'IMAGE_NOT_FOUND')
    await expectError({ image: { path: store.root } }, 'IMAGE_NOT_FILE')
    await expectError({ image: { path: notImage } }, 'UNSUPPORTED_IMAGE_FORMAT')
    await expectError({ image: { path: corrupt } }, 'INVALID_IMAGE')
    await expectError({ image: '' }, 'INVALID_IMAGE_PATH')
    await expectError({ image: { path: '' } }, 'INVALID_IMAGE_PATH')
    await expectError({ image: null }, 'INVALID_IMAGE')
    await expectError({ image: {} }, 'INVALID_IMAGE')
    await expectError({ image: { path: missing, attachmentId: latest.id } }, 'AMBIGUOUS_IMAGE_SOURCE')
    await expectError({ image: { attachmentId: 'not-an-id' } }, 'INVALID_ATTACHMENT_ID')
    await expectError({ image: { attachmentId: `sha256:${'../'.repeat(20)}` } }, 'INVALID_ATTACHMENT_ID')
    await expectError({ image: { attachmentId: '0'.repeat(64) } }, 'IMAGE_NOT_FOUND')

    const explicitMissing = await tool.call({ image: { path: missing }, points: [{ x: 0, y: 0 }] }).catch((error) => error)
    assert.equal(JSON.parse(explicitMissing.message).path, missing)
  })
})

test('渐变图多点采样与相对坐标结果稳定可复现', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-gradient-'))
  try {
    const png = makePng(5, 3, (x, y) => [x * 50, y * 100, (x + y) * 30, 255])
    const path = join(workspace, 'gradient.png')
    await writeFile(path, png)
    const tool = createTool(workspace)
    const args = {
      image: { path },
      points: [{ x: 0, y: 0 }, { x: 2, y: 1 }, { x: 4, y: 2 }],
    }
    const first = await tool.call(args)
    const expected = [
      toHex({ r: 0, g: 0, b: 0 }),
      toHex({ r: 100, g: 100, b: 90 }),
      toHex({ r: 200, g: 200, b: 180 }),
    ]
    assert.deepEqual(first.points.map((point) => point.hex), expected)
    assert.deepEqual(first.points.map((point) => [point.x, point.y]), [[0, 0], [2, 1], [4, 2]])
    assert.equal(first.image.sha256, sha256(png))
    for (let run = 0; run < 4; run += 1) {
      const again = await tool.call(args)
      assert.deepEqual(again.points, first.points)
      assert.equal(again.image.sha256, first.image.sha256)
      assert.equal(again.image.resolved_path, path)
    }
    const relative = await tool.call({
      image: path,
      coords: 'relative',
      points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }],
    })
    assert.deepEqual(relative.points.map((point) => point.hex), expected)
    assert.deepEqual(relative.points.map((point) => [point.x, point.y]), [[0, 0], [2, 1], [4, 2]])
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test('显式路径优先于最新附件，每次解析都重新扫描、没有 mtime 缓存导致的旧图错配', async () => {
  await withStore(async (store) => {
    const a = await store.add(makePng(3, 3, () => [10, 20, 30, 255]), 1_700_000_000)
    const b = await store.add(makePng(4, 4, () => [40, 50, 60, 255]), 1_750_000_000)
    const tool = createTool(process.cwd())

    let latest = await tool.call({ points: [{ x: 0, y: 0 }] })
    assert.equal(latest.image.path, b.path)
    await utimes(a.path, 1_900_000_000, 1_900_000_000)
    latest = await tool.call({ points: [{ x: 0, y: 0 }] })
    assert.equal(latest.image.path, a.path)
    assert.equal(latest.image.sha256, a.sha256)
    assert.equal(latest.image.width, 3)

    let explicit = await tool.call({ image: { path: b.path }, points: [{ x: 0, y: 0 }] })
    assert.equal(explicit.image.path, b.path)
    assert.equal(explicit.image.sha256, b.sha256)
    assert.equal(explicit.image.width, 4)
    assert.equal(explicit.points[0].hex, '#28323C')

    const c = await store.add(makePng(5, 5, () => [70, 80, 90, 255]), 2_100_000_000)
    latest = await tool.call({ points: [{ x: 0, y: 0 }] })
    assert.equal(latest.image.path, c.path)
    explicit = await tool.call({ image: { path: b.path }, points: [{ x: 0, y: 0 }] })
    assert.equal(explicit.image.path, b.path)
    assert.equal(explicit.image.width, 4)
    assert.equal(explicit.image.sha256, b.sha256)
  })
})


test('全透明区域明确报错而不伪报黑色，透明网格单元标为无颜色，主色保留半透明 alpha', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-alpha-'))
  try {
    const transparent = join(workspace, 'transparent.png')
    await writeFile(transparent, makePng(4, 4, () => [10, 20, 30, 0]))
    const tool = createTool(workspace)
    await assert.rejects(
      () => tool.call({ image: transparent, mode: 'region', region: { x: 0, y: 0, width: 2, height: 2 } }),
      (error) => {
        assert.ok(error instanceof ColorPickerError)
        assert.equal(error.code, 'NO_VISIBLE_PIXELS')
        assert.equal(JSON.parse(error.message).error, 'NO_VISIBLE_PIXELS')
        return true
      },
    )
    await assert.rejects(
      () => tool.call({ image: transparent, mode: 'palette', count: 3 }),
      (error) => error instanceof ColorPickerError && error.code === 'NO_VISIBLE_PIXELS',
    )
    const grid = await tool.call({ image: transparent, mode: 'grid', columns: 2, rows: 2 })
    assert.deepEqual(grid.grid.matrix, [['------', '------'], ['------', '------']])
    assert.deepEqual(grid.grid.names, [['无', '无'], ['无', '无']])
    assert.deepEqual(grid.grid.namesEn, [['none', 'none'], ['none', 'none']])
    assert.deepEqual(grid.report, [])

    const point = await tool.call({ image: transparent, points: [{ x: 0, y: 0 }] })
    assert.equal(point.points[0].hex, '#0A141E')
    assert.equal(point.points[0].hexA, '#0A141E00')
    assert.equal(point.points[0].alpha, 0)
    assert.equal(point.points[0].rgb, 'rgba(10, 20, 30, 0.000)')

    const translucent = join(workspace, 'translucent.png')
    await writeFile(translucent, makePng(2, 1, x => x === 0 ? [255, 0, 0, 0] : [0, 255, 0, 128]))
    const palette = await tool.call({ image: translucent, mode: 'palette', count: 2 })
    assert.equal(palette.palette.length, 1)
    assert.equal(palette.palette[0].hex, '#00FF00')
    assert.equal(palette.palette[0].hexA, '#00FF0080')
    assert.equal(palette.palette[0].alpha, 128)
    assert.equal(palette.palette[0].rgb, 'rgba(0, 255, 0, 0.502)')
    assert.equal(palette.region.meanHexA, '#00FF0080')
    assert.equal(palette.region.meanAlpha, 128)
    assert.equal(palette.region.medianHexA, '#00FF0080')
    assert.equal(palette.region.medianAlpha, 128)
    assert.equal(palette.region.visibleRatio, 0.5)
    assert.equal(palette.region.opaqueRatio, 0)
    assert.equal(palette.region.fullyOpaqueSamples, 0)
    assert.match(palette.region.note, /Semi-transparent pixels are included and retain their alpha/)
    const meanReport = palette.report.find(row => row.kind === 'region-mean')
    assert.equal(meanReport.hexA, '#00FF0080')
    assert.equal(meanReport.alpha, 128)
    const rendered = tool.render({}, palette)
    assert.ok(rendered.includes('#00FF00 / #00FF0080'))
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})


test('非法 mode、points、region、coords 不会被静默当成其他模式', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-args-'))
  try {
    const file = join(workspace, 'red.png')
    await writeFile(file, makePng(2, 2, () => [255, 0, 0, 255]))
    const { call } = createTool(workspace)
    await assert.rejects(() => call({ image: file, mode: 'bogus' }), /mode must be one of/)
    await assert.rejects(() => call({ image: file, mode: null }), /mode must be one of/)
    await assert.rejects(() => call({ image: file, points: 'not-an-array' }), /points must be an array/)
    await assert.rejects(() => call({ image: file, points: { x: 0, y: 0 } }), /points must be an array/)
    await assert.rejects(() => call({ image: file, region: null }), /region must be an object/)
    await assert.rejects(() => call({ image: file, region: 'bad' }), /region must be an object/)
    await assert.rejects(() => call({ image: file, region: [0, 0, 1, 1] }), /region must be an object/)
    await assert.rejects(() => call({ image: file, points: [{ x: 0, y: 0 }], coords: 'percent' }), /coords must be/)
    await assert.rejects(() => call({ image: file, mode: 'point' }), /Point mode needs at least one/)
    await assert.rejects(() => call({ image: file, mode: 'region' }), /Region mode needs a region/)
    await assert.rejects(() => call({ image: file, region: { x: 0, y: 0, width: 0, height: 2 } }), /non-zero width and height/)
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})


test('省略 image 按当前会话最新上传选图，不跨会话串图，重传旧图时间刷新', async () => {
  await withStore(async (store) => {
    const red = await store.add(makePng(2, 2, () => [255, 0, 0, 255]), 1_700_000_000)
    const blue = await store.add(makePng(2, 2, () => [0, 0, 255, 255]), 1_800_000_000)
    const tool = createTool(process.cwd())
    const userImage = (id, image) => [{
      id,
      role: 'user',
      source: { kind: 'user' },
      content: [{
        type: 'image',
        attachment: { attachmentId: `sha256:${image.id}`, mediaType: 'image/png', width: 2, height: 2, bytes: image.buffer.length },
      }],
    }]
    const userText = [{ id: 'text-only', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'hello' }] }]

    await tool.preStep(userImage('msg-a1', red), 'session-a')
    const fromA = await tool.call({ points: [{ x: 0, y: 0 }] }, 'session-a')
    assert.equal(fromA.image.path, red.path)
    assert.equal(fromA.points[0].hex, '#FF0000')

    await tool.preStep(userImage('msg-b1', blue), 'session-b')
    const fromB = await tool.call({ points: [{ x: 0, y: 0 }] }, 'session-b')
    assert.equal(fromB.image.path, blue.path)
    assert.equal(fromB.points[0].hex, '#0000FF')

    // A 会话仍应选 A，而不是全局 mtime 更新的 B。
    const againA = await tool.call({ points: [{ x: 0, y: 0 }] }, 'session-a')
    assert.equal(againA.image.path, red.path)

    // 新会话只说文字、没有上传图片：不能借用别的会话的最新图片。
    await tool.preStep(userText, 'session-text-only')
    await assert.rejects(
      () => tool.call({ mode: 'palette' }, 'session-text-only'),
      (error) => error instanceof ColorPickerError && error.code === 'NO_LATEST_IMAGE',
    )

    // 重传同一内容对象命中同一存储路径；会话内上传时间应刷新，而不是旧文件 mtime。
    await tool.preStep(userImage('msg-a2', red), 'session-a')
    const reuploaded = await tool.call({ points: [{ x: 0, y: 0 }] }, 'session-a')
    assert.equal(reuploaded.image.path, red.path)
    assert.match(reuploaded.image.age, /^\d+s ago$/)
  })
})

test('网格覆盖最右像素、相对区域边界互补不重叠、越界点坐标明确报错', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-coords-'))
  try {
    const horizontal = join(workspace, 'horizontal.png')
    await writeFile(horizontal, makePng(10, 1, x => x === 9 ? [0, 0, 255, 255] : [255, 0, 0, 255]))
    const tool = createTool(workspace)
    const grid = await tool.call({ image: horizontal, mode: 'grid', columns: 3, rows: 1 })
    assert.deepEqual(grid.grid.columnEdges, [0, 3, 6, 10])
    assert.deepEqual(grid.grid.rowEdges, [0, 1])
    assert.deepEqual(grid.grid.matrix[0].slice(0, 2), ['#FF0000', '#FF0000'])
    assert.notEqual(grid.grid.matrix[0][2], '#FF0000', '最右像素必须被最后一格采样到')
    assert.equal(toHex({ r: Math.round((255 * 3 + 0) / 4), g: 0, b: Math.round(255 / 4) }), grid.grid.matrix[0][2])

    const vertical = join(workspace, 'vertical.png')
    await writeFile(vertical, makePng(1, 10, (_x, y) => y === 9 ? [0, 0, 255, 255] : [255, 0, 0, 255]))
    const vgrid = await tool.call({ image: vertical, mode: 'grid', columns: 1, rows: 3 })
    assert.deepEqual(vgrid.grid.rowEdges, [0, 3, 6, 10])
    assert.notEqual(vgrid.grid.matrix[2][0], '#FF0000', '最下像素必须被最后一格采样到')

    const five = join(workspace, 'five.png')
    await writeFile(five, makePng(5, 1, x => [x * 50, 0, 0, 255]))
    const left = await tool.call({ image: five, mode: 'region', coords: 'relative', region: { x: 0, y: 0, width: 0.5, height: 1 } })
    const right = await tool.call({ image: five, mode: 'region', coords: 'relative', region: { x: 0.5, y: 0, width: 0.5, height: 1 } })
    assert.deepEqual([left.region.x, left.region.width], [0, 3])
    assert.deepEqual([right.region.x, right.region.width], [3, 2])
    assert.equal(left.region.x + left.region.width, right.region.x)
    assert.equal(right.region.x + right.region.width, 5)

    const bw = join(workspace, 'bw.png')
    await writeFile(bw, makePng(2, 1, x => x === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
    const median = await tool.call({ image: bw, mode: 'region', region: { x: 0, y: 0, width: 2, height: 1 } })
    assert.equal(median.region.median, '#808080', '偶数样本中位数取中间两值平均')
    assert.equal(median.region.medianRgb, 'rgb(128, 128, 128)')

    const two = join(workspace, 'two.png')
    await writeFile(two, makePng(2, 1, x => x === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255]))
    for (const badPoint of [{ x: 2, y: 0 }, { x: -5, y: 0 }, { x: 1.6, y: 0 }, { x: 0, y: 1 }]) {
      await assert.rejects(() => tool.call({ image: two, points: [badPoint] }), /outside image bounds/)
    }
    await assert.rejects(
      () => tool.call({ image: two, coords: 'relative', points: [{ x: 1.5, y: 0 }] }),
      /relative coordinates must be between 0 and 1/,
    )
    const valid = await tool.call({ image: two, points: [{ x: 1, y: 0 }] })
    assert.equal(valid.points[0].hex, '#0000FF')
    const edgeRelative = await tool.call({ image: two, coords: 'relative', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] })
    assert.deepEqual(edgeRelative.points.map(point => point.hex), ['#FF0000', '#0000FF'])
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test('显式路径保留首尾空格，可读取包含空格的真实文件名', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-spaces-'))
  try {
    const name = ' leading and trailing .png '
    await writeFile(join(workspace, name), makePng(1, 1, () => [0, 128, 0, 255]))
    const tool = createTool(workspace)
    const byString = await tool.call({ image: name, points: [{ x: 0, y: 0 }] })
    assert.equal(byString.image.resolved_path, join(workspace, name))
    assert.equal(byString.points[0].hex, '#008000')
    const byObject = await tool.call({ image: { path: name }, points: [{ x: 0, y: 0 }] })
    assert.equal(byObject.image.resolved_path, join(workspace, name))
    await assert.rejects(() => tool.call({ image: '   ' }), (error) => error.code === 'INVALID_IMAGE_PATH')
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test('真实附件样本：无扩展名 128×190 PNG、SHA-256 与整图均值 #C0EBFE', async (t) => {
  const sample = '/Users/mrqin/.dsh/attachments/v1/objects/1e/1e8719d47ae932fcc1061bd7ef89d33325d53f9cda086e851175153f8b101c48'
  let expected
  try {
    expected = await readFile(sample)
  } catch {
    t.skip('本机没有该真实附件样本')
    return
  }
  const tool = createTool(process.cwd())
  const result = await tool.call({
    image: { path: sample },
    region: { x: 0, y: 0, width: 128, height: 190 },
  })
  assert.equal(result.image.resolved_path, sample)
  assert.equal(result.image.sha256, sha256(expected))
  assert.equal(result.image.width, 128)
  assert.equal(result.image.height, 190)
  assert.equal(result.image.format, 'png')
  assert.equal(result.region.mean, '#C0EBFE')
  assert.equal(result.region.rgb, 'rgb(192, 235, 254)')
})


test('palette 指定 region 但未提供 location 时，主色与报告统一使用「选区」', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-palette-region-'))
  try {
    const file = join(workspace, 'red-blue.png')
    await writeFile(file, makePng(4, 4, x => x < 2 ? [255, 0, 0, 255] : [0, 0, 255, 255]))
    const tool = createTool(workspace)
    const result = await tool.call({
      image: file,
      mode: 'palette',
      region: { x: 0, y: 0, width: 2, height: 4 },
      count: 1,
    })
    assert.equal(result.region.location, '选区')
    assert.ok(result.palette.every(entry => entry.location === '选区'))
    assert.ok(result.report.filter(row => row.kind === 'palette').every(row => row.location === '选区'))
    assert.ok(tool.render({}, result).includes('| 选区 |'))
    assert.equal(
      tool.definition.presentCall({ mode: 'palette', region: { x: 0, y: 0, width: 1, height: 1, location: '屋顶' } }).title,
      'Pick color (palette) · 屋顶',
    )
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test('绝对路径不依赖工作目录服务；相对路径解析失败返回 WORKSPACE_UNAVAILABLE', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dsh-color-cwd-'))
  try {
    const file = join(workspace, 'red.png')
    await writeFile(file, makePng(2, 2, () => [255, 0, 0, 255]))
    const tool = createTool(workspace, async () => { throw new Error('workspace offline') })
    const absolute = await tool.call({ image: file, points: [{ x: 0, y: 0 }] })
    assert.equal(absolute.points[0].hex, '#FF0000')
    await assert.rejects(
      () => tool.call({ image: 'red.png', points: [{ x: 0, y: 0 }] }),
      (error) => error.code === 'WORKSPACE_UNAVAILABLE',
    )
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})
