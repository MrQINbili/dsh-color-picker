/**
 * 客户端行为回归：异步读图竞态、屏幕取色复制失败提示、指针右键/取消处理。
 * 用最小 VM/DOM mock 驱动真实 client.js，不依赖浏览器。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const clientFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js')

function loadClient(extra = {}) {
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
  const createdUrls = []
  const revokedUrls = []
  const fakeImages = []
  let clipboardText = null
  class FakeImage {
    constructor() {
      this.onload = null
      this.onerror = null
      this.naturalWidth = extra.imageSize?.width ?? 4
      this.naturalHeight = extra.imageSize?.height ?? 4
      fakeImages.push(this)
    }
    set src(value) { this._src = value }
    get src() { return this._src }
  }
  const fakeElement = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setPointerCapture(pointerId) { fakeElement.capturedPointerId = pointerId },
  }
  const sandbox = {
    console, setTimeout, clearTimeout, Error, Math, Number, String, Array, Object, JSON, RegExp, parseInt, isFinite,
    Uint8ClampedArray, Uint32Array, Map, Set,
    URL: {
      createObjectURL: (file) => { const url = 'blob:' + file.name; createdUrls.push(url); return url },
      revokeObjectURL: (url) => { revokedUrls.push(url) },
    },
    Image: FakeImage,
    window: {
      addEventListener() {}, removeEventListener() {},
      setTimeout, clearTimeout,
      __ModuleLoader__: { load: (mod) => { factory = mod.factory } },
      EyeDropper: extra.EyeDropper,
    },
    document: {
      activeElement: null,
      body: { appendChild() {}, removeChild() {} },
      createElement(tag) {
        if (tag === 'canvas') {
          return {
            width: 0, height: 0,
            getContext: () => ({
              drawImage() {},
              getImageData: (_x, _y, w, h) => ({ data: extra.pixels ? extra.pixels(w, h) : new Uint8ClampedArray(w * h * 4) }),
            }),
          }
        }
        return {
          style: {}, value: '', textContent: '',
          setAttribute() {}, remove() {}, select() {}, focus() {},
          getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        }
      },
      head: { appendChild() {} },
      addEventListener() {}, removeEventListener() {},
      execCommand: extra.execCommand,
      contains: () => false,
    },
    navigator: {
      language: 'zh-CN',
      clipboard: {
        writeText: async (text) => {
          if (extra.clipboardFails) throw new Error('clipboard denied')
          clipboardText = text
        },
      },
    },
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
    if (node.props?.ref && typeof node.props.ref === 'object') node.props.ref.current = fakeElement
    return [{ type: node.type, props: node.props ?? {}, children: renderNode(node.props?.children) }]
  }
  function render(id) {
    hookStates = []
    hookCursor = 0
    return renderNode({ type: components.get(id), props: {} })
  }
  const shared = sandbox.window.__dshColorPickerShared
  Object.assign(shared.store, {
    open: true, image: null, hover: null, locked: null, palette: [], paletteScope: null,
    message: null, error: null, dragging: false, screen: null, screenError: null, menu: null, collapsed: false,
  })
  return { sandbox, shared, render, fakeImages, createdUrls, revokedUrls, fakeElement, clipboard: () => clipboardText }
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
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

test('异步读图：旧请求不会覆盖新图，换图/清空后旧回调不会让旧图复活', async () => {
  const { shared, render, fakeImages, createdUrls, revokedUrls } = loadClient()
  const fileInput = () => descendants(render('color-picker-panel')).find(node => node.type === 'input')
  const choose = (input, name) => input.props.onChange({ target: { files: [{ name }], value: '' } })

  choose(fileInput(), 'A.png')
  choose(fileInput(), 'B.png')
  assert.equal(fakeImages.length, 2)
  assert.equal(revokedUrls.includes('blob:A.png'), true, '被新请求取代的 A 应立即释放 URL')
  fakeImages[1].onload()
  assert.equal(shared.store.image.name, 'B.png')
  fakeImages[0].onload()
  await tick()
  assert.equal(shared.store.image.name, 'B.png', '晚到的 A 不得覆盖已显示的 B')
  assert.equal(createdUrls.length, 2)

  // B 已显示时又选 C，随后点清空：C 完成时不能重新出现在清空后的面板。
  choose(fileInput(), 'C.png')
  assert.equal(fakeImages.length, 3)
  const trash = descendants(render('color-picker-panel')).find(node => node.type === 'button' && node.props.title === '清空')
  assert.ok(trash, '已显示图片时应有清空按钮')
  trash.props.onClick()
  assert.equal(shared.store.image, null)
  assert.equal(revokedUrls.includes('blob:C.png'), true, '清空时应释放尚未完成的 C')
  fakeImages[2].onload()
  await tick()
  assert.equal(shared.store.image, null, '清空后旧回调不得复活 C')
})

test('屏幕取色等待真实复制结果：失败不显示已复制，权限错误给出提示，成功才显示对勾', async () => {
  const fail = loadClient({ clipboardFails: true, execCommand: () => false, EyeDropper: class { async open() { return { sRGBHex: '#123ABC' } } } })
  const buttons = descendants(fail.render('color-picker-tools')).filter(node => node.type === 'button' && node.props['data-color-picker'] === 'true')
  assert.equal(buttons.length, 2)
  buttons[1].props.onClick()
  await tick()
  await tick()
  assert.equal(fail.shared.store.screen.hex, '#123ABC')
  assert.equal(fail.shared.store.screen.copied, false)
  const failedText = textOf(fail.render('color-picker-overlay-host'))
  assert.match(failedText, /复制失败/)
  assert.equal(failedText.includes('已复制到剪贴板'), false)

  class DeniedError extends Error { constructor() { super('denied'); this.name = 'NotAllowedError' } }
  const denied = loadClient({ EyeDropper: class { async open() { throw new DeniedError() } } })
  const deniedButtons = descendants(denied.render('color-picker-tools')).filter(node => node.type === 'button' && node.props['data-color-picker'] === 'true')
  deniedButtons[1].props.onClick()
  await tick()
  await tick()
  assert.equal(denied.shared.store.screen, null)
  assert.match(denied.shared.store.screenError, /屏幕取色失败/)

  const ok = loadClient({ EyeDropper: class { async open() { return { sRGBHex: '#123ABC' } } } })
  const okButtons = descendants(ok.render('color-picker-tools')).filter(node => node.type === 'button' && node.props['data-color-picker'] === 'true')
  okButtons[1].props.onClick()
  await tick()
  await tick()
  assert.equal(ok.shared.store.screen.copied, true)
  assert.equal(ok.clipboard(), '#123ABC')
  assert.match(textOf(ok.render('color-picker-overlay-host')), /已复制到剪贴板/)
})

test('指针交互：右键不锁定，pointercancel 只取消不提交，左键点击仍正常取色', () => {
  const { shared, render, fakeElement } = loadClient()
  shared.store.image = {
    url: 'blob:test', name: 'test.png', width: 2, height: 2,
    source: null, pixels: { data: new Uint8ClampedArray(16) },
  }
  const img = descendants(render('color-picker-panel')).find(node => node.type === 'img')
  assert.ok(img)
  const event = (x, y, extra = {}) => ({
    clientX: x, clientY: y, button: 0, pointerId: 1, isPrimary: true,
    currentTarget: fakeElement, preventDefault() {},
    ...extra,
  })
  img.props.onPointerDown(event(25, 25, { button: 2, pointerId: 2 }))
  img.props.onPointerUp(event(75, 75, { button: 2, pointerId: 2 }))
  assert.equal(shared.store.locked, null, '右键不能锁定颜色')

  img.props.onPointerDown(event(25, 25, { pointerId: 3 }))
  assert.equal(fakeElement.capturedPointerId, 3, '按下后应捕获指针')
  img.props.onPointerCancel()
  img.props.onPointerUp(event(75, 75, { pointerId: 3 }))
  assert.equal(shared.store.locked, null, '取消事件不能提交取色')

  img.props.onPointerDown(event(25, 25, { pointerId: 4 }))
  img.props.onPointerUp(event(75, 75, { pointerId: 4 }))
  assert.equal(shared.store.locked.kind, 'point')
  assert.deepEqual([shared.store.locked.x, shared.store.locked.y], [1, 1])
})

test('大图主色扫描全部像素：1000×401 红蓝交替条纹不会漏掉整列蓝色', () => {
  const width = 1000
  const height = 401
  const pixels = (w, h) => {
    const data = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const offset = (y * w + x) * 4
        if (x % 2 === 0) {
          data[offset] = 255
          data[offset + 3] = 255
        } else {
          data[offset + 2] = 255
          data[offset + 3] = 255
        }
      }
    }
    return data
  }
  const { shared, render, fakeImages } = loadClient({ imageSize: { width, height }, pixels })
  const input = descendants(render('color-picker-panel')).find(node => node.type === 'input')
  input.props.onChange({ target: { files: [{ name: 'stripes.png' }], value: '' } })
  fakeImages[0].onload()
  const red = shared.store.palette.find(entry => entry.r === 255 && entry.b === 0)
  const blue = shared.store.palette.find(entry => entry.r === 0 && entry.b === 255)
  assert.ok(red, '红色列应出现在主色板')
  assert.ok(blue, '蓝色列应出现在主色板')
  assert.ok(Math.abs(red.share - 0.5) < 1e-9)
  assert.ok(Math.abs(blue.share - 0.5) < 1e-9)
})


test('屏幕取色不可用时会清除旧取色卡片并显示不支持提示', () => {
  const { shared, render } = loadClient()
  shared.store.screen = { hex: '#123456', r: 18, g: 52, b: 86, copied: true }
  const buttons = descendants(render('color-picker-tools')).filter(node => node.type === 'button' && node.props['data-color-picker'] === 'true')
  assert.equal(buttons.length, 2)
  buttons[1].props.onClick()
  assert.equal(shared.store.screen, null)
  assert.match(shared.store.screenError, /不支持屏幕取色/)
})


test('调色板提完整颜色而不是只取前 8 个主色', () => {
  const colors = [
    [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255],
    [0, 255, 255], [128, 0, 0], [0, 128, 0], [0, 0, 128], [128, 128, 0],
    [128, 0, 128], [0, 128, 128],
  ]
  const pixels = (w, h) => {
    const data = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < colors.length; i += 1) {
      data[i * 4] = colors[i][0]
      data[i * 4 + 1] = colors[i][1]
      data[i * 4 + 2] = colors[i][2]
      data[i * 4 + 3] = 255
    }
    return data
  }
  const { shared, render, fakeImages } = loadClient({ imageSize: { width: colors.length, height: 1 }, pixels })
  const input = descendants(render('color-picker-panel')).find(node => node.type === 'input')
  input.props.onChange({ target: { files: [{ name: 'ui-colors.png' }], value: '' } })
  fakeImages[0].onload()
  assert.equal(shared.store.palette.length, colors.length)
  const hexes = new Set(shared.store.palette.map(entry => entry.hex))
  for (const [r, g, b] of colors) {
    const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0').toUpperCase()).join('')
    assert.ok(hexes.has(hex), `缺少颜色 ${hex}`)
  }
})
