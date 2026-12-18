/**
 * 把精确 RGB 映射成日常可理解的近似颜色名称。
 *
 * 十六进制和 RGB 是精确读数；名称只是帮助人快速理解的近似标签。
 * 在 CIE Lab 空间里找最接近的常用色锚点，比直接比 RGB 更符合人眼观感。
 */

const COLOR_ANCHORS = [
  ['#000000', '黑色', 'black'],
  ['#1E1E1E', '炭黑', 'charcoal'],
  ['#3B3B3B', '深灰', 'dark gray'],
  ['#666666', '深灰', 'dark gray'],
  ['#808080', '灰色', 'gray'],
  ['#999B9F', '中灰', 'medium gray'],
  ['#B8B8B8', '浅灰', 'light gray'],
  ['#D9D9D7', '浅灰', 'light gray'],
  ['#E8E8E5', '灰白', 'off-white'],
  ['#FFFFFF', '白色', 'white'],
  ['#D6D2C3', '暖米灰', 'warm beige gray'],
  ['#CBBFA8', '米色', 'beige'],
  ['#EFE4C8', '象牙米色', 'ivory beige'],
  ['#696259', '深灰褐', 'dark taupe'],
  ['#8B8680', '暖灰', 'warm gray'],
  ['#88764A', '橄榄棕', 'olive brown'],
  ['#8B6F47', '驼棕色', 'camel brown'],
  ['#8B5A2B', '棕色', 'brown'],
  ['#5C4033', '深棕色', 'dark brown'],
  ['#3E2723', '咖啡色', 'coffee brown'],
  ['#A0522D', '赭棕色', 'sienna brown'],
  ['#CD853F', '浅棕色', 'light brown'],
  ['#DEB887', '浅麦棕', 'wheat tan'],
  ['#D2B48C', '卡其米色', 'tan'],
  ['#F5DEB3', '小麦色', 'wheat'],
  ['#DAA520', '金棕色', 'goldenrod'],
  ['#B8860B', '暗金色', 'dark goldenrod'],
  ['#F0B334', '金黄色', 'golden yellow'],
  ['#FFD700', '金色', 'gold'],
  ['#FFFF00', '黄色', 'yellow'],
  ['#FFFFE0', '浅黄色', 'light yellow'],
  ['#FFA500', '橙色', 'orange'],
  ['#FF8C00', '深橙色', 'dark orange'],
  ['#FF6800', '亮橙色', 'vivid orange'],
  ['#FF4500', '橙红色', 'orange red'],
  ['#FF0000', '红色', 'red'],
  ['#DC143C', '绯红色', 'crimson'],
  ['#B22222', '砖红色', 'firebrick'],
  ['#8B0000', '深红色', 'dark red'],
  ['#FF7F50', '珊瑚橙', 'coral'],
  ['#FA8072', '鲑鱼粉', 'salmon'],
  ['#F08080', '浅珊瑚粉', 'light coral'],
  ['#FFC0CB', '粉红色', 'pink'],
  ['#FFB6C1', '浅粉色', 'light pink'],
  ['#FF69B4', '亮粉色', 'hot pink'],
  ['#FF1493', '深粉色', 'deep pink'],
  ['#C71585', '紫红色', 'medium violet red'],
  ['#FF00FF', '洋红色', 'magenta'],
  ['#800080', '紫色', 'purple'],
  ['#6A0DAD', '深紫色', 'deep purple'],
  ['#8A2BE2', '蓝紫色', 'blue violet'],
  ['#9370DB', '中紫色', 'medium purple'],
  ['#DDA0DD', '梅子紫', 'plum'],
  ['#E6E6FA', '薰衣草白', 'lavender'],
  ['#4B0082', '靛蓝色', 'indigo'],
  ['#000080', '海军蓝', 'navy'],
  ['#00008B', '深蓝色', 'dark blue'],
  ['#0000CD', '中蓝色', 'medium blue'],
  ['#0000FF', '蓝色', 'blue'],
  ['#1E90FF', '亮蓝色', 'bright blue'],
  ['#4169E1', '宝蓝色', 'royal blue'],
  ['#6495ED', '浅亮蓝', 'light bright blue'],
  ['#87CEEB', '天蓝色', 'sky blue'],
  ['#87CEFA', '浅天蓝', 'light sky blue'],
  ['#ADD8E6', '浅蓝色', 'light blue'],
  ['#B0E0E6', '粉蓝色', 'powder blue'],
  ['#C0EBFE', '浅天蓝', 'light sky blue'],
  ['#B8DEE1', '浅青蓝', 'light cyan'],
  ['#E0FFFF', '冰青色', 'ice cyan'],
  ['#AFEEEE', '浅青色', 'pale turquoise'],
  ['#00BFFF', '深天蓝', 'deep sky blue'],
  ['#00FFFF', '青色', 'cyan'],
  ['#00CED1', '深青蓝', 'dark turquoise'],
  ['#05AED5', '亮青蓝', 'vivid cyan'],
  ['#40E0D0', '绿松石色', 'turquoise'],
  ['#20B2AA', '浅海绿', 'light sea green'],
  ['#008080', '蓝绿色', 'teal'],
  ['#008B8B', '深青色', 'dark cyan'],
  ['#00A86B', '翡翠绿', 'jade green'],
  ['#008000', '绿色', 'green'],
  ['#006400', '深绿色', 'dark green'],
  ['#228B22', '森林绿', 'forest green'],
  ['#2E8B57', '海绿色', 'sea green'],
  ['#32CD32', '鲜绿色', 'lime green'],
  ['#ADFF2F', '黄绿色', 'green yellow'],
  ['#9ACD32', '浅黄绿', 'yellow green'],
  ['#808000', '橄榄色', 'olive'],
  ['#6B8E23', '橄榄绿', 'olive drab'],
  ['#556B2F', '深橄榄绿', 'dark olive green'],
  ['#2F4F4F', '深青灰', 'dark slate gray'],
  ['#5F9EA0', '灰青蓝', 'cadet blue'],
  ['#4682B4', '钢蓝色', 'steel blue'],
  ['#292D3E', '深海军蓝', 'deep navy'],
]

const clampChannel = value => Math.min(255, Math.max(0, Number.isFinite(value) ? value : 0))

function srgbToLinear(channel) {
  const c = clampChannel(channel) / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** sRGB (D65) 到 CIE Lab。 */
function rgbToLab(color) {
  const r = srgbToLinear(color.r)
  const g = srgbToLinear(color.g)
  const b = srgbToLinear(color.b)
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883
  const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

function hexToRgb(hex) {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  }
}

const LAB_ANCHORS = COLOR_ANCHORS.map(([hex, zh, en]) => ({ hex, zh, en, lab: rgbToLab(hexToRgb(hex)) }))

/**
 * 返回一个颜色最接近的日常近似名称（中文与英文）。
 * 颜色名称只是辅助理解，精确色值请始终使用候选的 hex / rgb。
 * @param {{ r: number, g: number, b: number, a?: number }} color
 * @returns {{ zh: string, en: string }}
 */
export function colorName(color) {
  const lab = rgbToLab(color)
  let best = LAB_ANCHORS[0]
  let bestDistance = Number.POSITIVE_INFINITY
  for (const anchor of LAB_ANCHORS) {
    const dl = lab[0] - anchor.lab[0]
    const da = lab[1] - anchor.lab[1]
    const db = lab[2] - anchor.lab[2]
    const distance = dl * dl + da * da + db * db
    if (distance < bestDistance) {
      bestDistance = distance
      best = anchor
    }
  }
  return { zh: best.zh, en: best.en }
}
