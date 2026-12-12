/**
 * Smoke test for the client half: evaluate the bundle in a minimal host,
 * run apply(), then render every registered component once.
 *
 * It catches the failure that shipped twice: a component deleted by accident
 * while editing its neighbour, which makes apply() throw and silently rolls
 * back every slot registration.
 */
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const React = {
  createElement: (...args) => ({ args }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v }),
  useCallback: (fn) => fn,
  Fragment: 'Fragment',
}

let factory
const components = []
const sandbox = {
  console, setTimeout, clearTimeout, URL, Error, Math, Number, String, Array, Object, JSON, RegExp,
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
vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: 'client.js' })

const mod = factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require: ' + name)
})
mod.apply({
  effect: (cb) => { cb(); return () => {} },
  slots: {
    inject: (key, cb) => { cb(); return () => {} },
    register: (options, component) => { components.push([options.id, component]); return () => {} },
  },
})

// 粗查样式表：模板字符串被误闭合时，后面的规则会整段失效却没人报错
let failures = 0
const source = fs.readFileSync(file, 'utf8')
const cssMatch = source.match(/const CSS = `([\s\S]*?)`\n/)
if (cssMatch === null) {
  console.log('CSS 模板字符串没找到')
  failures += 1
} else {
  const css = cssMatch[1]
  const open = (css.match(/\{/g) ?? []).length
  const close = (css.match(/\}/g) ?? []).length
  if (open !== close) {
    console.log('CSS 括号不配对：{ ' + open + ' } ' + close)
    failures += 1
  }
  if (/^\s*"/m.test(css)) {
    console.log('CSS 里出现行首引号，模板字符串可能被提前截断')
    failures += 1
  }
}
for (const [id, component] of components) {
  try {
    component({})
    console.log('render ok  ', id)
  } catch (error) {
    failures += 1
    console.log('RENDER THREW', id, '=>', error.message)
  }
}
console.log(failures === 0 ? `\n${components.length} components ok` : `\n${failures} component(s) failed`)
process.exit(failures === 0 ? 0 : 1)
