/**
 * 取色器的宿主侧：提供 `pick_color` 工具，直接读截图里的真实像素值，
 * 而不是让模型去猜一个近似色。
 *
 * 全部在本机完成，图片不会离开这台机器。
 */

import { createHash } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { describeAge } from './lib/attachments.js'
import {
  createAttachmentContextMessage,
  describeAttachedImages,
  insertContextBeforeSnapshots,
} from './lib/attachment-context.js'
import {
  clampRect,
  dominantColors,
  pixelAt,
  regionStats,
  toHex,
  toHexA,
  toHslString,
  toRgbString,
  transparencyNote,
} from './lib/color.js'
import { ColorPickerError } from './lib/errors.js'
import { colorName } from './lib/color-name.js'
import { decodeImage, sniffFormat } from './lib/image.js'
import { parseImageReference, resolveImage } from './lib/image-source.js'

/** 插件激活前必须就位的服务。 */
export const inject = ['tools']

/** 主色默认取几个。 */
const DEFAULT_COUNT = 6
/** 网格模式默认切几格。 */
const DEFAULT_GRID = 8
/** 网格单边的上限。 */
const MAX_GRID = 24

/**
 * 组装一条给模型看的颜色记录。
 * @param {{ r: number, g: number, b: number, a: number }} color
 * @returns {Record<string, unknown>}
 */
function describeColor(color) {
  const name = colorName(color)
  const record = {
    colorName: name.zh,
    colorNameEn: name.en,
    hex: toHex(color),
    rgb: toRgbString(color),
    hsl: toHslString(color),
    channels: [color.r, color.g, color.b, color.a],
  }
  if (color.a !== 255) {
    record.hexA = toHexA(color)
    record.alpha = color.a
  }
  return record
}

/**
 * 把点位换算成像素；越界坐标直接报错，不静默取到边缘别的像素。
 * 相对坐标落在 0–1 闭区间并映射到 [0, extent-1]；像素坐标必须是图内合法位置。
 * @param {{ x: number, y: number }} point
 * @param {number} width
 * @param {number} height
 * @param {'pixel' | 'relative'} space
 * @param {number} index
 * @returns {{ x: number, y: number }}
 */
function pointToPixel(point, width, height, space, index) {
  if (space === 'relative') {
    if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
      throw new RangeError(`Point ${index + 1} relative coordinates must be between 0 and 1.`)
    }
    return { x: Math.round(point.x * (width - 1)), y: Math.round(point.y * (height - 1)) }
  }
  if (point.x < 0 || point.x > width - 1 || point.y < 0 || point.y > height - 1) {
    throw new RangeError(`Point ${index + 1} (${point.x}, ${point.y}) is outside image bounds ${width}×${height}. Pixel coordinates must be between 0 and ${width - 1} horizontally and 0 and ${height - 1} vertically.`)
  }
  return { x: Math.round(point.x), y: Math.round(point.y) }
}

/**
 * 把区域坐标换算成像素矩形。相对坐标统一按同一组边界映射，相邻半区不会重叠或漏格。
 * @param {{ x: number, y: number, width: number, height: number }} region
 * @param {number} width
 * @param {number} height
 * @param {'pixel' | 'relative'} space
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
function regionToRect(region, width, height, space) {
  if (space !== 'relative') return region
  const left = Math.round(region.x * width)
  const top = Math.round(region.y * height)
  const right = Math.round((region.x + region.width) * width)
  const bottom = Math.round((region.y + region.height) * height)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * 读取并规范化“位置描述”，例如「屋顶上那本书」「烟囱旁那棵树」「色卡第 2 块」。
 * 这是给人看的关系型位置指代，不是像素坐标。
 * @param {unknown} value
 * @param {string} field
 * @returns {string | undefined}
 */
function readLocation(value, field) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`${field} must be a string describing where a color is, such as "屋顶上那本书".`)
  const text = value.trim().replace(/\s+/g, ' ')
  if (text.length === 0) return undefined
  return text.slice(0, 160)
}

/**
 * 校验并归一化工具参数。
 * @param {unknown} raw
 * @returns {{
 *   image: import('./lib/image-source.js').ImageReference | undefined,
 *   mode: 'point' | 'region' | 'palette' | 'grid',
 *   points: { x: number, y: number, location?: string }[],
 *   region: { x: number, y: number, width: number, height: number, location?: string } | undefined,
 *   location: string | undefined,
 *   coords: 'pixel' | 'relative',
 *   count: number,
 *   columns: number,
 *   rows: number,
 * }}
 */
function parseArgs(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Arguments must be an object.')
  const args = /** @type {Record<string, unknown>} */ (raw)
  const image = parseImageReference(args.image)
  const coords = args.coords === 'relative' ? 'relative' : 'pixel'
  const location = readLocation(args.location, 'location')

  if (args.coords !== undefined && args.coords !== 'pixel' && args.coords !== 'relative') {
    throw new Error('coords must be "pixel" or "relative".')
  }

  const points = []
  if (args.points !== undefined && !Array.isArray(args.points)) {
    throw new Error('points must be an array of { x, y, location? } objects.')
  }
  if (Array.isArray(args.points)) {
    for (const entry of args.points) {
      if (entry === null || typeof entry !== 'object') throw new Error('Each point needs numeric x and y.')
      const point = /** @type {Record<string, unknown>} */ (entry)
      const x = Number(point.x)
      const y = Number(point.y)
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Each point needs numeric x and y.')
      const pointLocation = readLocation(point.location, 'Each point location')
      points.push({ x, y, ...(pointLocation === undefined ? {} : { location: pointLocation }) })
    }
  }

  let region
  if (args.region !== undefined) {
    if (args.region === null || typeof args.region !== 'object' || Array.isArray(args.region)) {
      throw new Error('region must be an object with numeric x, y, width, and height.')
    }
    const raw = /** @type {Record<string, unknown>} */ (args.region)
    const x = Number(raw.x)
    const y = Number(raw.y)
    const width = Number(raw.width)
    const height = Number(raw.height)
    if ([x, y, width, height].some((value) => !Number.isFinite(value))) {
      throw new Error('A region needs numeric x, y, width, and height.')
    }
    if (width === 0 || height === 0) throw new Error('A region needs a non-zero width and height.')
    const regionLocation = readLocation(raw.location, 'Region location')
    region = { x, y, width, height, ...(regionLocation === undefined ? {} : { location: regionLocation }) }
  }

  let mode = args.mode
  if (mode !== undefined && mode !== 'point' && mode !== 'region' && mode !== 'palette' && mode !== 'grid') {
    throw new Error('mode must be one of "point", "region", "palette", or "grid".')
  }
  if (mode === undefined) {
    if (points.length > 0) mode = 'point'
    else if (region !== undefined) mode = 'region'
    else mode = 'palette'
  }
  if (mode === 'point' && points.length === 0) throw new Error('Point mode needs at least one entry in points.')
  if (mode === 'region' && region === undefined) throw new Error('Region mode needs a region.')

  const count = Number.isFinite(Number(args.count))
    ? Math.max(1, Math.min(Math.round(Number(args.count)), 32))
    : DEFAULT_COUNT
  const columns = Number.isFinite(Number(args.columns))
    ? Math.max(1, Math.min(Math.round(Number(args.columns)), MAX_GRID))
    : DEFAULT_GRID
  const rows = Number.isFinite(Number(args.rows))
    ? Math.max(1, Math.min(Math.round(Number(args.rows)), MAX_GRID))
    : DEFAULT_GRID

  return { image, mode, points, region, location, coords, count, columns, rows }
}

/**
 * 把一次调用里的颜色统一展开成「位置描述 + 名称 + 精确编码」行。
 * 点、区域均值/中位数、主色共用这一份结构，避免模型自己拼接时漏列。
 * @param {Record<string, any>} value
 * @returns {Record<string, any>[]}
 */
function buildReportRows(value) {
  const rows = []
  const cleanLocation = text => typeof text === 'string' && text.trim() !== '' ? text.trim() : undefined

  if (Array.isArray(value.points)) {
    value.points.forEach((point, index) => {
      rows.push({
        kind: 'point',
        location: cleanLocation(point.location) ?? `取色点 ${index + 1}`,
        colorName: point.colorName ?? '未知',
        colorNameEn: point.colorNameEn ?? 'unknown',
        hex: point.hex,
        ...(point.hexA === undefined ? {} : { hexA: point.hexA }),
        rgb: point.rgb ?? '—',
        hsl: point.hsl ?? '—',
      })
    })
  }

  if (value.region !== undefined) {
    const region = value.region
    const location = cleanLocation(region.location) ?? '选区'
    rows.push({
      kind: 'region-mean',
      location: `${location} · 均值`,
      colorName: region.meanName ?? '未知',
      colorNameEn: region.meanNameEn ?? 'unknown',
      hex: region.mean,
      ...(region.meanAlpha === undefined || region.meanAlpha === 255 ? {} : { hexA: region.meanHexA, alpha: region.meanAlpha }),
      rgb: region.rgb ?? '—',
      hsl: region.hsl ?? '—',
    })
    rows.push({
      kind: 'region-median',
      location: `${location} · 中位数`,
      colorName: region.medianName ?? '未知',
      colorNameEn: region.medianNameEn ?? 'unknown',
      hex: region.median,
      ...(region.medianAlpha === undefined || region.medianAlpha === 255 ? {} : { hexA: region.medianHexA, alpha: region.medianAlpha }),
      rgb: region.medianRgb ?? '—',
      hsl: region.medianHsl ?? '—',
    })
  }

  if (Array.isArray(value.palette)) {
    const regionLocation = cleanLocation(value.region?.location)
    const topLocation = cleanLocation(value.location)
    value.palette.forEach((entry) => {
      const fallback = value.region === undefined ? topLocation ?? '整张图' : regionLocation ?? '选区'
      rows.push({
        kind: 'palette',
        location: cleanLocation(entry.location) ?? fallback,
        colorName: entry.colorName ?? '未知',
        colorNameEn: entry.colorNameEn ?? 'unknown',
        hex: entry.hex,
        ...(entry.hexA === undefined ? {} : { hexA: entry.hexA }),
        rgb: entry.rgb ?? '—',
        hsl: entry.hsl ?? '—',
      })
    })
  }

  return rows
}

/** 转义 Markdown 表格单元格，避免位置描述里的竖线或换行破坏表格。 */
function tableCell(value) {
  return String(value ?? '—').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

/**
 * 把一次调用的结果排成给模型看的紧凑文本。
 * 颜色部分直接给出完整 Markdown 表格，模型不必再从 JSON 拼列。
 * @param {Record<string, any>} value
 * @returns {string}
 */
function formatValue(value) {
  const lines = []
  const image = value.image
  const provenance = image.source === 'attachment'
    ? `latest uploaded image${image.age === undefined ? '' : `, ${image.age}`}`
    : image.source === 'attachment-id'
      ? 'explicit attachment id'
      : 'explicit path'
  lines.push(`Image ${image.width}×${image.height} ${String(image.format).toUpperCase()} (${provenance})`)
  lines.push(image.resolved_path ?? image.path)
  if (typeof image.sha256 === 'string') lines.push(`SHA-256 ${image.sha256}`)

  const rows = Array.isArray(value.report) ? value.report : buildReportRows(value)
  if (rows.length > 0) {
    lines.push(
      '| Location description | Color name | HEX | RGB | HSL |',
      '| --- | --- | --- | --- | --- |',
    )
    for (const row of rows) {
      const name = row.colorNameEn === undefined || row.colorNameEn === row.colorName
        ? row.colorName
        : `${row.colorName} (${row.colorNameEn})`
      const hex = `${row.hex}${row.hexA === undefined ? '' : ` / ${row.hexA}`}`
      lines.push(`| ${[row.location, name, hex, row.rgb, row.hsl].map(tableCell).join(' | ')} |`)
    }
  }

  if (Array.isArray(value.points) && value.points.length > 0) {
    lines.push(
      'Sample coordinates (internal only; omit from user report unless asked to locate, verify, or debug): '
      + value.points.map((point, index) => `${index + 1}=(${point.x}, ${point.y})`).join(', '),
    )
  }

  if (value.region !== undefined) {
    const region = value.region
    lines.push(
      `Region ${region.width}×${region.height} at (${region.x}, ${region.y}): `
      + `spread ${region.spread}/255 · ${region.samples} px`,
    )
    if (region.note !== undefined) lines.push(`Note: ${region.note}`)
  }

  if (Array.isArray(value.palette) && value.palette.length > 0) {
    lines.push(`Palette share: ${value.palette.map((entry, index) => `${index + 1}=${(entry.share * 100).toFixed(1)}%`).join(', ')}`)
  }

  if (value.grid !== undefined) {
    const grid = value.grid
    lines.push(`Grid ${grid.columns}×${grid.rows}, cell ${grid.cellWidth}×${grid.cellHeight} px, row 0 is the top:`)
    grid.matrix.forEach((row, index) => {
      const names = grid.names?.[index]
      const cells = row.map((hex, column) => names?.[column] === undefined ? hex : `${hex}(${names[column]})`)
      lines.push(`  r${index}: ${cells.join(' ')}`)
    })
  }

  return lines.join('\n')
}

/**
 * 创建工具定义，绑定到插件上下文。
 * @param {any} ctx
 * @param {Map<string, { latest?: { path?: string, attachmentId?: string, modified?: number } }>} [sessionImages]
 */
function createDefinition(ctx, sessionImages) {
  /**
   * 解析会话工作目录，好让相对路径和用户看到的一致。
   * @param {{ agent?: { id: string } }} exec
   * @returns {Promise<string>}
   */
  async function resolveCwd(exec) {
    const service = ctx.get('workingDirectory')
    if (service === undefined || exec.agent === undefined) return process.cwd()
    try {
      return await service.ensure(exec.agent, undefined)
    } catch (error) {
      throw new ColorPickerError(
        'WORKSPACE_UNAVAILABLE',
        `Cannot resolve the session working directory for a relative image path: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  return {
    name: 'pick_color',
    description:
      'Read exact pixel colors from a screenshot or image file: approximate human-friendly color name, hex, rgb, hsl, region averages, and dominant colors. '
      + 'Call it FIRST, before any visual guess or manual description, when the user explicitly asks to test/use the picker '
      + 'or this plugin, asks to analyze or extract the colors of an attached image, or says the colors were extracted for them; '
      + 'when the user says to test, call the tool and report the returned exact conclusion/table directly instead of substituting '
      + 'your own visual impression. Also call it when the user explicitly asks for a color value — "what color is this button", '
      + '"give me the hex", "is this the same blue", "extract the palette". '
      + 'An attached screenshot alone, with only a request about what it shows or a comment on its content and no color/test request, '
      + 'may be answered from the picture without calling this tool. '
      + 'When the user refers to a specific uploaded image or file, pass its exact path in image; extensionless '
      + 'canonical attachment paths are supported. An explicit image source never falls back to a newer upload. '
      + 'Before reporting colors, check that resolved_path, width, height, and sha256 match the intended image; if not, '
      + 'treat the call as failed and do not report its colors. Omit image only when the request itself refers to the '
      + 'latest upload in this conversation. '
      + 'Point samples, region mean/median rows, and dominant palette colors carry a location description, an approximate '
      + 'human-friendly name, and exact HEX, RGB, and HSL values; rendered results for these modes already include the '
      + 'complete Markdown table. Grid mode is a coarse locating map: each cell returns only hex and a name, without '
      + 'per-cell RGB/HSL/location or report rows; use grid only to locate targets, then call point, region, or palette '
      + 'for the final verified table. Before sampling, inspect '
      + 'the image and build each location description as a natural referring expression that pinpoints the exact target '
      + 'from visible anchors: anchor (a larger object or part) + spatial relation + target object, adding a distinguishing '
      + 'detail if several similar targets exist. If a book sits on the roof, use "屋顶上那本书" (or, when more precision '
      + 'is needed, "屋顶左侧那本红色封面的书"), not merely "书", "屋顶", or a coordinate. Use the same pattern for comparable '
      + 'nested, attached, or adjacent objects: "烟囱旁那棵树", "门左边那扇窗", "屋檐下那只风铃", or English equivalents such as '
      + '"the book on the roof". When the target is itself a main part, its name such as "屋顶" is enough. Pass the full '
      + 'location description in location on each points[] item, location on region, or top-level location for palette/grid. '
      + 'Never use raw pixel coordinates or a color name as the location. When an image has distinct visible parts, prefer '
      + 'separate point or region calls per target over one undifferentiated whole-image palette. For a plain color card or '
      + 'abstract image without objects, use a natural positional label such as "第2个色块（左起）", "背景", or "左上区域". '
      + 'When reporting colors to the user, present a Markdown table with five columns: location description, approximate '
      + 'color name, HEX, RGB, and HSL (localize headers such as "位置描述 | 颜色名称 | HEX | RGB | HSL" for Chinese users). '
      + 'Include one row per verified color (and the background if mentioned), keep the full location description and name '
      + 'in the same row as all three encodings, and describe each color with that full phrase, for example '
      + '"屋顶上那本书的颜色是红色" or "屋顶上那本书是红色". State that names are approximate while HEX/RGB/HSL are exact. '
      + 'Do not put raw coordinates in the table or lead with them; include coordinates only when the user asks to locate, '
      + 'verify, or debug. '
      + 'Coordinates are pixels from the top-left of the image the tool reports; pass coords:"relative" with 0–1 values '
      + 'when the exact pixel position is uncertain.',
    parameters: {
      type: 'object',
      properties: {
        image: {
          description:
            'The image to read. Pass the exact path from the user\'s attachment or file as a string or as {"path":"..."}; '
            + 'canonical attachment paths without an extension are valid. An object may instead contain a 64-character attachmentId (optionally prefixed with sha256:). '
            + 'An explicit image source never falls back to another file. Omit image only to read the latest screenshot uploaded in this chat.',
          oneOf: [
            { type: 'string', description: 'Image path: absolute, or relative to the session workspace.' },
            {
              type: 'object',
              description: 'Explicit image reference, for example {"path":"/path/to/image"}.',
              properties: {
                path: { type: 'string', description: 'Absolute or session-relative image path.' },
                attachmentId: { type: 'string', description: '64-character hexadecimal stored attachment id, optionally prefixed with sha256:.' },
              },
            },
          ],
        },
        mode: {
          type: 'string',
          enum: ['point', 'region', 'palette', 'grid'],
          description: 'point samples exact pixels; region summarizes a rectangle; palette lists dominant colors; grid returns one average color per cell as a coarse map. Defaults from the arguments given.',
        },
        points: {
          type: 'array',
          description: 'Pixels to sample in point mode. Give each point a full location description that identifies the exact visible object from its anchor, relation, and target.',
          items: {
            type: 'object',
            properties: {
              x: { type: 'number', description: 'Horizontal position.' },
              y: { type: 'number', description: 'Vertical position.' },
              location: {
                type: 'string',
                description: 'Natural-language referring expression locating this sample from visible anchors, such as "屋顶上那本书", "烟囱旁那棵树", "门左边第二扇窗", or "第2个色块（左起）". For a nested, attached, or adjacent object include the anchor, spatial relation, and target (plus a distinguishing detail if needed), not merely "书" or a coordinate.',
              },
            },
            required: ['x', 'y'],
          },
        },
        region: {
          type: 'object',
          description: 'Rectangle to summarize in region or palette mode.',
          properties: {
            x: { type: 'number', description: 'Left edge.' },
            y: { type: 'number', description: 'Top edge.' },
            width: { type: 'number', description: 'Width in pixels, or a 0–1 fraction with coords:"relative".' },
            height: { type: 'number', description: 'Height in pixels, or a 0–1 fraction with coords:"relative".' },
            location: {
              type: 'string',
              description: 'Natural-language referring expression for the visible object or area covered by this rectangle, such as "屋顶上那本书" or "屋顶"; for a nested, attached, or adjacent object include its anchor and spatial relation. Never a coordinate or color name.',
            },
          },
          required: ['x', 'y', 'width', 'height'],
        },
        location: {
          type: 'string',
          description: 'Natural-language referring expression for the whole call (used by palette/grid and as fallback for points/region), such as "整栋房子", "屋顶上那本书", "屋顶", or "第2个色块（左起）". For a nested, attached, or adjacent object include its anchor and spatial relation; never use a raw coordinate or color name.',
        },
        coords: {
          type: 'string',
          enum: ['pixel', 'relative'],
          description: 'pixel (default) treats numbers as absolute pixels; relative treats x and y as 0–1 fractions of width and height, which survives the downscaling the model sees.',
        },
        count: {
          type: 'number',
          description: `How many dominant colors to return, 1–32. Defaults to ${DEFAULT_COUNT}.`,
        },
        columns: {
          type: 'number',
          description: `Grid columns in grid mode, 1–${MAX_GRID}. Defaults to ${DEFAULT_GRID}.`,
        },
        rows: {
          type: 'number',
          description: `Grid rows in grid mode, 1–${MAX_GRID}. Defaults to ${DEFAULT_GRID}.`,
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          image: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              resolved_path: { type: 'string' },
              sha256: { type: 'string' },
              width: { type: 'number' },
              height: { type: 'number' },
              format: { type: 'string' },
              source: { type: 'string' },
              age: { type: 'string' },
            },
          },
          mode: { type: 'string' },
          location: { type: 'string' },
          report: { type: 'array' },
          points: { type: 'array' },
          region: { type: 'object' },
          palette: { type: 'array' },
          grid: { type: 'object' },
        },
      },
      render(_args, value) {
        return [{ type: 'text', text: formatValue(/** @type {Record<string, any>} */ (value)) }]
      },
    },
    presentCall(args) {
      const raw = args !== null && typeof args === 'object' ? /** @type {Record<string, unknown>} */ (args) : {}
      const mode = typeof raw.mode === 'string' ? raw.mode : 'color'
      const firstPoint = Array.isArray(raw.points) && raw.points[0] !== null && typeof raw.points[0] === 'object'
        ? /** @type {Record<string, unknown>} */ (raw.points[0])
        : undefined
      const region = raw.region !== null && typeof raw.region === 'object' && !Array.isArray(raw.region) ? raw.region : undefined
      const candidates = [raw.location, firstPoint?.location, region?.location]
      const location = candidates.find(value => typeof value === 'string' && value.trim() !== '')
      return { card: 'generic', title: `Pick color (${mode})${location === undefined ? '' : ` · ${location.trim()}`}`, kind: 'read' }
    },
    async execute(rawArgs, exec) {
      const args = parseArgs(rawArgs)
      // 只有相对路径才需要解析会话工作目录；绝对路径、附件 id 与省略 image
      // 都不应因工作目录服务不可用而被连坐。
      const cwd = args.image?.kind === 'path' && !isAbsolute(args.image.path) ? await resolveCwd(exec) : process.cwd()
      const agentId = exec?.agent?.id
      const session = typeof agentId === 'string' ? sessionImages?.get(agentId) : undefined
      const image = await resolveImage(args.image, cwd, session)
      const sha256 = createHash('sha256').update(image.buffer).digest('hex')
      const format = sniffFormat(image.buffer)
      if (format === 'unknown') {
        throw new ColorPickerError(
          'UNSUPPORTED_IMAGE_FORMAT',
          `File at "${image.path}" is not a supported PNG, JPEG, WebP, or GIF image.`,
          { path: image.path },
        )
      }
      let decoded
      try {
        decoded = await decodeImage(image.buffer)
      } catch (error) {
        throw new ColorPickerError(
          'INVALID_IMAGE',
          `Unable to decode ${format.toUpperCase()} image at "${image.path}": ${error instanceof Error ? error.message : String(error)}`,
          { path: image.path },
        )
      }
      const { width, height, data } = decoded

      const value = {
        image: {
          path: image.path,
          resolved_path: image.path,
          sha256,
          width,
          height,
          format,
          source: image.source,
          ...(image.modified === undefined ? {} : { age: describeAge(image.modified) }),
        },
        mode: args.mode,
        ...(args.location === undefined ? {} : { location: args.location }),
      }

      if (args.mode === 'point') {
        value.points = args.points.map((point, index) => {
          const { x, y } = pointToPixel(point, width, height, args.coords, index)
          return {
            x,
            y,
            location: point.location ?? args.location ?? `取色点 ${index + 1}`,
            ...describeColor(pixelAt(data, width, height, x, y)),
          }
        })
      }

      let sampled
      if (args.mode === 'region' || args.mode === 'palette') {
        const rect = clampRect(
          args.region === undefined
            ? { x: 0, y: 0, width, height }
            : regionToRect(args.region, width, height, args.coords),
          width,
          height,
        )
        if (rect.width === 0 || rect.height === 0) {
          throw new Error('The region falls outside the image or is empty.')
        }
        sampled = rect
        const stats = regionStats(data, width, height, rect)
        if (stats.samples === 0) {
          throw new ColorPickerError(
            'NO_VISIBLE_PIXELS',
            `The sampled ${args.mode === 'palette' ? 'image area' : 'region'} contains only fully transparent pixels, so it has no visible color to report.`,
            { path: image.path, x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          )
        }
        const note = transparencyNote(stats.opaqueRatio, stats.visibleRatio)
        value.region = {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          location: args.region?.location ?? args.location ?? (args.region === undefined ? '整张图' : '选区'),
          meanName: colorName(stats.mean).zh,
          meanNameEn: colorName(stats.mean).en,
          mean: toHex(stats.mean),
          meanHexA: toHexA(stats.mean),
          meanAlpha: stats.mean.a,
          medianName: colorName(stats.median).zh,
          medianNameEn: colorName(stats.median).en,
          median: toHex(stats.median),
          medianHexA: toHexA(stats.median),
          medianAlpha: stats.median.a,
          medianRgb: toRgbString(stats.median),
          medianHsl: toHslString(stats.median),
          minName: colorName(stats.min).zh,
          minNameEn: colorName(stats.min).en,
          min: toHex(stats.min),
          minHexA: toHexA(stats.min),
          minRgb: toRgbString(stats.min),
          minHsl: toHslString(stats.min),
          maxName: colorName(stats.max).zh,
          maxNameEn: colorName(stats.max).en,
          max: toHex(stats.max),
          maxHexA: toHexA(stats.max),
          maxRgb: toRgbString(stats.max),
          maxHsl: toHslString(stats.max),
          spread: stats.spread,
          samples: stats.samples,
          visibleRatio: stats.visibleRatio,
          opaqueRatio: stats.opaqueRatio,
          fullyOpaqueSamples: stats.fullyOpaqueSamples,
          rgb: toRgbString(stats.mean),
          hsl: toHslString(stats.mean),
          ...(note === undefined ? {} : { note }),
        }
      }

      if (args.mode === 'palette' || args.mode === 'region') {
        const rect = sampled ?? { x: 0, y: 0, width, height }
        const paletteLocation = value.region.location
        value.palette = dominantColors(data, width, height, rect, { count: args.count }).map((entry) => {
          const name = colorName(entry.color)
          return {
            location: paletteLocation,
            colorName: name.zh,
            colorNameEn: name.en,
            hex: entry.hex,
            ...(entry.color.a === 255 ? {} : { hexA: toHexA(entry.color), alpha: entry.color.a }),
            share: Math.round(entry.share * 10_000) / 10_000,
            rgb: toRgbString(entry.color),
            hsl: toHslString(entry.color),
            pixels: entry.pixels,
          }
        })
      }

      if (args.mode === 'grid') {
        const columns = args.columns
        const rows = args.rows
        const columnEdges = Array.from({ length: columns + 1 }, (_, index) => Math.floor((index * width) / columns))
        const rowEdges = Array.from({ length: rows + 1 }, (_, index) => Math.floor((index * height) / rows))
        const cellWidth = Math.ceil(width / columns)
        const cellHeight = Math.ceil(height / rows)
        const matrix = []
        const names = []
        const namesEn = []
        for (let row = 0; row < rows; row += 1) {
          const cells = []
          const cellNames = []
          const cellNamesEn = []
          for (let column = 0; column < columns; column += 1) {
            const rect = clampRect(
              {
                x: columnEdges[column],
                y: rowEdges[row],
                width: columnEdges[column + 1] - columnEdges[column],
                height: rowEdges[row + 1] - rowEdges[row],
              },
              width,
              height,
            )
            if (rect.width === 0 || rect.height === 0) {
              cells.push('------')
              cellNames.push('无')
              cellNamesEn.push('none')
              continue
            }
            const stats = regionStats(data, width, height, rect)
            if (stats.samples === 0) {
              cells.push('------')
              cellNames.push('无')
              cellNamesEn.push('none')
              continue
            }
            const mean = stats.mean
            const name = colorName(mean)
            cells.push(toHex(mean))
            cellNames.push(name.zh)
            cellNamesEn.push(name.en)
          }
          matrix.push(cells)
          names.push(cellNames)
          namesEn.push(cellNamesEn)
        }
        value.grid = {
          columns,
          rows,
          cellWidth,
          cellHeight,
          columnEdges,
          rowEdges,
          location: args.location ?? '整张图',
          matrix,
          names,
          namesEn,
        }
      }

      value.report = buildReportRows(value)
      return value
    },
  }
}

/**
 * 注册工具、提示词和面板开关。
 * @param {any} ctx
 */
export function apply(ctx) {
  /** 每个会话最近一次观察到的用户图片；用于回答省略 image 的调用，避免读到别的会话。 */
  const sessionImages = new Map()
  ctx.effect(() => ctx.on('agent/pre-step', async (event, next) => {
    const decision = await next()
    if (decision?.kind !== 'enter' || event?.signal?.aborted) return decision
    const attachments = ctx.get('attachments')
    const agentId = event?.agent?.id
    const messages = Array.isArray(event?.messages) ? event.messages : []
    if (typeof agentId === 'string') {
      let state = sessionImages.get(agentId)
      if (state === undefined) {
        state = { latest: undefined, signature: undefined }
        sessionImages.set(agentId, state)
      }
      // 只在新消息带来新图片时更新时间，避免同一张历史图片被每一步重复刷新 age。
      for (let index = messages.length - 1; index >= 0; index -= 1) {
        const entries = describeAttachedImages([messages[index]], { attachments })
        if (entries.length === 0) continue
        const latestEntry = entries[entries.length - 1]
        const signature = `${String(messages[index]?.id ?? index)}|${latestEntry.sha256}|${latestEntry.path ?? ''}`
        if (state.signature !== signature) {
          state.signature = signature
          state.latest = {
            ...(latestEntry.path === undefined ? {} : { path: latestEntry.path }),
            attachmentId: latestEntry.attachmentId,
            modified: Date.now(),
          }
        }
        break
      }
    }
    try {
      const notice = createAttachmentContextMessage(messages, { attachments })
      return notice === undefined ? decision : insertContextBeforeSnapshots(decision, notice)
    } catch {
      return decision
    }
  }), 'color-picker: attach user image metadata to the step')

  const prompts = ctx.get('systemPrompt')
  const definition = createDefinition(ctx, sessionImages)

  ctx.effect(() => {
    const disposeTool = ctx.tools.register(definition)
    const disposePrompt = prompts !== undefined
      ? prompts.section({
          name: 'color-picker',
          order: 120,
          text: 'pick_color reads exact pixel colors. Call it FIRST, before any visual guess or manual description, when the user '
            + 'explicitly asks to test/use the picker or this plugin, asks to analyze or extract the colors of an attached image, '
            + 'or says colors were extracted for them; when the user says to test, call the tool and report the returned exact '
            + 'values/table directly instead of substituting your own visual impression. Also call it when the user explicitly asks '
            + 'for a color, a hex code, or a palette from an image. An attached '
            + 'screenshot alone, with only a request about what it shows or a comment on its content and no color/test request, '
            + 'may be answered from the picture without calling this tool. When the user refers to a '
            + 'specific image, pass that image\'s exact path (extensionless canonical attachment paths are supported). An '
            + 'explicit image source never falls back to the latest upload. Verify the returned resolved_path, dimensions, '
            + 'and sha256 against the intended image; if they differ, treat the call as failed and do not report its colors. '
            + 'When reporting colors, verify every intended sample first. Describe each color by a complete natural-language '
            + 'location expression, never by raw pixel coordinates. Build the expression from visible anchors: refer to the '
            + 'larger structure or part, the spatial relation, and the specific target; add a distinguishing detail when needed. '
            + 'If a small book lies on the roof, do not say just "书" or "屋顶": say "屋顶上那本书" or, if precision is needed, '
            + '"屋顶左侧那本红色封面的书". On a house, use this pattern for nested, attached, or adjacent targets: '
            + '"屋顶上那本书", "烟囱旁那棵树", "门左边那扇窗", "屋檐下那只风铃"; in English say "the book on the roof". Use the exact '
            + 'full phrase when the target is itself a main part such as "屋顶". Before sampling an image with recognisable '
            + 'objects or structure, inspect it and pass each target\'s full location description to pick_color '
            + '(points[].location, region.location, or top-level location for palette/grid), such as "屋顶上那本书". '
            + 'For plain color cards or abstract images use natural positional labels such as "第2个色块（左起）", "背景", or "左上区域". '
            + 'Grid results are a coarse locating map, not final color reports: do not present grid cells as the complete '
            + 'five-column table; after using grid to locate targets, call point, region, or palette with full location '
            + 'descriptions for the final verified report. '
            + 'Then present the verified point, region, and palette colors as a Markdown table with five columns: location description, approximate color '
            + 'name, HEX, RGB, and HSL (use localized headers such as "位置描述 | 颜色名称 | HEX | RGB | HSL" for Chinese users). '
            + 'Give one row per color, including the background if mentioned. Keep the full location description and approximate '
            + 'color name in the same row as exact HEX, RGB, and HSL values; never omit RGB or HSL. When describing a color in prose, '
            + 'also use the full location phrase, for example "屋顶上那本书的颜色是红色" (or "屋顶上那本书是红色"), not a bare "屋顶是红色" '
            + 'when the color belongs to a smaller object on it. Do not put raw coordinates in the table or lead with them; include '
            + 'coordinates only when the user asks to locate, verify, or debug. Tell the user that color names are approximate '
            + 'while HEX/RGB/HSL are exact.',
        })
      : null
    return () => {
      if (disposePrompt !== null) disposePrompt()
      disposeTool()
    }
  }, 'color-picker: pick_color')
}
