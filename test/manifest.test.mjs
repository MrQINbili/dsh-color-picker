import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'))

test('package.json 声明 DSH 0.4 兼容范围与 manifest 格式', () => {
  const pkg = readJson('package.json')
  assert.equal(pkg.engines.dsh, '^0.2.3 || ^0.3.0-rc.2 || ^0.4.0-rc.2')
  assert.equal(pkg.dsh.manifestVersion, 1)
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))
  for (const key of ['./client', './locale/*.json', './icon', './package.json']) {
    assert.ok(key in pkg.exports, `exports 缺少 ${key}`)
  }
  assert.ok(pkg.files.includes('screenshots.json'))
})

test('dsh.catalog 符合第三方插件目录 schema', () => {
  const pkg = readJson('package.json')
  const catalog = pkg.dsh.catalog
  assert.ok(catalog && typeof catalog === 'object')
  assert.deepEqual(Object.keys(catalog).sort(), ['capabilities', 'category', 'summary'])
  assert.ok(['tool', 'provider', 'ui', 'workflow', 'integration', 'theme', 'other'].includes(catalog.category))
  assert.deepEqual(Object.keys(catalog.summary).sort(), ['en', 'zh'])
  for (const value of Object.values(catalog.summary)) {
    assert.equal(typeof value, 'string')
    assert.ok(value.length >= 1 && value.length <= 200)
  }
  assert.ok(Array.isArray(catalog.capabilities) && catalog.capabilities.length <= 20)
  for (const item of catalog.capabilities) {
    assert.equal(typeof item, 'string')
    assert.ok(item.length >= 1 && item.length <= 64)
  }
})

test('screenshots.json 声明 1-8 张仓库内图片', () => {
  const raw = readJson('screenshots.json')
  const list = Array.isArray(raw) ? raw : raw.screenshots
  assert.ok(Array.isArray(list))
  assert.ok(list.length >= 1 && list.length <= 8)
  for (const item of list) {
    assert.equal(typeof item, 'string')
    assert.ok(!item.startsWith('/') && !item.split('/').includes('..'))
    const file = path.join(root, item)
    assert.ok(fs.existsSync(file), `截图不存在: ${item}`)
    const head = fs.readFileSync(file).subarray(0, 8)
    assert.deepEqual([...head], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  }
})

test('locale 元信息与详情文档可读取', () => {
  for (const lang of ['zh', 'en']) {
    const locale = readJson(`locale/${lang}.json`)
    assert.ok(locale.meta.title && locale.meta.description)
    assert.equal(locale.meta.detail, 'docs/DETAIL.md')
    assert.ok(fs.existsSync(path.join(root, locale.meta.detail)))
  }
})
