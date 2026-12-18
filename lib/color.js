/**
 * 在解码后的 RGBA 像素上做色彩换算与采样。
 *
 * 交给模型的每个数值都来自真实像素字节：不猜、不在感知空间里平均，
 * 以免把答案带偏。区域统计用 256 个直方图桶一趟扫完，4K 截图也不贵，
 * 更不会把几百万个参数摊开导致爆栈。
 */

/**
 * @typedef {{ r: number, g: number, b: number, a: number }} Rgba
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/**
 * 把一个 8 位通道值格式化成两位大写十六进制。
 * @param {number} value
 * @returns {string}
 */
const hex2 = (value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0').toUpperCase()

/**
 * 标准 `#RRGGBB` 写法。
 * @param {Rgba} color
 * @returns {string}
 */
export function toHex(color) {
  return `#${hex2(color.r)}${hex2(color.g)}${hex2(color.b)}`
}

/**
 * 像素不是完全不透明时，补成 `#RRGGBBAA`。
 * @param {Rgba} color
 * @returns {string}
 */
export function toHexA(color) {
  return color.a === 255 ? toHex(color) : `${toHex(color)}${hex2(color.a)}`
}

/**
 * `rgb()` / `rgba()` 写法；不透明时不写多余的 alpha。
 * @param {Rgba} color
 * @returns {string}
 */
export function toRgbString(color) {
  return color.a === 255
    ? `rgb(${color.r}, ${color.g}, ${color.b})`
    : `rgba(${color.r}, ${color.g}, ${color.b}, ${(color.a / 255).toFixed(3)})`
}

/**
 * HSL：色相 0–360，饱和度与亮度是百分比。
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
 * HSL 字符串写法。
 * @param {Rgba} color
 * @returns {string}
 */
export function toHslString(color) {
  const { h, s, l } = toHsl(color)
  return `hsl(${h}, ${s}%, ${l}%)`
}

/**
 * 把矩形裁到图片范围内，并把负的宽高归一化。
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
 * 取一个像素。
 * @param {Uint8Array} data RGBA 字节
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
 * 从直方图里取标准中位数：奇数取中间样本，偶数取中间两个样本的平均并四舍五入。
 * @param {Uint32Array} histogram
 * @param {number} count
 * @returns {number}
 */
function histogramMedian(histogram, count) {
  const firstRank = Math.floor((count + 1) / 2)
  const lastRank = Math.floor(count / 2) + 1
  let firstValue = 255
  let lastValue = 255
  let seen = 0
  let foundFirst = false
  for (let value = 0; value < 256; value += 1) {
    seen += histogram[value]
    if (!foundFirst && seen >= firstRank) {
      firstValue = value
      foundFirst = true
    }
    if (seen >= lastRank) {
      lastValue = value
      break
    }
  }
  return firstRank === lastRank ? firstValue : Math.round((firstValue + lastValue) / 2)
}

/**
 * 一个区域的算术均值、中位数和各通道跨度。
 *
 * 求均值时跳过全透明像素，免得图标的透明边角把颜色拉黑。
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
  const histA = new Uint32Array(256)
  let sumR = 0
  let sumG = 0
  let sumB = 0
  let sumA = 0
  let count = 0
  let opaqueCount = 0
  let total = 0
  let minR = 255
  let maxR = 0
  let minG = 255
  let maxG = 0
  let minB = 255
  let maxB = 0
  let minA = 255
  let maxA = 0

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
        histA[alpha] += 1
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
        if (alpha < minA) minA = alpha
        if (alpha > maxA) maxA = alpha
        if (alpha === 255) opaqueCount += 1
        count += 1
      }
      offset += 4
    }
  }

  if (count === 0) {
    const blank = { r: 0, g: 0, b: 0, a: 0 }
    return { mean: blank, median: blank, min: blank, max: blank, samples: 0, spread: 0, opaqueRatio: 0, visibleRatio: 0, fullyOpaqueSamples: 0 }
  }

  const alpha = Math.round(sumA / count)
  return {
    mean: { r: Math.round(sumR / count), g: Math.round(sumG / count), b: Math.round(sumB / count), a: alpha },
    median: {
      r: histogramMedian(histR, count),
      g: histogramMedian(histG, count),
      b: histogramMedian(histB, count),
      a: histogramMedian(histA, count),
    },
    min: { r: minR, g: minG, b: minB, a: minA },
    max: { r: maxR, g: maxG, b: maxB, a: maxA },
    samples: count,
    spread: Math.max(maxR - minR, maxG - minG, maxB - minB),
    opaqueRatio: total === 0 ? 0 : opaqueCount / total,
    visibleRatio: total === 0 ? 0 : count / total,
    fullyOpaqueSamples: opaqueCount,
  }
}

/**
 * 用分桶投票取一个区域的主色。
 *
 * 每个像素投给一个「每通道 5 位」的桶，返回的颜色是投这个桶的像素的均值，
 * 所以照片渐变给出的是有代表性的颜色，而不是桶中心那几个值。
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
  const alphaSums = new Float64Array(bucketCount)
  const votes = new Uint32Array(bucketCount)
  let total = 0

  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    let offset = (y * width + rect.x) * 4
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      const alpha = data[offset + 3]
      if (alpha !== 0) {
        const r = data[offset]
        const g = data[offset + 1]
        const b = data[offset + 2]
        const index = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
        sums[index * 3] += r
        sums[index * 3 + 1] += g
        sums[index * 3 + 2] += b
        votes[index] += 1
        alphaSums[index] += alpha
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

  const clusters = []
  for (const index of ranked) {
    const n = votes[index]
    const bucket = {
      r: Math.round(sums[index * 3] / n),
      g: Math.round(sums[index * 3 + 1] / n),
      b: Math.round(sums[index * 3 + 2] / n),
    }
    let nearest = null
    let nearestDistance = 12
    for (const cluster of clusters) {
      const color = {
        r: Math.round(cluster.sumR / cluster.pixels),
        g: Math.round(cluster.sumG / cluster.pixels),
        b: Math.round(cluster.sumB / cluster.pixels),
      }
      const distance = Math.sqrt(
        (color.r - bucket.r) ** 2 + (color.g - bucket.g) ** 2 + (color.b - bucket.b) ** 2,
      )
      if (distance < nearestDistance) {
        nearest = cluster
        nearestDistance = distance
      }
    }
    if (nearest !== null) {
      // 近色桶并入已有簇，票数与像素不能凭空消失。
      nearest.sumR += sums[index * 3]
      nearest.sumG += sums[index * 3 + 1]
      nearest.sumB += sums[index * 3 + 2]
      nearest.sumA += alphaSums[index]
      nearest.pixels += n
      continue
    }
    if (clusters.length >= wanted) continue
    clusters.push({
      sumR: sums[index * 3],
      sumG: sums[index * 3 + 1],
      sumB: sums[index * 3 + 2],
      sumA: alphaSums[index],
      pixels: n,
    })
  }
  return clusters.map((cluster) => {
    const color = {
      r: Math.round(cluster.sumR / cluster.pixels),
      g: Math.round(cluster.sumG / cluster.pixels),
      b: Math.round(cluster.sumB / cluster.pixels),
      a: Math.round(cluster.sumA / cluster.pixels),
    }
    return { color, hex: toHex(color), share: cluster.pixels / total, pixels: cluster.pixels }
  }).sort((a, b) => b.pixels - a.pixels)
}

/**
 * 给模型的一句透明度说明；全部完全不透明时不返回。
 * @param {number} opaqueRatio 完全不透明像素占采样总像素的比例
 * @param {number} [visibleRatio] 非全透明像素比例，默认与 opaqueRatio 相同
 * @returns {string | undefined}
 */
export function transparencyNote(opaqueRatio, visibleRatio = opaqueRatio) {
  if (opaqueRatio >= 1) return undefined
  const opaquePercent = Math.round(opaqueRatio * 1000) / 10
  const parts = [`${opaquePercent}% of the sampled pixels are fully opaque.`]
  if (visibleRatio < 1) parts.push('Fully transparent pixels are excluded from averages and dominant colors.')
  if (visibleRatio > opaqueRatio) parts.push('Semi-transparent pixels are included and retain their alpha.')
  return parts.join(' ')
}
