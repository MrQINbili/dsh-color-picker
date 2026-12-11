/**
 * Host half of the color picker: a `pick_color` tool that reads real pixel
 * values from a screenshot instead of letting the model guess a shade.
 *
 * Everything runs locally; no image leaves the machine.
 */

import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { describeAge, latestAttachmentImage } from './lib/attachments.js'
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
import { decodeImage } from './lib/image.js'

/** Services this plugin needs before it activates. */
export const inject = ['tools']

/** Recent user text per session, used to decide whether a color was actually requested. */
const recentUserText = new Map()

/** Words that mean the user wants a color value, not a description of the picture. */
const COLOR_INTENT = /(颜色|色值|色号|取色|吸色|吸管|配色|主色|色调|色相|色差|背景色|文字色|描边色|填充色|hex|rgb|rgba|hsl|hsla|color|colour|palette|tint|shade|#[0-9a-f]{3,8}\b)/i

/**
 * Remember what the user last asked for.
 * @param {string} agentId
 * @param {readonly any[]} messages
 */
function recordUserText(agentId, messages) {
  if (typeof agentId !== 'string' || !Array.isArray(messages)) return
  const texts = []
  for (let index = messages.length - 1; index >= 0 && texts.length < 5; index -= 1) {
    const message = messages[index]
    if (message === null || typeof message !== 'object' || message.role !== 'user') continue
    const content = Array.isArray(message.content) ? message.content : []
    const text = content
      .filter((block) => block !== null && typeof block === 'object' && block.type === 'text')
      .map((block) => String(block.text ?? ''))
      .join('\n')
      .trim()
    if (text !== '') texts.unshift(text)
  }
  if (texts.length > 0) recentUserText.set(agentId, texts)
}

/** Default number of dominant colors. */
const DEFAULT_COUNT = 6
/** Default grid resolution for the overview mode. */
const DEFAULT_GRID = 8
/** Upper bound on a single grid side. */
const MAX_GRID = 24

/**
 * Build one color record for the model.
 * @param {{ r: number, g: number, b: number, a: number }} color
 * @returns {Record<string, unknown>}
 */
function describeColor(color) {
  const record = {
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
 * Resolve the requested image to bytes on disk.
 * @param {string | undefined} requested
 * @param {string} cwd
 * @returns {Promise<{ path: string, buffer: Buffer, source: string, modified?: number }>}
 */
async function resolveImage(requested, cwd) {
  if (requested !== undefined && requested.trim() !== '') {
    const trimmed = requested.trim()
    const candidates = isAbsolute(trimmed) ? [trimmed] : [resolve(cwd, trimmed), trimmed]
    for (const candidate of candidates) {
      try {
        const info = await stat(candidate)
        if (!info.isFile()) continue
        return { path: candidate, buffer: await readFile(candidate), source: 'path', modified: info.mtimeMs }
      } catch {}
    }
    throw new Error(`No readable image at "${trimmed}".`)
  }
  const latest = await latestAttachmentImage()
  if (latest === undefined) {
    throw new Error(
      'No image path was given and the attachment store holds no stored image. '
      + 'Pass the screenshot path, for example "/tmp/shot.png".',
    )
  }
  return { path: latest.path, buffer: await readFile(latest.path), source: 'attachment', modified: latest.modified }
}

/**
 * Translate model-supplied coordinates into pixels.
 * @param {number} value
 * @param {number} extent
 * @param {'pixel' | 'relative'} space
 * @returns {number}
 */
function toPixel(value, extent, space) {
  if (space === 'relative') return Math.round(value * (extent - 1))
  return Math.round(value)
}

/**
 * Translate a 0–1 length into pixels.
 * @param {number} value
 * @param {number} extent
 * @param {'pixel' | 'relative'} space
 * @returns {number}
 */
function toLength(value, extent, space) {
  if (space === 'relative') return Math.round(value * extent)
  return Math.round(value)
}

/**
 * Validate and normalize the tool arguments.
 * @param {unknown} raw
 * @returns {{
 *   image: string | undefined,
 *   mode: 'point' | 'region' | 'palette' | 'grid',
 *   points: { x: number, y: number }[],
 *   region: { x: number, y: number, width: number, height: number } | undefined,
 *   coords: 'pixel' | 'relative',
 *   count: number,
 *   columns: number,
 *   rows: number,
 * }}
 */
function parseArgs(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Arguments must be an object.')
  const args = /** @type {Record<string, unknown>} */ (raw)
  const image = typeof args.image === 'string' ? args.image : undefined
  const coords = args.coords === 'relative' ? 'relative' : 'pixel'

  const points = []
  if (Array.isArray(args.points)) {
    for (const entry of args.points) {
      if (entry === null || typeof entry !== 'object') throw new Error('Each point needs numeric x and y.')
      const point = /** @type {Record<string, unknown>} */ (entry)
      const x = Number(point.x)
      const y = Number(point.y)
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Each point needs numeric x and y.')
      points.push({ x, y })
    }
  }

  let region
  if (args.region !== null && typeof args.region === 'object') {
    const raw = /** @type {Record<string, unknown>} */ (args.region)
    const x = Number(raw.x)
    const y = Number(raw.y)
    const width = Number(raw.width)
    const height = Number(raw.height)
    if ([x, y, width, height].some((value) => !Number.isFinite(value))) {
      throw new Error('A region needs numeric x, y, width, and height.')
    }
    if (width === 0 || height === 0) throw new Error('A region needs a non-zero width and height.')
    region = { x, y, width, height }
  }

  let mode = args.mode
  if (mode !== 'point' && mode !== 'region' && mode !== 'palette' && mode !== 'grid') {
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

  return { image, mode, points, region, coords, count, columns, rows }
}

/**
 * Format a compact model-facing summary of one tool result.
 * @param {Record<string, any>} value
 * @returns {string}
 */
function formatValue(value) {
  const lines = []
  const image = value.image
  const provenance = image.source === 'attachment'
    ? `latest uploaded image${image.age === undefined ? '' : `, ${image.age}`}`
    : 'explicit path'
  lines.push(`Image ${image.width}×${image.height} ${String(image.format).toUpperCase()} (${provenance})`)
  lines.push(image.path)

  for (const point of value.points ?? []) {
    lines.push(
      `Point (${point.x}, ${point.y}): ${point.hex}${point.hexA === undefined ? '' : ` / ${point.hexA}`}`
      + ` · ${point.rgb} · ${point.hsl}`,
    )
  }

  if (value.region !== undefined) {
    const region = value.region
    lines.push(
      `Region ${region.width}×${region.height} at (${region.x}, ${region.y}): `
      + `mean ${region.mean} · median ${region.median} · spread ${region.spread}/255 · ${region.samples} px`,
    )
    if (region.note !== undefined) lines.push(`Note: ${region.note}`)
  }

  if (Array.isArray(value.palette) && value.palette.length > 0) {
    lines.push('Dominant colors:')
    value.palette.forEach((entry, index) => {
      lines.push(`  ${index + 1}. ${entry.hex}  ${(entry.share * 100).toFixed(1)}%  ${entry.rgb}`)
    })
  }

  if (value.grid !== undefined) {
    const grid = value.grid
    lines.push(`Grid ${grid.columns}×${grid.rows}, cell ${grid.cellWidth}×${grid.cellHeight} px, row 0 is the top:`)
    grid.matrix.forEach((row, index) => {
      lines.push(`  r${index}: ${row.join(' ')}`)
    })
  }

  return lines.join('\n')
}

/**
 * Create the tool definition, bound to the plugin context.
 * @param {any} ctx
 */
function createDefinition(ctx) {
  /**
   * Resolve the session workspace so relative paths mean what the user sees.
   * @param {{ agent?: { id: string } }} exec
   * @returns {Promise<string>}
   */
  async function resolveCwd(exec) {
    const service = ctx.get('workingDirectory')
    if (service === undefined || exec.agent === undefined) return process.cwd()
    try {
      return await service.ensure(exec.agent, undefined)
    } catch {
      return process.cwd()
    }
  }

  return {
    name: 'pick_color',
    description:
      'Read exact pixel colors from a screenshot or image file: hex, rgb, hsl, region averages, and dominant colors. '
      + 'Call it only when the user explicitly asks for a color value — "what color is this button", "give me the hex", '
      + '"is this the same blue", "extract the palette". A screenshot on its own is not a request to sample colors: '
      + 'when the user asks what the image shows, comments on its content or layout, or merely attaches it, answer from '
      + 'the picture without calling this tool. '
      + 'Coordinates are pixels from the top-left of the image the tool reports; pass coords:"relative" with 0–1 values '
      + 'when the exact pixel position is uncertain.',
    parameters: {
      image: {
        type: 'string',
        description: 'Image path: absolute, or relative to the session workspace. Omit to read the most recent screenshot uploaded in this chat.',
      },
      mode: {
        type: 'string',
        enum: ['point', 'region', 'palette', 'grid'],
        description: 'point samples exact pixels; region summarizes a rectangle; palette lists dominant colors; grid returns one average color per cell as a coarse map. Defaults from the arguments given.',
      },
      points: {
        type: 'array',
        description: 'Pixels to sample in point mode.',
        items: {
          type: 'object',
          properties: {
            x: { type: 'number', required: true, description: 'Horizontal position.' },
            y: { type: 'number', required: true, description: 'Vertical position.' },
          },
        },
      },
      region: {
        type: 'object',
        description: 'Rectangle to summarize in region or palette mode.',
        properties: {
          x: { type: 'number', required: true, description: 'Left edge.' },
          y: { type: 'number', required: true, description: 'Top edge.' },
          width: { type: 'number', required: true, description: 'Width in pixels, or a 0–1 fraction with coords:"relative".' },
          height: { type: 'number', required: true, description: 'Height in pixels, or a 0–1 fraction with coords:"relative".' },
        },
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
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          image: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              width: { type: 'number' },
              height: { type: 'number' },
              format: { type: 'string' },
              source: { type: 'string' },
              age: { type: 'string' },
            },
          },
          mode: { type: 'string' },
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
      return { card: 'generic', title: `Pick color (${mode})`, kind: 'read' }
    },
    async execute(rawArgs, exec) {
      if (exec.agent !== undefined) {
        const texts = recentUserText.get(exec.agent.id)
        if (texts !== undefined && texts.length > 0 && !COLOR_INTENT.test(texts.join('\n'))) {
          throw new Error(
            'The user has not asked for a color value in this conversation. '
            + 'pick_color only runs when the user explicitly asks to read, extract, or compare colors. '
            + 'Answer from what you can see instead; if a color really matters, ask the user first.',
          )
        }
      }
      const args = parseArgs(rawArgs)
      const cwd = await resolveCwd(exec)
      const image = await resolveImage(args.image, cwd)
      const decoded = await decodeImage(image.buffer)
      const { width, height, data, format } = decoded

      const value = {
        image: {
          path: image.path,
          width,
          height,
          format,
          source: image.source,
          ...(image.modified === undefined ? {} : { age: describeAge(image.modified) }),
        },
        mode: args.mode,
      }

      if (args.mode === 'point') {
        value.points = args.points.map((point) => {
          const x = Math.min(Math.max(toPixel(point.x, width, args.coords), 0), width - 1)
          const y = Math.min(Math.max(toPixel(point.y, height, args.coords), 0), height - 1)
          return { x, y, ...describeColor(pixelAt(data, width, height, x, y)) }
        })
      }

      let sampled
      if (args.mode === 'region' || args.mode === 'palette') {
        const rect = clampRect(
          args.region === undefined
            ? { x: 0, y: 0, width, height }
            : {
                x: toPixel(args.region.x, width, args.coords),
                y: toPixel(args.region.y, height, args.coords),
                width: toLength(args.region.width, width, args.coords),
                height: toLength(args.region.height, height, args.coords),
              },
          width,
          height,
        )
        if (rect.width === 0 || rect.height === 0) {
          throw new Error('The region falls outside the image or is empty.')
        }
        sampled = rect
        const stats = regionStats(data, width, height, rect)
        const note = transparencyNote(stats.opaqueRatio)
        value.region = {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          mean: toHex(stats.mean),
          median: toHex(stats.median),
          min: toHex(stats.min),
          max: toHex(stats.max),
          spread: stats.spread,
          samples: stats.samples,
          rgb: toRgbString(stats.mean),
          hsl: toHslString(stats.mean),
          ...(note === undefined ? {} : { note }),
        }
      }

      if (args.mode === 'palette' || args.mode === 'region') {
        const rect = sampled ?? { x: 0, y: 0, width, height }
        value.palette = dominantColors(data, width, height, rect, { count: args.count }).map((entry) => ({
          hex: entry.hex,
          share: Math.round(entry.share * 10_000) / 10_000,
          rgb: toRgbString(entry.color),
          pixels: entry.pixels,
        }))
      }

      if (args.mode === 'grid') {
        const columns = args.columns
        const rows = args.rows
        const cellWidth = Math.max(1, Math.floor(width / columns))
        const cellHeight = Math.max(1, Math.floor(height / rows))
        const matrix = []
        for (let row = 0; row < rows; row += 1) {
          const cells = []
          for (let column = 0; column < columns; column += 1) {
            const rect = clampRect(
              { x: column * cellWidth, y: row * cellHeight, width: cellWidth, height: cellHeight },
              width,
              height,
            )
            if (rect.width === 0 || rect.height === 0) {
              cells.push('------')
              continue
            }
            cells.push(toHex(regionStats(data, width, height, rect).mean))
          }
          matrix.push(cells)
        }
        value.grid = { columns, rows, cellWidth, cellHeight, matrix }
      }

      return value
    },
  }
}

/**
 * Register the tool.
 * @param {any} ctx
 */
export function apply(ctx) {
  ctx.effect(() => ctx.on('agent/pre-step', async (event, next) => {
    try {
      recordUserText(event?.agent?.id, event?.messages ?? [])
    } catch {}
    return next()
  }), 'color-picker: track user intent')

  const prompts = ctx.get('systemPrompt')
  if (prompts !== undefined) {
    ctx.effect(() => prompts.section({
      name: 'color-picker',
      order: 120,
      text: 'pick_color reads exact pixel colors. Call it only when the user explicitly asks for a color, a hex code, '
        + 'or a palette from an image. An attached screenshot is not by itself a request to sample colors: if the user '
        + 'asks what the picture shows or comments on its content, answer without calling it.',
    }), 'color-picker: prompt section')
  }

  const definition = createDefinition(ctx)
  ctx.effect(() => ctx.tools.register(definition), 'color-picker: pick_color')
}
