window.__ModuleLoader__.load({
  id: 'dsh-color-picker',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const ZH = /^zh/i.test((typeof navigator !== 'undefined' && navigator.language) || '')
    const TEXT = ZH
      ? {
          open: '取色器',
          close: '关闭',
          title: '取色器',
          hint: '把截图拖进来、粘贴（⌘V）或选择文件',
          pick: '选择图片',
          emptyTitle: '还没有图片',
          emptyBody: '拖入截图、按 ⌘V 粘贴，或点下方按钮。图片只在本机读取，不会上传。',
          pixelMode: '像素',
          regionMode: '区域',
          palette: '主色',
          addToPalette: '加入色板',
          extract: '提取主色',
          reset: '清空',
          copy: '复制',
          copied: '已复制',
          copyAll: '复制全部',
          copyForModel: '复制给模型',
          position: '坐标',
          size: '尺寸',
          average: '平均',
          median: '中位',
          spread: '色差',
          pixelHint: '移动鼠标取色，点击锁定；数值就是真实像素值。',
          regionHint: '按住拖出矩形，松开取该区域的平均色。',
          paletteEmpty: '点「提取主色」看这张图的主要颜色',
          dropHint: '松开即读取',
          noPickYet: '移动到图片上',
          sampling: '区域采样',
          regionTooSmall: '区域太小，换大一点的框',
          decodeFailed: '这张图读不出来',
        }
      : {
          open: 'Color picker',
          close: 'Close',
          title: 'Color picker',
          hint: 'Drop a screenshot, paste (⌘V), or choose a file',
          pick: 'Choose image',
          emptyTitle: 'No image yet',
          emptyBody: 'Drop a screenshot, press ⌘V, or use the button below. The image is read locally and never uploaded.',
          pixelMode: 'Pixel',
          regionMode: 'Region',
          palette: 'Palette',
          addToPalette: 'Add swatch',
          extract: 'Extract palette',
          reset: 'Clear',
          copy: 'Copy',
          copied: 'Copied',
          copyAll: 'Copy all',
          copyForModel: 'Copy for model',
          position: 'Position',
          size: 'Size',
          average: 'Mean',
          median: 'Median',
          spread: 'Spread',
          pixelHint: 'Move to sample, click to keep. These are real pixel values.',
          regionHint: 'Drag a rectangle to average that area.',
          paletteEmpty: 'Run “Extract palette” to see the dominant colors',
          dropHint: 'Release to read',
          noPickYet: 'Hover the image',
          sampling: 'Region sample',
          regionTooSmall: 'That region is too small',
          decodeFailed: 'This image could not be read',
        }

    const CSS = `
.dshcp-panel{display:flex;flex-direction:column;gap:10px;width:100%;max-width:760px;margin:0 auto;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;box-shadow:0 8px 24px rgba(0,0,0,.12)}
.dshcp-head{display:flex;align-items:center;gap:8px}
.dshcp-head-title{font-size:13px;font-weight:600}
.dshcp-head-hint{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshcp-icon-btn{display:grid;place-items:center;width:26px;height:26px;flex:none;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dshcp-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dshcp-body{display:flex;gap:12px;align-items:stretch}
.dshcp-stage{--cp-stage:260px;position:relative;flex:1;min-width:0;display:flex;align-items:center;justify-content:center;height:var(--cp-stage);border-radius:10px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dshcp-stage.drop{outline:2px dashed var(--dsw-alias-label-secondary);outline-offset:-4px}
.dshcp-frame{position:relative;display:inline-flex;max-width:100%;max-height:100%}
.dshcp-img{display:block;max-width:100%;max-height:calc(var(--cp-stage) - 8px);width:auto;height:auto;cursor:crosshair;user-select:none;-webkit-user-drag:none}
.dshcp-ghost{position:absolute;pointer-events:none;border:1px solid rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(0,0,0,.55),inset 0 0 0 1px rgba(0,0,0,.35);background:rgba(79,124,255,.22)}
.dshcp-cross{position:absolute;pointer-events:none;width:1px;height:100%;background:rgba(255,255,255,.8);mix-blend-mode:difference}
.dshcp-cross-h{position:absolute;pointer-events:none;height:1px;width:100%;background:rgba(255,255,255,.8);mix-blend-mode:difference}
.dshcp-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:24px;text-align:center;color:var(--dsw-alias-label-secondary)}
.dshcp-empty b{color:var(--dsw-alias-label-primary);font-weight:600;font-size:13px}
.dshcp-empty span{font-size:12px;max-width:340px}
.dshcp-side{width:236px;flex:none;display:flex;flex-direction:column;gap:10px}
.dshcp-swatch-row{display:flex;align-items:center;gap:10px}
.dshcp-swatch{width:44px;height:44px;flex:none;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.dshcp-swatch-fill{width:100%;height:100%;border-radius:9px}
.dshcp-hex{display:flex;align-items:center;gap:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:16px;font-weight:600;letter-spacing:.02em}
.dshcp-hex small{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary)}
.dshcp-values{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dshcp-values code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-primary)}
.dshcp-mag{width:120px;height:120px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);image-rendering:pixelated;align-self:center}
.dshcp-modes{display:flex;gap:2px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.dshcp-mode{flex:1;height:26px;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer}
.dshcp-mode[data-active=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.dshcp-actions{display:flex;gap:6px}
.dshcp-btn{flex:1;height:28px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;white-space:nowrap}
.dshcp-btn:hover{background:var(--dsw-alias-bg-layer-2)}
.dshcp-btn:disabled{opacity:.5;cursor:default}
.dshcp-btn.primary{background:var(--dsw-alias-label-primary);border-color:transparent;color:var(--dsw-alias-bg-base);font-weight:600}
.dshcp-palette{display:flex;flex-wrap:wrap;gap:6px;max-height:84px;overflow:auto}
.dshcp-chip{display:flex;align-items:center;gap:5px;padding:3px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:11px;cursor:pointer;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.dshcp-chip i{width:10px;height:10px;border-radius:50%;display:block;border:1px solid rgba(0,0,0,.18)}
.dshcp-muted{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshcp-status{display:flex;align-items:center;gap:8px;font-size:11px;color:var(--dsw-alias-label-secondary);min-height:16px}
.dshcp-error{color:var(--dsw-alias-state-error-primary)}
.dshcp-foot{display:flex;align-items:center;gap:8px}
.dshcp-spacer{flex:1}
.dshcp-trigger{display:grid;place-items:center;width:32px;height:32px;flex:none;position:relative;z-index:1;border:none;border-radius:999px;background:#4F7CFF;color:#fff;cursor:pointer}
.dshcp-trigger:hover{background:var(--dsw-alias-bg-layer-1)}
.dshcp-trigger[data-open=true]{background:#4F7CFF;color:#fff;box-shadow:0 0 0 3px rgba(79,124,255,.28)}
@media (max-width:720px){.dshcp-body{flex-direction:column}.dshcp-side{width:100%}.dshcp-stage{--cp-stage:200px}}
`

    /* ---------------------------------------------------------------- store */

    const store = {
      open: false,
      image: null,
      mode: 'pixel',
      cursor: null,
      color: null,
      region: null,
      palette: [],
      message: null,
      error: null,
    }
    const listeners = new Set()
    function patch(next) {
      Object.assign(store, next)
      listeners.forEach((listener) => listener())
    }
    function subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
    function useStore() {
      const [, bump] = React.useState(0)
      React.useEffect(() => {
        const off = subscribe(() => bump((value) => value + 1))
        return off
      }, [])
      return store
    }

    /* --------------------------------------------------------------- colors */

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
    const hex2 = (value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0').toUpperCase()
    const toHex = (r, g, b) => `#${hex2(r)}${hex2(g)}${hex2(b)}`
    const toRgb = (r, g, b, a = 255) => (a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`)
    function toHsl(r, g, b) {
      const rn = r / 255
      const gn = g / 255
      const bn = b / 255
      const max = Math.max(rn, gn, bn)
      const min = Math.min(rn, gn, bn)
      const l = (max + min) / 2
      if (max === min) return { h: 0, s: 0, l: Math.round(l * 1000) / 10 }
      const d = max - min
      const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
      let hue
      if (max === rn) hue = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
      else if (max === gn) hue = ((bn - rn) / d + 2) / 6
      else hue = ((rn - gn) / d + 4) / 6
      return { h: Math.round(hue * 3600) / 10, s: Math.round(s * 1000) / 10, l: Math.round(l * 1000) / 10 }
    }
    const hslText = (r, g, b) => {
      const { h: hue, s, l } = toHsl(r, g, b)
      return `hsl(${hue}, ${s}%, ${l}%)`
    }

    function pixelAt(image, x, y) {
      const px = clamp(Math.round(x), 0, image.width - 1)
      const py = clamp(Math.round(y), 0, image.height - 1)
      const offset = (py * image.width + px) * 4
      const data = image.pixels.data
      return { x: px, y: py, r: data[offset], g: data[offset + 1], b: data[offset + 2], a: data[offset + 3] }
    }

    function regionStats(image, rect) {
      const { data } = image.pixels
      const histR = new Uint32Array(256)
      const histG = new Uint32Array(256)
      const histB = new Uint32Array(256)
      let sumR = 0
      let sumG = 0
      let sumB = 0
      let sumA = 0
      let count = 0
      let minR = 255; let maxR = 0
      let minG = 255; let maxG = 0
      let minB = 255; let maxB = 0
      for (let y = rect.y; y < rect.y + rect.height; y += 1) {
        let offset = (y * image.width + rect.x) * 4
        for (let x = rect.x; x < rect.x + rect.width; x += 1) {
          const alpha = data[offset + 3]
          if (alpha !== 0) {
            const r = data[offset]
            const g = data[offset + 1]
            const b = data[offset + 2]
            histR[r] += 1
            histG[g] += 1
            histB[b] += 1
            sumR += r; sumG += g; sumB += b; sumA += alpha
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
      if (count === 0) return null
      const half = count / 2
      const medianOf = (histogram) => {
        let seen = 0
        for (let value = 0; value < 256; value += 1) {
          seen += histogram[value]
          if (seen > half) return value
        }
        return 255
      }
      return {
        mean: { r: Math.round(sumR / count), g: Math.round(sumG / count), b: Math.round(sumB / count), a: Math.round(sumA / count) },
        median: { r: medianOf(histR), g: medianOf(histG), b: medianOf(histB) },
        spread: Math.max(maxR - minR, maxG - minG, maxB - minB),
        samples: count,
      }
    }

    function dominant(image, rect, count) {
      const { data } = image.pixels
      const buckets = new Map()
      let total = 0
      for (let y = rect.y; y < rect.y + rect.height; y += 1) {
        for (let x = rect.x; x < rect.x + rect.width; x += 1) {
          const offset = (y * image.width + x) * 4
          if (data[offset + 3] === 0) continue
          const r = data[offset]
          const g = data[offset + 1]
          const b = data[offset + 2]
          const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
          let bucket = buckets.get(key)
          if (bucket === undefined) {
            bucket = { r: 0, g: 0, b: 0, n: 0 }
            buckets.set(key, bucket)
          }
          bucket.r += r
          bucket.g += g
          bucket.b += b
          bucket.n += 1
          total += 1
        }
      }
      if (total === 0) return []
      return [...buckets.values()]
        .sort((a, b) => b.n - a.n)
        .slice(0, count * 2)
        .map((bucket) => ({
          r: Math.round(bucket.r / bucket.n),
          g: Math.round(bucket.g / bucket.n),
          b: Math.round(bucket.b / bucket.n),
          share: bucket.n / total,
        }))
        .filter((entry, index, all) => all.findIndex((other) => Math.abs(other.r - entry.r) + Math.abs(other.g - entry.g) + Math.abs(other.b - entry.b) < 20) === index)
        .slice(0, count)
    }

    /* ---------------------------------------------------------------- image */

    function readImageFile(file, onDone, onError) {
      const url = URL.createObjectURL(file)
      const image = new Image()
      image.onload = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = image.naturalWidth
          canvas.height = image.naturalHeight
          const context = canvas.getContext('2d', { willReadFrequently: true })
          context.drawImage(image, 0, 0)
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
          onDone({
            url,
            name: file.name || 'image',
            width: canvas.width,
            height: canvas.height,
            source: canvas,
            pixels,
          })
        } catch (error) {
          URL.revokeObjectURL(url)
          onError(error)
        }
      }
      image.onerror = () => {
        URL.revokeObjectURL(url)
        onError(new Error(TEXT.decodeFailed))
      }
      image.src = url
    }

    /* --------------------------------------------------------------- pieces */

    function IconPipette(props) {
      return h('svg', {
        viewBox: '0 0 16 16', width: props.size || 16, height: props.size || 16,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.3,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M10.4 2.3a1.8 1.8 0 0 1 2.5 0l.8.8a1.8 1.8 0 0 1 0 2.5l-1.3 1.3-3.3-3.3 1.3-1.3Z' }),
        h('path', { d: 'M8.7 5.5 3.4 10.8 2.7 13l.4.4 2.2-.7 5.3-5.3' }),
      )
    }

    function IconClose() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M4 4l8 8M12 4l-8 8' }),
      )
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    }

    /* -------------------------------------------------------------- trigger */

    function Trigger() {
      const state = useStore()
      return h('button', {
        type: 'button',
        className: 'dshcp-trigger',
        'data-open': state.open ? 'true' : 'false',
        title: TEXT.open,
        'aria-label': TEXT.open,
        'aria-pressed': state.open,
        onClick: () => patch({ open: !state.open }),
      }, h(IconPipette))
    }

    /* ---------------------------------------------------------------- panel */

    function Magnifier({ image, point }) {
      const ref = React.useRef(null)
      React.useEffect(() => {
        const canvas = ref.current
        if (canvas === null) return
        const context = canvas.getContext('2d')
        context.imageSmoothingEnabled = false
        context.clearRect(0, 0, canvas.width, canvas.height)
        if (image === null || point === null) return
        const span = 15
        const half = Math.floor(span / 2)
        context.fillStyle = 'rgba(127,127,127,0.25)'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(
          image.source,
          point.x - half, point.y - half, span, span,
          0, 0, canvas.width, canvas.height,
        )
        const cell = canvas.width / span
        context.strokeStyle = 'rgba(255,255,255,0.35)'
        context.lineWidth = 1
        for (let i = 1; i < span; i += 1) {
          context.beginPath()
          context.moveTo(i * cell, 0)
          context.lineTo(i * cell, canvas.height)
          context.stroke()
          context.beginPath()
          context.moveTo(0, i * cell)
          context.lineTo(canvas.width, i * cell)
          context.stroke()
        }
        context.strokeStyle = '#000'
        context.lineWidth = 2
        context.strokeRect(half * cell + 0.5, half * cell + 0.5, cell - 1, cell - 1)
        context.strokeStyle = '#fff'
        context.lineWidth = 1
        context.strokeRect(half * cell + 1, half * cell + 1, cell - 2, cell - 2)
      }, [image, point])
      return h('canvas', { ref, className: 'dshcp-mag', width: 120, height: 120 })
    }

    function Stage({ state }) {
      const image = state.image
      const [dropActive, setDropActive] = React.useState(false)
      const imageRef = React.useRef(null)
      const dragStart = React.useRef(null)
      const handlers = React.useRef({ move: null, up: null })
      const [ghost, setGhost] = React.useState(null)

      const toPixel = React.useCallback((event) => {
        const element = imageRef.current
        if (element === null || image === null) return null
        const rect = element.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return null
        return {
          x: clamp(Math.floor(((event.clientX - rect.left) / rect.width) * image.width), 0, image.width - 1),
          y: clamp(Math.floor(((event.clientY - rect.top) / rect.height) * image.height), 0, image.height - 1),
        }
      }, [image])

      const onMove = (event) => {
        if (image === null) return
        const point = toPixel(event)
        if (point === null) return
        const color = pixelAt(image, point.x, point.y)
        patch({ cursor: point, color })
        if (dragStart.current !== null) {
          const start = dragStart.current
          setGhost({
            left: Math.min(start.x, point.x), top: Math.min(start.y, point.y),
            width: Math.abs(point.x - start.x) + 1, height: Math.abs(point.y - start.y) + 1,
          })
        }
      }

      const onLeave = () => {
        if (dragStart.current === null) {
          patch({ cursor: null })
          setGhost(null)
        }
      }

      const onDown = (event) => {
        if (image === null) return
        const point = toPixel(event)
        if (point === null) return
        event.preventDefault()
        if (state.mode === 'region') {
          dragStart.current = point
          setGhost({ left: point.x, top: point.y, width: 1, height: 1 })
        }
      }

      const onUp = (event) => {
        if (image === null) return
        const point = toPixel(event)
        if (point === null) return
        if (state.mode === 'region' && dragStart.current !== null) {
          const start = dragStart.current
          dragStart.current = null
          const rect = {
            x: Math.min(start.x, point.x),
            y: Math.min(start.y, point.y),
            width: Math.abs(point.x - start.x) + 1,
            height: Math.abs(point.y - start.y) + 1,
          }
          setGhost(null)
          if (rect.width < 2 || rect.height < 2) {
            patch({ message: TEXT.regionTooSmall })
            return
          }
          const stats = regionStats(image, rect)
          if (stats === null) {
            patch({ message: TEXT.regionTooSmall })
            return
          }
          patch({
            region: { ...rect, ...stats },
            color: { ...stats.mean, x: rect.x, y: rect.y },
            cursor: { x: rect.x + Math.floor(rect.width / 2), y: rect.y + Math.floor(rect.height / 2) },
            message: `${TEXT.sampling} ${rect.width}×${rect.height}`,
          })
          return
        }
        const color = pixelAt(image, point.x, point.y)
        patch({ color, cursor: point, message: null })
      }

      React.useEffect(() => {
        const onWindowMove = (event) => {
          if (dragStart.current !== null) handlers.current.move?.(event)
        }
        const onWindowUp = (event) => {
          if (dragStart.current !== null) handlers.current.up?.(event)
        }
        window.addEventListener('pointermove', onWindowMove)
        window.addEventListener('pointerup', onWindowUp)
        window.addEventListener('pointercancel', onWindowUp)
        return () => {
          window.removeEventListener('pointermove', onWindowMove)
          window.removeEventListener('pointerup', onWindowUp)
          window.removeEventListener('pointercancel', onWindowUp)
        }
      }, [])

      handlers.current.move = onMove
      handlers.current.up = onUp

      const onFiles = (files) => {
        const file = files && files[0]
        if (!file || !/^image\//.test(file.type)) return
        readImageFile(file, (loaded) => {
          patch({ image: loaded, cursor: null, color: null, region: null, palette: [], message: null, error: null })
        }, (error) => patch({ error: error.message }))
      }

      return h('div', {
        className: `dshcp-stage${dropActive ? ' drop' : ''}`,
        onDragOver: (event) => { event.preventDefault(); setDropActive(true) },
        onDragLeave: () => setDropActive(false),
        onDrop: (event) => {
          event.preventDefault()
          setDropActive(false)
          onFiles(event.dataTransfer?.files)
        },
      },
        image === null
          ? h('div', { className: 'dshcp-empty' },
              h(IconPipette, { size: 22 }),
              h('b', null, TEXT.emptyTitle),
              h('span', null, dropActive ? TEXT.dropHint : TEXT.emptyBody),
            )
          : h('div', { className: 'dshcp-frame' },
              h('img', {
                key: 'img',
                ref: imageRef,
                src: image.url,
                alt: image.name,
                className: 'dshcp-img',
                draggable: false,
                onPointerMove: onMove,
                onPointerDown: onDown,
                onPointerUp: onUp,
                onPointerLeave: onLeave,
              }),
              ghost === null ? null : h('div', {
                key: 'ghost',
                className: 'dshcp-ghost',
                style: {
                  left: `${(ghost.left / image.width) * 100}%`,
                  top: `${(ghost.top / image.height) * 100}%`,
                  width: `${(ghost.width / image.width) * 100}%`,
                  height: `${(ghost.height / image.height) * 100}%`,
                },
              }),
            ),
      )
    }

    function Side({ state }) {
      const color = state.color
      const [copied, setCopied] = React.useState(null)

      const flash = (label) => {
        setCopied(label)
        window.setTimeout(() => setCopied(null), 1200)
      }

      const copy = async (value, label) => {
        const ok = await copyText(value)
        flash(ok ? label : null)
      }

      const values = color === null
        ? null
        : {
            hex: toHex(color.r, color.g, color.b),
            rgb: toRgb(color.r, color.g, color.b, color.a),
            hsl: hslText(color.r, color.g, color.b),
          }

      return h('div', { className: 'dshcp-side' },
        h('div', { className: 'dshcp-swatch-row' },
          h('div', { className: 'dshcp-swatch' },
            h('div', {
              className: 'dshcp-swatch-fill',
              style: { background: values === null ? 'transparent' : values.hex },
            }),
          ),
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('div', { className: 'dshcp-hex' },
              values === null ? h('small', null, TEXT.noPickYet) : values.hex,
            ),
            values === null ? null : h('div', { className: 'dshcp-muted' }, state.region === null ? TEXT.pixelMode : TEXT.average),
          ),
        ),
        values === null ? null : h('div', { className: 'dshcp-values' },
          h('span', null, 'RGB'), h('code', null, values.rgb),
          h('span', null, 'HSL'), h('code', null, values.hsl),
          state.cursor === null ? null : [
            h('span', { key: 'p' }, TEXT.position),
            h('code', { key: 'v' }, `${state.cursor.x}, ${state.cursor.y}`),
          ],
          state.region === null ? null : [
            h('span', { key: 'r' }, TEXT.size),
            h('code', { key: 'rv' }, `${state.region.width}×${state.region.height}`),
            h('span', { key: 's' }, TEXT.spread),
            h('code', { key: 'sv' }, `${state.region.spread}`),
          ],
        ),
        h(Magnifier, { image: state.image, point: state.cursor }),
        h('div', { className: 'dshcp-actions' },
          h('button', {
            type: 'button',
            className: 'dshcp-btn primary',
            disabled: values === null,
            onClick: () => {
              if (values === null) return
              copy(values.hex, TEXT.copied)
            },
          }, copied === TEXT.copied ? TEXT.copied : `${TEXT.copy} HEX`),
          h('button', {
            type: 'button',
            className: 'dshcp-btn',
            disabled: values === null,
            onClick: () => {
              if (values === null || state.image === null) return
              const point = state.cursor
              const suffix = state.region === null
                ? `${values.hex} · ${values.rgb} · ${values.hsl}${point === null ? '' : ` · at (${point.x}, ${point.y})`}`
                : `${values.hex} · ${values.rgb} · region ${state.region.width}×${state.region.height} at (${state.region.x}, ${state.region.y})`
              copy(`${TEXT.title}: ${suffix}`, TEXT.copyForModel)
            },
          }, copied === TEXT.copyForModel ? TEXT.copied : TEXT.copyForModel),
        ),
        h('div', { className: 'dshcp-modes', role: 'tablist' },
          [['pixel', TEXT.pixelMode], ['region', TEXT.regionMode]].map(([key, label]) => h('button', {
            key,
            type: 'button',
            role: 'tab',
            className: 'dshcp-mode',
            'data-active': state.mode === key ? 'true' : 'false',
            'aria-selected': state.mode === key,
            onClick: () => patch({ mode: key, region: null, message: null }),
          }, label)),
          h('button', {
            type: 'button',
            className: 'dshcp-mode',
            onClick: () => {
              if (state.image === null) return
              const list = dominant(state.image, { x: 0, y: 0, width: state.image.width, height: state.image.height }, 8)
              patch({ palette: list.map((entry) => ({ ...entry, hex: toHex(entry.r, entry.g, entry.b) })), message: null })
            },
          }, TEXT.extract),
        ),
        state.palette.length === 0
          ? h('div', { className: 'dshcp-muted' }, TEXT.paletteEmpty)
          : h('div', { className: 'dshcp-palette' },
              state.palette.map((entry, index) => h('button', {
                key: `${entry.hex}-${index}`,
                type: 'button',
                className: 'dshcp-chip',
                title: `${entry.hex} · ${toRgb(entry.r, entry.g, entry.b)} · ${(entry.share * 100).toFixed(1)}%`,
                onClick: () => copy(entry.hex, TEXT.copied),
              },
                h('i', { style: { background: entry.hex } }),
                entry.hex,
              )),
            ),
      )
    }

    function Panel() {
      const state = useStore()
      const [dropped, setDropped] = React.useState(false)
      const inputRef = React.useRef(null)

      React.useEffect(() => {
        if (!state.open) return undefined
        const onPaste = (event) => {
          const items = event.clipboardData?.items
          if (!items) return
          for (const item of items) {
            if (item.type && item.type.startsWith('image/')) {
              const file = item.getAsFile()
              if (file) {
                event.preventDefault()
                event.stopPropagation()
                readImageFile(file, (loaded) => {
                  patch({ image: loaded, cursor: null, color: null, region: null, palette: [], message: null, error: null })
                }, (error) => patch({ error: error.message }))
              }
              return
            }
          }
        }
        const onKey = (event) => {
          if (event.key === 'Escape') patch({ open: false })
        }
        document.addEventListener('paste', onPaste, true)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('paste', onPaste)
          document.removeEventListener('keydown', onKey)
        }
      }, [state.open])

      if (!state.open) return null

      return h('div', {
        className: 'dshcp-panel',
        onDragOver: (event) => { event.preventDefault(); setDropped(true) },
        onDragLeave: () => setDropped(false),
        onDrop: (event) => {
          event.preventDefault()
          setDropped(false)
          const file = event.dataTransfer?.files?.[0]
          if (!file || !/^image\//.test(file.type)) return
          readImageFile(file, (loaded) => {
            patch({ image: loaded, cursor: null, color: null, region: null, palette: [], message: null, error: null })
          }, (error) => patch({ error: error.message }))
        },
      },
        h('div', { className: 'dshcp-head' },
          h(IconPipette, { size: 15 }),
          h('span', { className: 'dshcp-head-title' }, TEXT.title),
          h('span', { className: 'dshcp-head-hint' }, dropped ? TEXT.dropHint : TEXT.hint),
          h('button', {
            type: 'button', className: 'dshcp-icon-btn', 'aria-label': TEXT.close, title: TEXT.close,
            onClick: () => patch({ open: false }),
          }, h(IconClose)),
        ),
        h('div', { className: 'dshcp-body' },
          h(Stage, { state }),
          h(Side, { state }),
        ),
        h('div', { className: 'dshcp-status' },
          state.error !== null
            ? h('span', { className: 'dshcp-error' }, state.error)
            : h('span', null,
                state.image === null
                  ? ''
                  : `${state.image.width}×${state.image.height} · ${state.image.name}${state.message === null ? '' : ` · ${state.message}`}`),
          h('span', { className: 'dshcp-spacer' }),
          h('input', {
            ref: inputRef, type: 'file', accept: 'image/*', hidden: true,
            onChange: (event) => {
              const file = event.target.files?.[0]
              if (file) {
                readImageFile(file, (loaded) => {
                  patch({ image: loaded, cursor: null, color: null, region: null, palette: [], message: null, error: null })
                }, (error) => patch({ error: error.message }))
              }
              event.target.value = ''
            },
          }),
          h('button', {
            type: 'button', className: 'dshcp-btn', style: { flex: 'none', padding: '0 10px' },
            onClick: () => inputRef.current?.click(),
          }, TEXT.pick),
          state.image === null ? null : h('button', {
            type: 'button', className: 'dshcp-btn', style: { flex: 'none', padding: '0 10px' },
            onClick: () => patch({ image: null, cursor: null, color: null, region: null, palette: [], message: null, error: null }),
          }, TEXT.reset),
        ),
      )
    }

    /* -------------------------------------------------------------- register */

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const element = document.createElement('style')
          element.setAttribute('data-dsh-plugin', 'dsh-color-picker')
          element.textContent = CSS
          document.head.appendChild(element)
          return () => element.remove()
        }, 'color-picker styles')
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'color-picker-trigger',
          order: 40,
          label: TEXT.open,
        }, Trigger))
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'color-picker-panel',
          order: 20,
          label: TEXT.title,
        }, Panel))
      },
    }
  },
})
