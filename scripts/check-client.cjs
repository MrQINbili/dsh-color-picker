/**
 * 客户端冒烟检查：用能展开函数组件的轻量 React 渲染器加载 client.js，
 * 验证插件注册、打开面板后的真实组件树、色名/主色悬停提示与关键样式。
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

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

let factory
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
  navigator: { language: 'zh-CN', clipboard: { writeText: async () => {} } },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
const file = path.join(__dirname, '..', 'client.js')
const source = fs.readFileSync(file, 'utf8')
vm.runInContext(source, sandbox, { filename: 'client.js' })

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
    try {
      return renderNode(node.type(node.props ?? {}))
    } finally {
      hookStates = parentStates
      hookCursor = parentCursor
    }
  }
  return [{ type: node.type, props: node.props ?? {}, children: renderNode(node.props?.children) }]
}
function descendants(nodes) {
  const out = []
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue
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

let failures = 0
function check(name, fn) {
  try {
    fn()
    console.log('check ok    ' + name)
  } catch (error) {
    failures += 1
    console.log('CHECK FAIL  ' + name + ' => ' + error.message)
  }
}

check('CSS 模板字符串完整且关键选择器存在', () => {
  const bt = String.fromCharCode(96)
  const cssMatch = source.match(new RegExp('const CSS = ' + bt + '([\\s\\S]*?)' + bt + '\\n'))
  assert.ok(cssMatch, 'CSS 模板字符串没找到')
  const css = cssMatch[1]
  const open = (css.match(/\{/g) ?? []).length
  const close = (css.match(/\}/g) ?? []).length
  assert.equal(open, close, 'CSS 括号不配对')
  assert.equal(/^\s*"/m.test(css), false, 'CSS 里出现行首引号')
  for (const selector of ['.dshcp-panel{', '.dshcp-body{', '.dshcp-stage{', '.dshcp-side{', '.dshcp-hex{', '.dshcp-palette{', '.dshcp-menu{']) {
    assert.ok(css.includes(selector), '缺少关键选择器 ' + selector)
  }
  assert.ok(css.includes('min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'))
  assert.ok(css.includes('min-height:0;max-height:none'))
  assert.ok(css.includes('flex:none;width:100%;height:var(--cp-stage)'))
})

const expectedIds = ['color-picker-tools', 'color-picker-panel', 'color-picker-overlay-host']
check('三个槽位组件全部注册', () => {
  assert.deepEqual([...components.keys()].sort(), [...expectedIds].sort())
})

const shared = sandbox.window['__dshColorPickerShared']
assert.ok(shared && shared.store, '共享 store 应已初始化')
shared.store.open = true
shared.store.image = null
shared.store.hover = null
shared.store.locked = { kind: 'point', x: 12, y: 34, color: { r: 255, g: 0, b: 0, a: 255 } }
shared.store.palette = [{ r: 5, g: 174, b: 213, a: 255, share: 0.25, hex: '#05AED5' }]
shared.store.paletteScope = '整张图'
shared.store.dragging = false
shared.store.error = null
shared.store.message = null
shared.store.menu = null
shared.store.collapsed = false
shared.store.screen = null
shared.store.screenError = null

for (const id of expectedIds) {
  check(id, () => {
    hookStates = []
    hookCursor = 0
    const tree = renderNode({ type: components.get(id), props: {} })
    if (id !== 'color-picker-overlay-host') assert.ok(tree.length > 0, '组件不应渲染为空')
    if (id === 'color-picker-panel') {
      const nodes = descendants(tree)
      const text = textOf(tree)
      assert.ok(text.includes('#FF0000'), '面板应显示当前 HEX')
      assert.ok(text.includes('红色'), '面板应在 HEX 旁显示近似色名')
      const chip = nodes.find(node => node.props?.className === 'dshcp-chip')
      assert.ok(chip, '应渲染主色色块')
      assert.ok(chip.props.title.includes('亮青蓝'), '主色悬停提示应包含色名')
      assert.ok(chip.props.title.includes('#05AED5'), '主色悬停提示应保留 HEX')
    }
  })
}

shared.store.screen = { hex: '#123ABC', r: 18, g: 58, b: 188, copied: true }
check('color-picker-overlay-host (screen result)', () => {
  hookStates = []
  hookCursor = 0
  const tree = renderNode({ type: components.get('color-picker-overlay-host'), props: {} })
  assert.ok(textOf(tree).includes('已复制到剪贴板'))
})
shared.store.screen = { hex: '#123ABC', r: 18, g: 58, b: 188, copied: false }
check('color-picker-overlay-host (copy failed)', () => {
  hookStates = []
  hookCursor = 0
  const tree = renderNode({ type: components.get('color-picker-overlay-host'), props: {} })
  assert.ok(textOf(tree).includes('复制失败'))
  assert.equal(textOf(tree).includes('已复制到剪贴板'), false)
})

console.log(failures === 0 ? '\n' + expectedIds.length + ' components ok' : '\n' + failures + ' check(s) failed')
process.exit(failures === 0 ? 0 : 1)
