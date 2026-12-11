/**
 * Color conversions and sampling over decoded RGBA pixels.
 *
 * Every value returned to the model derives from actual pixel bytes: no
 * perception, no averaging in a perceptual space that would shift the answer.
 * Region statistics run in one pass over a 256-bin histogram so a full-screen
 * 4K screenshot stays cheap and never spreads millions of arguments.
 */

/**
 * @typedef {{ r: number, g: number, b: number, a: number }} Rgba
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/**
 * Format one 8-bit channel value as two upper-case hex digits.
 * @param {number} value
 * @returns {string}
 */
const hex2 = (value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0').toUpperCase()

/**
 * Canonical `#RRGGBB` for one color.
 * @param {Rgba} color
 * @returns {string}
 */
export function toHex(color) {
  return `#${hex2(color.r)}${hex2(color.g)}${hex2(color.b)}`
}

/**
 * Canonical `#RRGGBBAA` when the pixel is not fully opaque.
 * @param {Rgba} color
 * @returns {string}
 */
export function toHexA(color) {
  return color.a === 255 ? toHex(color) : `${toHex(color)}${hex2(color.a)}`
}

/**
 * `rgb()` or `rgba()` notation.
 * @param {Rgba} color
 * @returns {string}
 */
export function toRgbString(color) {
  return color.a === 255
    ? `rgb(${color.r}, ${color.g}, ${color.b})`
    : `rgba(${color.r}, ${color.g}, ${color.b}, ${(color.a / 255).toFixed(3)})`
}

/**
 * HSL with 0–360 hue and 0–100 percentages.
 * @param {Rgba} color
 * @returns {{ h: number, s: number, l: number }}
 */
export function toHsl(color) {
  const r = color.r / 255
  const g = color.g / 255
  const b = color.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 1000) / 10 }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / d + 2) / 6
  else h = ((r - g) / d + 4) / 6
  return {
    h: Math.round(h * 3600) / 10,
    s: Math.round(s * 1000) / 10,
    l: Math.round(l * 1000) / 10,
  }
}

/**
 * HSL notation string.
 * @param {Rgba} color
 * @returns {string}
 */
export function toHslString(color) {
  const { h, s, l } = toHsl(color)
  return `hsl(${h}, ${s}%, ${l}%)`
}

/**
 * Relative luminance (WCAG) for contrast advice.
 * @param {Rgba} color
 * @returns {number}
 */
export function luminance(color) {
  const channel = (value) => {
    const v = value / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
}

/**
 * Clamp one rectangle to the image and normalize negative sizes.
 * @param {Rect} rect
 * @param {number} width
 * @param {number} height
 * @returns {Rect}
 */
export function clampRect(rect, width, height) {
  const x1 = clamp(Math.round(rect.x), 0, width)
  const y1 = clamp(Math.round(rect.y), 0, height)
  const x2 = clamp(Math.round(rect.x + rect.width), 0, width)
  const y2 = clamp(Math.round(rect.y + rect.height), 0, height)
  const left = Math.min(x1, x2)
  const top = Math.min(y1, y2)
  return { x: left, y: top, width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }
}

/**
 * Read one pixel.
 * @param {Uint8Array} data RGBA bytes
 * @param {number} width
 * @param {number} height
 * @param {number} x
 * @param {number} y
 * @returns {Rgba}
 */
export function pixelAt(data, width, height, x, y) {
  const px = clamp(Math.round(x), 0, width - 1)
  const py = clamp(Math.round(y), 0, height - 1)
  const offset = (py * width + px) * 4
  return { r: data[offset], g: data[offset + 1], b: data[offset + 2], a: data[offset + 3] }
}

/**
 * Pick the value at the middle of a histogram.
 * @param {Uint32Array} histogram
 * @param {number} half
 * @returns {number}
 */
function histogramMedian(histogram, half) {
  let seen = 0
  for (let value = 0; value < 256; value += 1) {
    seen += histogram[value]
    if (seen > half) return value
  }
  return 255
}

/**
 * Arithmetic mean, median, and per-channel spread of one region.
 *
 * Averages ignore fully transparent pixels so an icon's transparent corners do
 * not darken the answer.
 * @param {Uint8Array} data
 * @param {number} width
 * @param {number} height
 * @param {Rect} rect
 * @returns {{
 *   mean: Rgba,
 *   median: Rgba,
 *   min: Rgba,
 *   max: Rgba,
 *   samples: number,
 *   spread: number,
 *   opaqueRatio: number,
 * }}
 */
export function regionStats(data, width, height, rect) {
  const histR = new Uint32Array(256)
  const histG = new Uint32Array(256)
  const histB = new Uint32Array(256)
  let sumR = 0
  let sumG = 0
  let sumB = 0
  let sumA = 0
  let count = 0
  let total = 0
  let minR = 255
  let maxR = 0
  let minG = 255
  let maxG = 0
  let minB = 255
  let maxB = 0

  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    let offset = (y * width + rect.x) * 4
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      total += 1
      const alpha = data[offset + 3]
      if (alpha !== 0) {
        const r = data[offset]
        const g = data[offset + 1]
        const b = data[offset + 2]
        histR[r] += 1
        histG[g] += 1
        histB[b] += 1
        sumR += r
        sumG += g
        sumB += b
        sumA += alpha
        if (r < minR) minR = r
        if (r > maxR) maxR = r
        if (g < minG) minG = g
        if (g > maxG) maxG = g
        if (b < minB) minB = b
        if (b > maxB) maxB = b
        count += 1
      }
      offset += 4
    }
  }

  if (count === 0) {
    const blank = { r: 0, g: 0, b: 0, a: 0 }
    return { mean: blank, median: blank, min: blank, max: blank, samples: 0, spread: 0, opaqueRatio: 0 }
  }

  const half = count / 2
  const alpha = Math.round(sumA / count)
  return {
    mean: { r: Math.round(sumR / count), g: Math.round(sumG / count), b: Math.round(sumB / count), a: alpha },
    median: {
      r: histogramMedian(histR, half),
      g: histogramMedian(histG, half),
      b: histogramMedian(histB, half),
      a: alpha,
    },
    min: { r: minR, g: minG, b: minB, a: alpha },
    max: { r: maxR, g: maxG, b: maxB, a: alpha },
    samples: count,
    spread: Math.max(maxR - minR, maxG - minG, maxB - minB),
    opaqueRatio: total === 0 ? 0 : count / total,
  }
}

/**
 * Dominant colors of one region by bucket vote.
 *
 * Each pixel votes for a 5-bit-per-channel bucket; the returned color is the
 * mean of the pixels that chose that bucket, so a photographic gradient yields
 * representative colors instead of bucket centers.
 * @param {Uint8Array} data
 * @param {number} width
 * @param {number} height
 * @param {Rect} rect
 * @param {{ count?: number }} [options]
 * @returns {{ color: Rgba, hex: string, share: number, pixels: number }[]}
 */
export function dominantColors(data, width, height, rect, options = {}) {
  const wanted = Math.max(1, Math.min(options.count ?? 6, 32))
  const bucketCount = 32 * 32 * 32
  const sums = new Float64Array(bucketCount * 3)
  const votes = new Uint32Array(bucketCount)
  let total = 0

  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    let offset = (y * width + rect.x) * 4
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      if (data[offset + 3] !== 0) {
        const r = data[offset]
        const g = data[offset + 1]
        const b = data[offset + 2]
        const index = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
        sums[index * 3] += r
        sums[index * 3 + 1] += g
        sums[index * 3 + 2] += b
        votes[index] += 1
        total += 1
      }
      offset += 4
    }
  }
  if (total === 0) return []

  const ranked = []
  for (let index = 0; index < bucketCount; index += 1) {
    if (votes[index] === 0) continue
    ranked.push(index)
  }
  ranked.sort((a, b) => votes[b] - votes[a])

  const picked = []
  for (const index of ranked) {
    const n = votes[index]
    const color = {
      r: Math.round(sums[index * 3] / n),
      g: Math.round(sums[index * 3 + 1] / n),
      b: Math.round(sums[index * 3 + 2] / n),
      a: 255,
    }
    const near = picked.some((existing) => {
      const distance = Math.sqrt(
        (existing.color.r - color.r) ** 2 + (existing.color.g - color.g) ** 2 + (existing.color.b - color.b) ** 2,
      )
      return distance < 12
    })
    if (near) continue
    picked.push({ color, hex: toHex(color), share: n / total, pixels: n })
    if (picked.length >= wanted) break
  }
  return picked
}

/**
 * Transparent-background sanity note for the model.
 * @param {number} opaqueRatio
 * @returns {string | undefined}
 */
export function transparencyNote(opaqueRatio) {
  if (opaqueRatio >= 1) return undefined
  const percent = Math.round(opaqueRatio * 1000) / 10
  return `${percent}% of the sampled pixels are opaque; fully transparent pixels are excluded from averages.`
}
