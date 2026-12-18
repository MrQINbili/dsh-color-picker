/**
 * 附件仓库扫描回归测试：非图片再多也不能把更早的图片挡在隐藏上限之外。
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { latestAttachmentImage } from '../lib/attachments.js'

test('最新的非图片附件超过 40 个时仍会继续向前找到最新图片', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-attachments-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = root
  try {
    const objects = join(root, 'attachments', 'v1', 'objects')
    const imageId = createHash('sha256').update('older-image').digest('hex')
    const imagePath = join(objects, imageId.slice(0, 2), imageId)
    await mkdir(dirname(imagePath), { recursive: true })
    await writeFile(imagePath, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]))
    await utimes(imagePath, 1_700_000_000, 1_700_000_000)

    for (let index = 0; index < 45; index += 1) {
      const id = createHash('sha256').update('newer-non-image-' + index).digest('hex')
      const path = join(objects, id.slice(0, 2), id)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, 'plain text attachment, not an image')
      const time = 1_800_000_000 + index
      await utimes(path, time, time)
    }

    const found = await latestAttachmentImage()
    assert.ok(found, '应继续扫描并找到更早的图片')
    assert.equal(found.path, imagePath)
    assert.equal(found.modified, 1_700_000_000_000)
    assert.equal(await latestAttachmentImage(10), undefined, '显式 limit 仍只扫描指定数量的最新文件')
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    await rm(root, { recursive: true, force: true })
  }
})
