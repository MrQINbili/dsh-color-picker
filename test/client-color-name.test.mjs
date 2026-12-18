/**
 * 原版取色面板只在选中颜色旁增加近似色名；不得改变布局、样式或交互。
 * 用最小 React 渲染器在 Node 里展开 Panel -> Side，核对真实显示的色名。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { colorName } from '../lib/color-name.js'

const clientFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js')

function loadClient(language) {
  let factory
  let hookStates = []
  let hookCursor = 0
  const Fragment = 'Fragment'
  const React = {
    Fragment,
    createElement(type, props, ...children) {
      const own = { ...(props ?? {}) }
      if (children.length === 1) own.children = children[0]
      else if (children.length > 1) own.children = children
      return { type, props: own }
    },
    useState(initial) {
      const index = hookCursor++
      if (!(index in hookStates)) hookStates[index] = typeof initial === 'function' ? initial() : initial
      return [hookStates[index], (next) => {
        hookStates[index] = typeof next === 'function' ? next(hookStates[index]) : next
      }]
    },
    useEffect() {},
    useRef(initial) {
      const index = hookCursor++
      if (!(index in hookStates)) hookStates[index] = { current: initial }
      return hookStates[index]
    },
    useCallback: (fn) => fn,
  }
  const sandbox = {
    console, setTimeout, clearTimeout, URL, Error, Math, Number, String, Array, Object, JSON, RegExp, parseInt, isFinite,
    window: {
      addEventListener() {}, removeEventListener() {},
      setTimeout, clearTimeout,
      __ModuleLoader__: { load: (mod) => { factory = mod.factory } },
    },
    document: {
      createElement: () => ({ setAttribute() {}, textContent: '', remove() {}, getBoundingClientRect: () => ({}) }),
      head: { appendChild() {} },
      addEventListener() {}, removeEventListener() {},
    },
    navigator: { language, clipboard: { writeText: async () => {} } },
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(fs.readFileSync(clientFile, 'utf8'), sandbox, { filename: 'client.js' })
  const mod = factory((name) => {
    if (name === 'react') return React
    throw new Error('unexpected require: ' + name)
  })
  const components = new Map()
  mod.apply({
    effect: (cb) => { cb(); return () => {} },
    slots: {
      inject: (_key, cb) => { cb(); return () => {} },
      register: (options, component) => { components.set(options.id, component); return () => {} },
    },
  })
  const shared = sandbox.window.__dshColorPickerShared
  assert.ok(shared?.store, 'shared store should be initialized')
  shared.store.open = true
  shared.store.image = null
  shared.store.hover = null
  shared.store.dragging = false
  shared.store.error = null
  shared.store.message = null
  shared.store.palette = []
  shared.store.menu = null
  shared.store.collapsed = false

  function renderNode(node) {
    if (node === null || node === undefined || typeof node === 'boolean') return []
    if (Array.isArray(node)) return node.flatMap(renderNode)
    if (typeof node !== 'object') return [node]
    if (node.type === Fragment) return renderNode(node.props.children)
    if (typeof node.type === 'function') {
      const parentStates = hookStates
      const parentCursor = hookCursor
      hookStates = []
      hookCursor = 0
      let output
      try {
        output = renderNode(node.type(node.props ?? {}))
      } finally {
        hookStates = parentStates
        hookCursor = parentCursor
      }
      return output
    }
    return [{ type: node.type, props: node.props ?? {}, children: renderNode(node.props?.children) }]
  }
  function renderPanel() {
    hookStates = []
    hookCursor = 0
    return renderNode({ type: components.get('color-picker-panel'), props: {} })
  }
  return { shared, renderPanel, components }
}

function descendants(nodes) {
  const out = []
  for (const node of nodes) {
    if (node === null || typeof node !== 'object') continue
    out.push(node)
    out.push(...descendants(node.children ?? []))
  }
  return out
}

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node && typeof node === 'object') return textOf(node.children ?? [])
  return ''
}

function displayedHexName(rendered) {
  const node = descendants(rendered).find(item => item.props?.className === 'dshcp-hex')
  assert.ok(node, '原始面板的 HEX 展示区应存在')
  return textOf(node.children)
}

test('面板只在原 HEX 旁追加近似色名，与宿主算法一致', () => {
  const { shared, renderPanel } = loadClient('zh-CN')
  const samples = [
    { r: 41, g: 45, b: 62 },
    { r: 214, g: 210, b: 195 },
    { r: 153, g: 155, b: 159 },
    { r: 240, g: 179, b: 52 },
    { r: 255, g: 104, b: 0 },
    { r: 184, g: 222, b: 225 },
    { r: 105, g: 98, b: 89 },
    { r: 217, g: 217, b: 215 },
    { r: 5, g: 174, b: 213 },
    { r: 136, g: 118, b: 74 },
    { r: 255, g: 0, b: 0 },
    { r: 0, g: 0, b: 255 },
    { r: 255, g: 255, b: 255 },
  ]
  for (let value = 0; value < 24; value += 1) {
    samples.push({
      r: (value * 73 + 11) % 256,
      g: (value * 151 + 23) % 256,
      b: (value * 199 + 67) % 256,
    })
  }
  for (const sample of samples) {
    shared.store.locked = { kind: 'point', x: 0, y: 0, color: { ...sample, a: 255 } }
    const shown = displayedHexName(renderPanel())
    const hex = '#' + [sample.r, sample.g, sample.b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()
    assert.equal(shown, hex + colorName(sample).zh, JSON.stringify(sample))
  }
})

test('英文环境显示英文近似色名', () => {
  const { shared, renderPanel } = loadClient('en-US')
  shared.store.locked = { kind: 'point', x: 0, y: 0, color: { r: 5, g: 174, b: 213, a: 255 } }
  assert.equal(displayedHexName(renderPanel()), '#05AED5vivid cyan')
})

test('原版面板尺寸、样式与交互结构保持不变，没有新增输入框或表格按钮', () => {
  const { shared, renderPanel, components } = loadClient('zh-CN')
  shared.store.locked = { kind: 'point', x: 12, y: 34, color: { r: 255, g: 0, b: 0, a: 255 } }
  const rendered = renderPanel()
  const nodes = descendants(rendered)
  const classes = nodes.map(node => node.props?.className ?? '').join(' ')
  assert.ok(classes.includes('dshcp-swatch-row'))
  assert.ok(classes.includes('dshcp-values'))
  assert.ok(classes.includes('dshcp-palette'))
  assert.equal(classes.includes('dshcp-location'), false)
  assert.equal(classes.includes('dshcp-copy-table'), false)
  const inputs = nodes.filter(node => node.type === 'input')
  assert.ok(inputs.every(node => node.props.type === 'file' && node.props.hidden === true), '只应保留原版隐藏的文件选择 input')
  assert.ok(nodes.filter(node => node.type === 'button').every(node => String(node.props.className).includes('dshcp-icon-btn')), '只应保留原版关闭按钮')

  const source = fs.readFileSync(clientFile, 'utf8')
  assert.ok(source.includes('.dshcp-body{display:flex;gap:8px;align-items:flex-start;height:236px;min-height:236px;max-height:236px'))
  assert.ok(source.includes('.dshcp-side{width:208px;'))
  assert.ok(source.includes('.dshcp-stage{--cp-stage:228px;'))
  assert.ok(source.includes('min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'))
  assert.ok(source.includes('@media (max-width:720px){.dshcp-float{width:calc(100vw - 16px)}.dshcp-body{flex-direction:column;height:auto;min-height:0;max-height:none}.dshcp-side{width:100%;height:auto}.dshcp-stage{--cp-stage:200px;flex:none;width:100%;height:var(--cp-stage)}}'))
  assert.equal(source.includes('dshcp-location'), false)
  assert.equal(source.includes('dshcp-copy-table'), false)
  assert.equal(source.includes('locationLabel'), false)
  assert.equal(source.includes('复制颜色表格'), false)
  assert.equal(components.has('color-picker-panel'), true)
})

test('主色色块原生悬停提示包含近似色名，保留原 HEX、RGB 与占比且不改可见文本', () => {
  const zh = loadClient('zh-CN')
  zh.shared.store.palette = [
    { r: 5, g: 174, b: 213, share: 0.25, hex: '#05AED5' },
    { r: 255, g: 0, b: 0, share: 0.125, hex: '#FF0000' },
    { r: 0, g: 255, b: 0, a: 128, share: 0.05, hex: '#00FF00' },
  ]
  zh.shared.store.paletteScope = '整张图'
  const zhChips = descendants(zh.renderPanel()).filter(node => node.props?.className === 'dshcp-chip')
  assert.deepEqual(zhChips.map(chip => chip.props.title), [
    '亮青蓝 #05AED5 · rgb(5, 174, 213) · 25.0%',
    '红色 #FF0000 · rgb(255, 0, 0) · 12.5%',
    colorName({ r: 0, g: 255, b: 0 }).zh + ' #00FF00 · rgba(0, 255, 0, 0.502) · 5.0%',
  ])
  assert.deepEqual(zhChips.map(chip => textOf(chip.children)), ['#05AED5', '#FF0000', '#00FF00'])

  const en = loadClient('en-US')
  en.shared.store.palette = [{ r: 5, g: 174, b: 213, share: 0.062, hex: '#05AED5' }]
  en.shared.store.paletteScope = 'Whole image'
  const enChips = descendants(en.renderPanel()).filter(node => node.props?.className === 'dshcp-chip')
  assert.equal(enChips[0].props.title, 'vivid cyan #05AED5 · rgb(5, 174, 213) · 6.2%')
  assert.equal(textOf(enChips[0].children), '#05AED5')
})

test('客户端引用的所有 TEXT 文案键都在中英文表中定义', () => {
  const source = fs.readFileSync(clientFile, 'utf8')
  const refs = [...new Set([...source.matchAll(/TEXT\.([A-Za-z0-9_]+)/g)].map(match => match[1]))]
  const textBlock = source.slice(source.indexOf('const TEXT = ZH'), source.indexOf('\n    const CSS'))
  const missing = refs.filter((key) => {
    const occurrences = textBlock.match(new RegExp('\\b' + key + ':', 'g')) ?? []
    return occurrences.length < 2
  })
  assert.deepEqual(missing, [], '每个 TEXT 键都必须在中文和英文表中各定义一次')
})
