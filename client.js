window.__ModuleLoader__.load({
  id: 'dsh-color-picker',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const ZH = /^zh/i.test((typeof navigator !== 'undefined' && navigator.language) || '')
    const IS_MAC = typeof navigator !== 'undefined'
      && /mac|iphone|ipad|ipod/i.test(`${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`)
    const PASTE_KEY = IS_MAC ? '⌘V' : 'Ctrl+V'
    const TEXT = ZH
      ? {
          open: '打开取色器面板',
          close: '关闭',
          title: '取色器',
          hint: '拖入截图、粘贴剪贴板或选择文件',
          hintActive: '移动预览 · 点击锁定 · 拖拽取区域平均',
          pick: '选择图片',
          emptyTitle: '还没有图片',
          emptyBody: `点击这里选择图片，或按 ${PASTE_KEY} 粘贴。图片只在本机读取，不会上传。`,
          extract: '提取主色',
          reset: '清空',
          copy: '复制',
          copied: '已复制',
          copyForModel: '复制给模型',
          position: '坐标',
          size: '尺寸',
          region: '区域',
          average: '平均',
          spread: '色差',
          lockedTag: '已锁定',
          previewTag: '预览',
          paletteEmpty: '点「提取主色」看这张图的主要颜色',
          dropHint: '松开即读取',
          noPickYet: '移动到图片上',
          regionSample: '区域采样',
          regionTooSmall: '区域太小，换大一点的框',
          decodeFailed: '这张图读不出来',
          dragHint: '拖到取色器里松开',
          screenPick: '屏幕取色',
          screenCopied: '已复制到剪贴板',
          screenHint: '吸取屏幕上的颜色',
          screenUnsupported: '这个环境不支持屏幕取色，请把截图拖进面板',
          screenCancelled: '',
          agentLabel: 'Agent 可调用',
          agentOn: 'Agent 已开启调用 pick_color，点击关闭',
          agentOff: 'Agent 已禁止调用 pick_color，点击开启',
          agentUnavailable: '读不到宿主状态，请确认取色器宿主已加载',
          studio: '设计台',
          studioOn: '已开启',
          studioOff: '已关闭',
          studioBusy: '切换中…',
          menuTitle: '取色器菜单',
          menuOpenPicker: '打开取色器面板',
        }
      : {
          open: 'Open the color picker',
          close: 'Close',
          title: 'Color picker',
          hint: 'Drop a screenshot, paste the clipboard, or choose a file',
          hintActive: 'Hover to preview · click to lock · drag to average',
          pick: 'Choose image',
          emptyTitle: 'No image yet',
          emptyBody: `Click here to choose an image, or press ${PASTE_KEY}. The image is read locally and never uploaded.`,
          extract: 'Extract palette',
          reset: 'Clear',
          copy: 'Copy',
          copied: 'Copied',
          copyForModel: 'Copy for model',
          position: 'Position',
          size: 'Size',
          region: 'Region',
          average: 'Mean',
          spread: 'Spread',
          lockedTag: 'Locked',
          previewTag: 'Preview',
          paletteEmpty: 'Run “Extract palette” to see the dominant colors',
          dropHint: 'Release to read',
          noPickYet: 'Hover the image',
          regionSample: 'Region sample',
          regionTooSmall: 'That region is too small',
          decodeFailed: 'This image could not be read',
          dragHint: 'Drop it into the picker',
          screenPick: 'Screen pick',
          screenCopied: 'Copied to clipboard',
          screenHint: 'Pick a color from the screen',
          screenUnsupported: 'Screen picking is unavailable here; drop a screenshot into the panel instead',
          screenCancelled: '',
          agentLabel: 'Agent can call',
          agentOn: 'Agent may call pick_color. Click to turn off',
          agentOff: 'Agent may not call pick_color. Click to turn on',
          agentUnavailable: 'Cannot reach the host; make sure the color picker host is loaded',
          studio: 'Design studio',
          studioOn: 'On',
          studioOff: 'Off',
          studioBusy: 'Switching…',
          menuTitle: 'Color picker menu',
          menuOpenPicker: 'Open color picker',
        }

    const CSS = `
.dshcp-menu-wrap{position:fixed;z-index:70;pointer-events:auto}
.dshcp-menu-wrap[data-absolute=true]{position:absolute;transform:translateY(-100%);transform-origin:bottom left}
.dshcp-menu{min-width:196px;max-width:calc(100vw - 16px);padding:5px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 12px 32px rgba(0,0,0,.32);animation:dshcp-menu-in .16s cubic-bezier(.2,.8,.2,1);transform-origin:bottom left;pointer-events:auto}
@keyframes dshcp-menu-in{from{opacity:0;transform:translateY(6px) scale(.98)}to{opacity:1;transform:none}}
.dshcp-menu-item{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;height:32px;padding:0 9px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:left;cursor:pointer;white-space:nowrap;transition:background-color .12s ease,color .12s ease}
.dshcp-menu-item:hover{background:var(--dsw-alias-bg-layer-2)}
.dshcp-menu-item:disabled{opacity:.45;cursor:default}
.dshcp-menu-icon{display:grid;place-items:center;width:16px;height:16px;flex:none;color:var(--dsw-alias-label-secondary)}
.dshcp-menu-state{margin-left:auto;padding-left:14px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshcp-menu-dot{display:block;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-label-secondary);opacity:.45;transition:background-color .15s ease,opacity .15s ease}
.dshcp-menu-dot[data-on=true]{background:#22c55e;opacity:1}
.dshcp-menu-sep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1)}
@keyframes dshcp-breath-ring{0%{transform:scale(.9);opacity:.65}70%{transform:scale(2.6);opacity:0}100%{transform:scale(2.6);opacity:0}}
.ddp-ctog.on .dot{position:relative}
.ddp-ctog.on .dot::after{content:'';position:absolute;inset:0;border-radius:50%;border:1px solid #22c55e;pointer-events:none;animation:dshcp-breath-ring 1.9s cubic-bezier(.22,.8,.28,1) infinite}
.dshcp-tools{display:inline-flex;align-items:center;gap:8px;flex:none}
html[data-dshcp-collapsed=true] .ddp-ctog::after{content:'';width:4px;height:4px;margin-left:-1px;border-right:1.4px solid currentColor;border-bottom:1.4px solid currentColor;transform:translateY(-2px) rotate(45deg);opacity:.55;flex:none;transition:opacity .15s ease}
html[data-dshcp-collapsed=true] .ddp-ctog:hover:not(:disabled)::after{opacity:.9}
.dshcp-float{position:absolute;left:50%;bottom:calc(100% + 10px);transform:translateX(-50%);z-index:60;width:min(760px,calc(100vw - 24px));max-width:100%;display:flex;justify-content:center;pointer-events:none}
.dshcp-panel{position:relative;box-sizing:border-box;pointer-events:auto;outline:none;display:flex;flex-direction:column;gap:6px;width:100%;max-width:760px;margin:0 auto;padding:7px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45;box-shadow:0 8px 24px rgba(0,0,0,.12);animation:dshcp-panel-in .22s cubic-bezier(.2,.8,.2,1);transition:opacity .17s ease,transform .17s cubic-bezier(.4,0,.2,1),height .2s cubic-bezier(.2,.8,.2,1)}
.dshcp-panel[data-open=false]{opacity:0;transform:translateY(6px) scale(.996);pointer-events:none}
.dshcp-panel[data-dragging=true]{outline:2px dashed #4F7CFF;outline-offset:-6px}
.dshcp-panel > *{animation:dshcp-fade .18s ease both}
.dshcp-panel > *:nth-child(2){animation-delay:.03s}
.dshcp-panel > *:nth-child(3){animation-delay:.06s}
.dshcp-head{display:flex;align-items:center;gap:8px}
.dshcp-head-title{font-size:13px;font-weight:600}
.dshcp-head-hint{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshcp-agent{display:inline-flex;align-items:center;gap:6px;flex:none;height:24px;padding:0 8px 0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1;cursor:pointer;white-space:nowrap;transition:border-color .15s ease,color .15s ease,background-color .15s ease}
.dshcp-agent:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.dshcp-agent[data-on=true]{color:#7ea2ff;border-color:rgba(79,124,255,.42)}
.dshcp-agent:disabled{opacity:.55;cursor:default}
.dshcp-switch-track{position:relative;width:22px;height:12px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l1);transition:background-color .16s ease}
.dshcp-agent[data-on=true] .dshcp-switch-track{background:#4F7CFF;box-shadow:none}
.dshcp-switch-knob{position:absolute;top:2px;left:2px;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:transform .16s cubic-bezier(.2,.8,.2,1),background-color .16s ease}
.dshcp-agent[data-on=true] .dshcp-switch-knob{transform:translateX(10px);background:#fff}
.dshcp-icon-btn{display:grid;place-items:center;width:26px;height:26px;flex:none;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background-color .14s ease,color .14s ease,transform .1s ease}
.dshcp-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dshcp-body{display:flex;gap:8px;align-items:flex-start;height:236px;min-height:236px;max-height:236px;overflow:visible;transition:height .2s cubic-bezier(.2,.8,.2,1)}
.dshcp-stage{--cp-stage:228px;position:relative;flex:1;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;height:100%;border-radius:8px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dshcp-frame{animation:dshcp-scale-in .22s cubic-bezier(.2,.8,.2,1);position:relative;display:inline-flex;max-width:100%;max-height:100%}
.dshcp-img{display:block;max-width:100%;max-height:calc(var(--cp-stage) - 8px);width:auto;height:auto;cursor:url("data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cg fill='none' stroke='%23000' stroke-width='4.2' stroke-linecap='round' stroke-linejoin='round' opacity='.55'%3E%3Cpath d='M14 4l6 6-2 2-6-6 2-2z'/%3E%3Cpath d='M12 8L4 16l-1 5 5-1 8-8'/%3E%3C/g%3E%3Cg fill='none' stroke='%23fff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M14 4l6 6-2 2-6-6 2-2z'/%3E%3Cpath d='M12 8L4 16l-1 5 5-1 8-8'/%3E%3C/g%3E%3C/svg%3E") 3 21, crosshair;user-select:none;-webkit-user-drag:none}
.dshcp-ghost{position:absolute;pointer-events:none;border:1px solid rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(0,0,0,.55),inset 0 0 0 1px rgba(0,0,0,.35);background:rgba(79,124,255,.22)}
.dshcp-ghost[data-locked=true]{animation:dshcp-fade .14s ease-out;background:rgba(79,124,255,.14);border-style:dashed}
.dshcp-pin{animation:dshcp-pop .16s ease-out;position:absolute;pointer-events:none;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 0 0 3px rgba(79,124,255,.35)}
.dshcp-empty{display:flex;flex-direction:column;cursor:pointer;align-items:center;justify-content:center;gap:5px;padding:16px;width:100%;height:100%;box-sizing:border-box;border-radius:10px;text-align:center;color:var(--dsw-alias-label-secondary)}
.dshcp-empty{transition:background-color .16s ease}
.dshcp-empty:hover{background:rgba(127,127,127,.08)}
.dshcp-empty:hover b{color:#7ea2ff}
.dshcp-empty b{color:var(--dsw-alias-label-primary);font-weight:600;font-size:13px}
.dshcp-empty span{display:block;font-size:12px;max-width:340px;min-height:2.6em}
.dshcp-side{width:208px;flex:none;display:flex;flex-direction:column;gap:6px;height:100%;min-height:0}
.dshcp-swatch-row{display:flex;align-items:center;gap:10px;cursor:copy;border-radius:8px;transition:background-color .12s ease;align-self:flex-start;max-width:100%}
.dshcp-swatch-row:hover{background:rgba(127,127,127,.05)}
.dshcp-swatch{width:40px;height:40px;flex:none;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.dshcp-swatch-fill{width:100%;height:100%;border-radius:9px;transition:background-color .07s linear}
.dshcp-hex{display:flex;align-items:center;gap:6px;font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:16px;font-weight:600;letter-spacing:.02em}
.dshcp-hex small{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary)}
.dshcp-tag{animation:dshcp-fade .16s ease;display:inline-flex;align-items:center;gap:3px;padding:0 5px;height:15px;border-radius:999px;font-size:10px;font-weight:500;font-family:inherit}
.dshcp-tag[data-kind=locked]{background:rgba(79,124,255,.18);color:#7ea2ff}
.dshcp-tag[data-kind=preview]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.dshcp-values code{}
.dshcp-values{display:flex;flex-direction:column;align-items:flex-start;font-size:11.5px;line-height:1.2;color:var(--dsw-alias-label-secondary)}
.dshcp-vrow{display:inline-flex;align-items:baseline;gap:9px;cursor:copy;padding:1px 5px;margin:0 -5px;border-radius:4px;transition:background-color .12s ease}
.dshcp-vrow:hover{background:rgba(127,127,127,.06)}
.dshcp-vrow:hover .dshcp-label,.dshcp-vrow:hover .dshcp-value{color:#7ea2ff}
.dshcp-vrow[data-plain=true]{cursor:default}
.dshcp-vrow[data-plain=true]:hover{background:transparent}
.dshcp-vrow[data-plain=true]:hover .dshcp-label{color:var(--dsw-alias-label-secondary)!important}
.dshcp-vrow[data-plain=true]:hover .dshcp-value{color:var(--dsw-alias-label-primary)!important}
.dshcp-label{flex:none;width:26px}
.dshcp-value{flex:1;min-width:0}
.dshcp-value{flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.dshcp-hot{color:#7ea2ff!important}
.dshcp-label{color:inherit}
.dshcp-copyable{position:relative;cursor:copy;transition:color .12s ease}
.dshcp-copyable-empty{cursor:default}
.dshcp-copyable:hover{color:#7ea2ff}
.dshcp-swatch-row:hover .dshcp-muted{color:var(--dsw-alias-label-secondary)}
.dshcp-toast{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);white-space:nowrap;padding:6px 12px;border-radius:8px;background:rgba(16,20,30,.96);border:none;color:#fff;font-size:11px;font-weight:400;font-family:inherit;letter-spacing:0;pointer-events:none;z-index:4;box-shadow:0 10px 26px rgba(0,0,0,.5);animation:dshcp-rise .16s ease-out}
.dshcp-toast::after{content:'';position:absolute;top:100%;left:50%;margin-left:-6px;border:6px solid transparent;border-top-color:rgba(16,20,30,.96)}
@keyframes dshcp-panel-in{from{opacity:0;transform:translateY(10px) scale(.988)}to{opacity:1;transform:none}}
@keyframes dshcp-scale-in{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:none}}
@keyframes dshcp-chip-in{from{opacity:0;transform:translateY(4px) scale(.96)}to{opacity:1;transform:none}}
@keyframes dshcp-value-in{from{opacity:.45}to{opacity:1}}
@keyframes dshcp-rise{from{opacity:0;transform:translate(-50%,5px)}to{opacity:1;transform:translate(-50%,0)}}
.dshcp-toast[data-below=true]{bottom:auto;top:calc(100% + 8px);animation:dshcp-drop .16s ease-out}
.dshcp-toast[data-below=true]::after{top:auto;bottom:100%;border-top-color:transparent;border-bottom-color:rgba(16,20,30,.96)}
@keyframes dshcp-drop{from{opacity:0;transform:translate(-50%,-5px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes dshcp-pop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:scale(1)}}
@keyframes dshcp-fade{from{opacity:0}to{opacity:1}}
.dshcp-blank{color:var(--dsw-alias-label-secondary)!important;opacity:.4}
.dshcp-mag{width:68px;height:68px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);image-rendering:pixelated;align-self:center;flex:none}
.dshcp-actions{display:flex;gap:6px}
.dshcp-btn{flex:1;height:28px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;white-space:nowrap;transition:background-color .14s ease,border-color .14s ease,transform .1s ease,opacity .14s ease}
.dshcp-btn:hover{background:var(--dsw-alias-bg-layer-2)}
.dshcp-btn:active,.dshcp-chip:active,.dshcp-stage-tool:active{transform:scale(.96)}
.dshcp-btn:disabled{opacity:.5;cursor:default}
.dshcp-btn.primary{background:var(--dsw-alias-label-primary);border-color:transparent;color:var(--dsw-alias-bg-base);font-weight:600}
.dshcp-palette{display:flex;flex-wrap:wrap;gap:4px;align-content:flex-start;min-height:46px;flex:1;overflow:auto;transition:min-height .2s cubic-bezier(.2,.8,.2,1)}
.dshcp-chip{display:flex;align-items:center;gap:4px;padding:1px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:11px;cursor:pointer;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;animation:dshcp-chip-in .2s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0) * 18ms);transition:background-color .14s ease,transform .1s ease,color .14s ease}
.dshcp-chip i{width:8px;height:8px;border-radius:50%;display:block;border:1px solid rgba(0,0,0,.18)}
.dshcp-muted{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshcp-status{display:flex;align-items:center;gap:8px;font-size:11px;line-height:1.3;color:var(--dsw-alias-label-secondary);min-height:12px}
.dshcp-status span{animation:dshcp-value-in .2s ease}
.dshcp-error{color:var(--dsw-alias-state-error-primary)}
.dshcp-spacer{flex:1}
.dshcp-trigger{display:grid;place-items:center;width:32px;height:32px;flex:none;position:relative;z-index:1;border:none;border-radius:999px;background:var(--dsw-specific-selector,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);cursor:pointer;transition:background-color .15s ease,transform .12s ease,box-shadow .18s ease}
.dshcp-trigger:hover{background:var(--dsw-alias-bg-layer-1)}
.dshcp-trigger:active{transform:scale(.94)}
.dshcp-trigger[data-tip]:hover::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%);padding:3px 8px;border-radius:6px;background:rgba(16,20,30,.96);color:#fff;font-size:11px;font-weight:400;line-height:1.4;white-space:nowrap;pointer-events:none;z-index:9;box-shadow:0 4px 14px rgba(0,0,0,.32);animation:dshcp-fade .12s ease}
.dshcp-trigger[data-open=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2)}
.dshcp-screen-pop{position:fixed;right:24px;bottom:104px;z-index:80;display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:12px 14px 8px;border-radius:12px;border:1px solid rgba(255,255,255,.09);background:#2C2C2E;border-color:rgba(255,255,255,.09);color:var(--dsw-alias-label-primary);box-shadow:0 10px 28px rgba(0,0,0,.34);animation:dshcp-pop-in .2s cubic-bezier(.2,.8,.2,1)}
.dshcp-screen-pop .dshcp-hex{font-size:18px;line-height:1.1}
.dshcp-screen-main{display:flex;align-items:center;gap:8px}
.dshcp-screen-check{display:grid;place-items:center;flex:none;animation:dshcp-pop-in .24s cubic-bezier(.2,.8,.2,1)}
.dshcp-screen-hint{width:100%;text-align:right;font-size:11px;line-height:1.2;color:var(--dsw-alias-label-secondary)}
@keyframes dshcp-pop-in{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}
.dshcp-stage-tools{position:absolute;top:8px;right:8px;display:flex;gap:4px;z-index:2}
.dshcp-stage-tool{display:grid;place-items:center;width:24px;height:24px;padding:0;border:1px solid rgba(255,255,255,.18);border-radius:6px;background:rgba(18,22,33,.78);color:#fff;font-size:11px;cursor:pointer;backdrop-filter:blur(4px);transition:background-color .14s ease,transform .1s ease,opacity .14s ease}
.dshcp-stage-tool:hover{background:rgba(18,22,33,.95)}
.dshcp-dropmask{position:absolute;inset:0;display:grid;place-items:center;border-radius:14px;background:rgba(20,26,40,.72);color:#fff;font-size:12px;pointer-events:none;z-index:5}
@media (max-width:720px){.dshcp-float{width:calc(100vw - 16px)}.dshcp-body{flex-direction:column;height:auto}.dshcp-side{width:100%;height:auto}.dshcp-stage{--cp-stage:200px;height:var(--cp-stage)}}
@media (prefers-reduced-motion:reduce){.dshcp-panel,.dshcp-frame,.dshcp-chip,.dshcp-tag,.dshcp-pin,.dshcp-ghost,.dshcp-toast,.dshcp-menu{animation:none!important}.dshcp-panel,.dshcp-btn,.dshcp-chip,.dshcp-trigger,.dshcp-stage-tool,.dshcp-icon-btn,.dshcp-swatch-fill,.dshcp-copyable{transition:none!important}.ddp-ctog.on .dot::after{animation:none!important;display:none}}
`

    /* ---------------------------------------------------------------- store */

    // 一个窗口只留一份状态，而不是每个模块实例各一份：热更新后旧面板的
    // 状态和订阅者仍然指向同一份数据，不会出现「组件盯着一个没人更新的
    // store」这种分裂。
    const SHARED_KEY = '__dshColorPickerShared'
    const shared = (typeof window !== 'undefined' && window[SHARED_KEY]) || {
      store: {
        open: false,
        image: null,
        hover: null,
        locked: null,
        palette: [],
        paletteScope: null,
        message: null,
        error: null,
        dragging: false,
        screen: null,
        screenError: null,
        menu: null,
        collapsed: false,
      },
      listeners: new Set(),
    }
    if (typeof window !== 'undefined') window[SHARED_KEY] = shared
    const store = shared.store
    if (!Object.prototype.hasOwnProperty.call(store, 'menu')) store.menu = null
    if (!Object.prototype.hasOwnProperty.call(store, 'collapsed')) store.collapsed = false
    const listeners = shared.listeners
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
      React.useEffect(() => subscribe(() => bump((value) => value + 1)), [])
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

    /**
     * 统计一个区域里占比最高的几种颜色。
     *
     * 先按精确 RGB 计数，再把每通道差值不超过 4 的颜色并成一组——截图里的
     * 抗锯齿和压缩噪点就是这幺来的。每组的代表色是组内像素的加权平均，所以
     * 纯色区域只会得到一个颜色，而且它就等于整块区域的均值。
     */
    function dominant(image, rect, count) {
      const { data } = image.pixels
      const exact = new Map()
      const stride = rect.width * rect.height > 400_000 ? 2 : 1
      let total = 0
      for (let y = rect.y; y < rect.y + rect.height; y += stride) {
        for (let x = rect.x; x < rect.x + rect.width; x += stride) {
          const offset = (y * image.width + x) * 4
          if (data[offset + 3] === 0) continue
          const r = data[offset]
          const g = data[offset + 1]
          const b = data[offset + 2]
          const key = (r << 16) | (g << 8) | b
          let entry = exact.get(key)
          if (entry === undefined) {
            entry = { r: 0, g: 0, b: 0, n: 0 }
            exact.set(key, entry)
          }
          entry.r += r
          entry.g += g
          entry.b += b
          entry.n += 1
          total += 1
        }
      }
      if (total === 0) return []

      const sorted = [...exact.values()]
        .map((entry) => ({
          r: Math.round(entry.r / entry.n),
          g: Math.round(entry.g / entry.n),
          b: Math.round(entry.b / entry.n),
          n: entry.n,
          sum: { r: entry.r, g: entry.g, b: entry.b },
        }))
        .sort((a, b) => b.n - a.n)

      const groups = []
      for (const entry of sorted) {
        const near = groups.find((group) => Math.abs(group.r - entry.r) <= 4
          && Math.abs(group.g - entry.g) <= 4
          && Math.abs(group.b - entry.b) <= 4)
        if (near !== undefined) {
          near.sum.r += entry.sum.r
          near.sum.g += entry.sum.g
          near.sum.b += entry.sum.b
          near.n += entry.n
          near.r = Math.round(near.sum.r / near.n)
          near.g = Math.round(near.sum.g / near.n)
          near.b = Math.round(near.sum.b / near.n)
          continue
        }
        if (groups.length >= count) continue
        groups.push({ r: entry.r, g: entry.g, b: entry.b, n: entry.n, sum: { ...entry.sum } })
      }

      return groups
        .sort((a, b) => b.n - a.n)
        .map((group) => ({ r: group.r, g: group.g, b: group.b, share: group.n / total }))
    }

    /** 锁定对象对应的主色：锁的是区域就统计区域，否则统计整张图。 */
    function computePalette(image, locked, count = 8) {
      if (image === null) return []
      if (locked !== null && locked.kind === 'point') {
        const { r, g, b } = locked.color
        return [{ r, g, b, share: 1, hex: toHex(r, g, b) }]
      }
      const rect = locked !== null && locked.kind === 'region'
        ? { x: locked.x, y: locked.y, width: locked.width, height: locked.height }
        : { x: 0, y: 0, width: image.width, height: image.height }
      return dominant(image, rect, count).map((entry) => ({
        ...entry,
        hex: toHex(entry.r, entry.g, entry.b),
      }))
    }

    /* ---------------------------------------------------------------- image */

    function setImage(loaded) {
      if (store.image !== null && store.image.url) URL.revokeObjectURL(store.image.url)
      patch({
        image: loaded,
        hover: null,
        locked: null,
        palette: loaded === null ? [] : computePalette(loaded, null),
        paletteScope: loaded === null ? null : TEXT.paletteScopeAll,
        message: null,
        error: null,
      })
    }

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

    function IconCrosshair() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 16, height: 16,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.3,
        strokeLinecap: 'round', 'aria-hidden': true,
      },
        h('circle', { cx: 8, cy: 8, r: 3.4 }),
        h('path', { d: 'M8 1v2.6M8 12.4V15M1 8h2.6M12.4 8H15' }),
      )
    }

    function IconImage() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 13, height: 13,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.3,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('rect', { x: 2, y: 3, width: 12, height: 10, rx: 2 }),
        h('path', { d: 'M2.5 10.5l3-3 2.5 2.5 2-2 3.5 3.5' }),
        h('circle', { cx: 10.5, cy: 6, r: 1 }),
      )
    }

    function IconTrash() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 13, height: 13,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.3,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M3 4.5h10' }),
        h('path', { d: 'M6.5 4.5V3h3v1.5' }),
        h('path', { d: 'M4.6 4.5l.6 8.1a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.6-8.1' }),
        h('path', { d: 'M6.8 7v3.6M9.2 7v3.6' }),
      )
    }

    /** Windows 风格的剪贴板：白色板身与夹子，右下角盖一枚绿色对勾。 */
    function IconClipboardCheck() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 22, height: 22,
        fill: 'none', 'aria-hidden': true,
      },
        h('rect', {
          x: 5.4, y: 4.6, width: 13.2, height: 16.2, rx: 2.6,
          fill: 'rgba(255,255,255,.06)', stroke: '#ffffff', strokeWidth: 1.6,
        }),
        h('rect', { x: 9, y: 2.2, width: 6, height: 3.4, rx: 1.2, fill: '#ffffff' }),
        h('path', {
          d: 'M9 10.4h6.2M9 13.8h4.2',
          stroke: '#ffffff', strokeWidth: 1.2, strokeLinecap: 'round', opacity: '.5',
        }),
        h('circle', { cx: 17.4, cy: 17.4, r: 5.4, fill: '#2C2C2E' }),
        h('path', {
          d: 'M14.7 17.6l1.9 1.9 3.4-3.7',
          stroke: '#3ddc84', strokeWidth: 2.2,
          strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
      )
    }

    function IconClose() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M4 4l8 8M12 4l-8 8' }),
      )
    }

    /** 保住输入框焦点：按钮一旦抢走焦点，聊天框里的 ⌘C/⌘V 就失效了。 */
    const keepFocus = (event) => { event.preventDefault() }

    /** 点一下就复制，并在数值上方（放不下时下方）冒一个「已复制参数」气泡。 */
    function CopyValue({ value, children, className, style, onHover, toastBelow }) {
      const [done, setDone] = React.useState(false)
      const timer = React.useRef(null)
      React.useEffect(() => () => window.clearTimeout(timer.current), [])
      const interactive = typeof value === 'string' && value !== ''
      const base = `dshcp-copyable${className === undefined ? '' : ` ${className}`}`
      if (!interactive) return h('span', { className: `${base} dshcp-copyable-empty`, style }, children)
      const onClick = async () => {
        if (!(await copyText(value))) return
        setDone(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setDone(false), 1200)
      }
      return h('span', {
        className: base,
        style,
        title: TEXT.copyHint,
        role: 'button',
        onMouseDown: keepFocus,
        onMouseEnter: () => onHover?.(true),
        onMouseLeave: () => onHover?.(false),
        onClick: () => { void onClick() },
      },
        children,
        done ? h('span', { className: 'dshcp-toast', 'data-below': toastBelow ? 'true' : 'false' }, `${TEXT.copied} · ${value}`) : null,
      )
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {}
      // 某些系统或窗口未获焦点时 Clipboard API 会被拒绝，退回选中复制。
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.top = '0'
        area.style.left = '0'
        area.style.opacity = '0'
        area.style.pointerEvents = 'none'
        document.body.appendChild(area)
        area.select()
        const copied = typeof document.execCommand === 'function' && document.execCommand('copy')
        area.remove()
        return copied === true
      } catch {
        return false
      }
    }

    /** 调系统取色器吸屏幕上的颜色，结果交给右下角的小卡片，不打开面板。 */
    async function pickFromScreen() {
      if (typeof window.EyeDropper !== 'function') {
        patch({ screenError: TEXT.screenUnsupported })
        return
      }
      patch({ screenError: null })
      try {
        const result = await new window.EyeDropper().open()
        const hex = String(result.sRGBHex || '').toUpperCase()
        if (!/^#[0-9A-F]{6}$/.test(hex)) return
        void copyText(hex)
        patch({
          screen: {
            hex,
            r: parseInt(hex.slice(1, 3), 16),
            g: parseInt(hex.slice(3, 5), 16),
            b: parseInt(hex.slice(5, 7), 16),
          },
          screenError: null,
        })
      } catch {
        // 用 Esc 关掉系统取色器不算失败，静默即可。
      }
    }

    /* ------------------------------------------------------- design menu */

    const STUDIO_BUTTON_SELECTOR = 'button.ddp-ctog'
    let bypassStudioClick = false

    /** 在触发按钮正上方打开集成菜单；坐标相对输入框的悬浮锚点，避免被其它容器的定位影响。 */
    function openMenuFor(button, hasStudio) {
      if (button === null || button === undefined) return
      const rect = button.getBoundingClientRect()
      const width = 208
      const card = typeof button.closest === 'function' ? button.closest('[data-composer-card]') : null
      const anchor = card !== null && typeof card.querySelector === 'function' ? card.querySelector('[data-composer-overlay]') : null
      let left
      let top = null
      let bottom = null
      let absolute = false
      if (anchor !== null) {
        const box = anchor.getBoundingClientRect()
        left = clamp(rect.left - box.left, 8, Math.max(8, box.width - width - 8))
        top = rect.top - box.top - 8
        absolute = true
      } else {
        left = clamp(rect.left, 8, Math.max(8, window.innerWidth - width - 8))
        bottom = Math.max(8, window.innerHeight - rect.top + 8)
      }
      patch({
        menu: {
          button,
          hasStudio,
          left,
          top,
          bottom,
          absolute,
          designOn: typeof button.classList?.contains === 'function' && button.classList.contains('on'),
          designBusy: button.disabled === true || (typeof button.classList?.contains === 'function' && button.classList.contains('pending')),
        },
      })
    }

    /** 菜单里的「设计台」一项：通过原按钮的点击把开关交还给设计台插件自己处理。 */
    function toggleDesignStudioFromMenu(button) {
      if (button === null || button === undefined || button.disabled) return
      patch({ menu: null })
      bypassStudioClick = true
      try {
        button.click()
      } finally {
        bypassStudioClick = false
      }
    }

    function ScreenResult({ state }) {
      const ref = React.useRef(null)
      const timer = React.useRef(null)
      const visible = state.screen !== null || state.screenError !== null

      React.useEffect(() => {
        if (state.screen === null) return undefined
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => patch({ screen: null }), 4200)
        return () => window.clearTimeout(timer.current)
      }, [state.screen])

      // 点卡片以外的任何地方都收起，输入框、聊天区都算
      React.useEffect(() => {
        if (!visible) return undefined
        const onDown = (event) => {
          if (ref.current !== null && ref.current.contains(event.target)) return
          if (typeof event.target?.closest === 'function' && event.target.closest('[data-color-picker]') !== null) return
          patch({ screen: null, screenError: null })
        }
        document.addEventListener('pointerdown', onDown, true)
        return () => document.removeEventListener('pointerdown', onDown, true)
      }, [visible])

      if (!visible) return null

      return h('div', { className: 'dshcp-screen-pop', ref, 'data-color-picker': 'true' },
        state.screen === null
          ? h('span', { className: 'dshcp-muted' }, state.screenError)
          : [
              h('div', { key: 'main', className: 'dshcp-screen-main' },
                h('div', { className: 'dshcp-swatch', style: { width: 26, height: 26 } },
                  h('div', { className: 'dshcp-swatch-fill', style: { background: state.screen.hex } }),
                ),
                h(CopyValue, { value: state.screen.hex, className: 'dshcp-hex' }, state.screen.hex),
                h('span', { className: 'dshcp-screen-check', title: TEXT.screenCopied },
                  h(IconClipboardCheck),
                ),
              ),
              h('div', { key: 'hint', className: 'dshcp-screen-hint' }, TEXT.screenCopied),
            ],
      )
    }

    function MenuHost({ state }) {
      const menu = state.menu ?? null
      const ref = React.useRef(null)

      React.useEffect(() => {
        if (menu === null) return undefined
        const onDown = (event) => {
          if (ref.current !== null && ref.current.contains(event.target)) return
          if (typeof event.target?.closest === 'function'
            && event.target.closest('button.ddp-ctog, [data-color-picker]') !== null) return
          patch({ menu: null })
        }
        const onKey = (event) => {
          if (event.key === 'Escape') patch({ menu: null })
        }
        const onResize = () => patch({ menu: null })
        document.addEventListener('pointerdown', onDown, true)
        document.addEventListener('keydown', onKey)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('pointerdown', onDown, true)
          document.removeEventListener('keydown', onKey)
          window.removeEventListener('resize', onResize)
        }
      }, [menu])

      React.useEffect(() => {
        if (menu !== null && menu.hasStudio && state.collapsed !== true) patch({ menu: null })
      }, [menu, state.collapsed])

      if (menu === null) return null
      const items = []
      if (menu.hasStudio) {
        items.push(h('button', {
          key: 'studio',
          type: 'button',
          className: 'dshcp-menu-item',
          role: 'menuitemcheckbox',
          'aria-checked': menu.designOn ? 'true' : 'false',
          disabled: menu.designBusy,
          onMouseDown: keepFocus,
          onClick: () => toggleDesignStudioFromMenu(menu.button),
        },
          h('span', { className: 'dshcp-menu-icon' },
            h('i', { className: 'dshcp-menu-dot', 'data-on': menu.designOn ? 'true' : 'false' }),
          ),
          h('span', null, TEXT.studio),
          h('span', { className: 'dshcp-menu-state' }, menu.designBusy ? TEXT.studioBusy : menu.designOn ? TEXT.studioOn : TEXT.studioOff),
        ))
      }
      const showPickerActions = !menu.hasStudio || state.collapsed === true
      if (showPickerActions) {
        if (menu.hasStudio) items.push(h('div', { key: 'sep', className: 'dshcp-menu-sep' }))
        items.push(h('button', {
          key: 'open',
          type: 'button',
          className: 'dshcp-menu-item',
          role: 'menuitem',
          onMouseDown: keepFocus,
          onClick: () => patch({ menu: null, open: true }),
        },
          h('span', { className: 'dshcp-menu-icon' }, h(IconPipette, { size: 14 })),
          h('span', null, TEXT.menuOpenPicker),
        ))
        items.push(h('button', {
          key: 'screen',
          type: 'button',
          className: 'dshcp-menu-item',
          role: 'menuitem',
          onMouseDown: keepFocus,
          onClick: () => {
            patch({ menu: null })
            void pickFromScreen()
          },
        },
          h('span', { className: 'dshcp-menu-icon' }, h(IconCrosshair)),
          h('span', null, TEXT.screenHint),
        ))
      }
      const wrapperStyle = menu.absolute === true
        ? { left: `${menu.left}px`, top: `${menu.top}px` }
        : { left: `${menu.left}px`, bottom: `${menu.bottom}px` }
      return h('div', {
        className: 'dshcp-menu-wrap',
        'data-absolute': menu.absolute === true ? 'true' : 'false',
        ref,
        'data-color-picker': 'true',
        style: wrapperStyle,
      }, h('div', { className: 'dshcp-menu', role: 'menu' }, items))
    }

    function OverlayHost() {
      const state = useStore()
      return h(React.Fragment, null,
        h(MenuHost, { state }),
        h(ScreenResult, { state }),
      )
    }

    /** 只在没有设计台插件的环境里兜底：一个按钮，点开同一份上拉菜单。 */
    function useHasDesignStudioButton() {
      const [present, setPresent] = React.useState(true)
      React.useEffect(() => {
        const check = () => setPresent(document.querySelector(STUDIO_BUTTON_SELECTOR) !== null)
        check()
        const timer = window.setInterval(check, 1000)
        return () => window.clearInterval(timer)
      }, [])
      return present
    }

    /**
     * 输入框工具栏里的两颗取色按钮。
     * 空间够时直接显示；放不下时（needed > available）缩进设计台的菜单。
     */
    function ToolbarTools() {
      const state = useStore()
      const hasStudio = useHasDesignStudioButton()
      const collapsed = state.collapsed === true
      const hostRef = React.useRef(null)

      React.useEffect(() => {
        const host = hostRef.current
        if (host === null) return undefined
        // 插槽条目外面还有一层 display:contents 的 Anchors，向上找到真正参与
        // flex 布局的 .tools 容器。
        let tools = host.parentElement
        while (tools !== null && tools !== document.body && getComputedStyle(tools).display === 'contents') {
          tools = tools.parentElement
        }
        if (tools === null) return undefined
        let row = tools.parentElement
        while (row !== null && row !== document.body && !(getComputedStyle(row).containerType || '').includes('inline-size')) {
          row = row.parentElement
        }
        if (row === null) row = tools.parentElement
        if (row === null) return undefined

        const collectLayoutItems = (container) => {
          const items = []
          for (const child of Array.from(container.children)) {
            const style = getComputedStyle(child)
            if (style.display === 'none') continue
            if (style.display === 'contents') items.push(...collectLayoutItems(child))
            else items.push(child)
          }
          return items
        }

        const measure = () => {
          if (!row.isConnected) return
          const hostRect = host.getBoundingClientRect()
          const rowRectCheck = row.getBoundingClientRect()
          if (rowRectCheck.width <= 0) return
          // 折叠时 host 用绝对定位 + visibility:hidden 留在 DOM 里，宽度仍可动态测量。
          const hostWidth = hostRect.width
          if (hostWidth <= 0) return
          const rowStyle = getComputedStyle(row)
          const rowRect = row.getBoundingClientRect()
          const available = rowRect.width
            - (parseFloat(rowStyle.paddingLeft) || 0)
            - (parseFloat(rowStyle.paddingRight) || 0)
          const rowGap = parseFloat(rowStyle.columnGap || rowStyle.gap) || 0
          const rowItems = collectLayoutItems(row)
          const others = rowItems.filter((child) => child !== tools)
          const othersWidth = others.reduce((sum, child) => sum + child.getBoundingClientRect().width, 0)
          const toolsStyle = getComputedStyle(tools)
          const toolsGap = parseFloat(toolsStyle.columnGap || toolsStyle.gap) || 0
          // 假设 host 可见，按工具行实际参与布局的子项累加，计算展开后的自然宽度。
          const layoutItems = collectLayoutItems(tools)
            .filter((child) => child !== host && child.getAttribute?.('data-dshcp-fallback') !== 'true')
          const layoutWidth = layoutItems.reduce((sum, child) => sum + child.getBoundingClientRect().width, 0)
          const toolsWidth = layoutWidth + hostWidth + toolsGap * layoutItems.length
          const needed = toolsWidth + othersWidth + rowGap * others.length
          // 留出迟滞区间，避免正好卡在临界宽度时来回展开/收起。
          const next = store.collapsed ? needed > available - 8 : needed > available + 1
          if (next !== store.collapsed) patch({ collapsed: next })
        }
        let timer = null
        const schedule = () => {
          if (timer !== null) window.clearTimeout(timer)
          // 等布局稳定一帧再测：侧栏动画、模型控件压缩等会让宽度短暂抖动。
          timer = window.setTimeout(() => {
            timer = null
            measure()
          }, 90)
        }
        const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
        if (resize !== null) {
          resize.observe(row)
          for (const child of Array.from(row.children)) resize.observe(child)
        }
        const mutation = new MutationObserver(schedule)
        mutation.observe(row, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] })
        window.addEventListener('resize', schedule)
        schedule()
        return () => {
          if (resize !== null) resize.disconnect()
          mutation.disconnect()
          window.removeEventListener('resize', schedule)
          if (timer !== null) window.clearTimeout(timer)
        }
      }, [])

      React.useEffect(() => {
        document.documentElement.setAttribute('data-dshcp-collapsed', collapsed ? 'true' : 'false')
        return () => { document.documentElement.removeAttribute('data-dshcp-collapsed') }
      }, [collapsed])

      const iconsHidden = collapsed && hasStudio
      const fallbackMenu = collapsed && !hasStudio
      const iconButton = (key, icon, tip, pressed, action) => h('button', {
        key,
        type: 'button',
        className: 'dshcp-trigger',
        'data-color-picker': 'true',
        'data-tip': tip,
        'data-open': pressed === true ? 'true' : 'false',
        title: tip,
        'aria-label': tip,
        'aria-pressed': pressed === undefined ? undefined : pressed,
        onMouseDown: keepFocus,
        onClick: action,
      }, icon)

      return h(React.Fragment, null,
        h('span', {
          ref: hostRef,
          className: 'dshcp-tools',
          'aria-hidden': iconsHidden ? 'true' : undefined,
          style: iconsHidden
            ? { position: 'absolute', left: '0', top: '0', visibility: 'hidden', pointerEvents: 'none' }
            : undefined,
        },
          iconButton('panel', h(IconPipette), TEXT.open, state.open, () => patch({ open: !store.open, menu: null })),
          iconButton('screen', h(IconCrosshair), TEXT.screenHint, undefined, () => {
            patch({ menu: null })
            void pickFromScreen()
          }),
        ),
        fallbackMenu ? h('button', {
          type: 'button',
          className: 'dshcp-trigger',
          'data-dshcp-fallback': 'true',
          'data-color-picker': 'true',
          'data-tip': TEXT.menuTitle,
          'data-open': state.menu !== null ? 'true' : 'false',
          title: TEXT.menuTitle,
          'aria-label': TEXT.menuTitle,
          'aria-haspopup': 'menu',
          'aria-expanded': state.menu !== null ? 'true' : 'false',
          onMouseDown: keepFocus,
          onClick: (event) => {
            const button = event.currentTarget
            if (store.menu !== null && store.menu.button === button) patch({ menu: null })
            else openMenuFor(button, false)
          },
        }, h(IconPipette)) : null,
      )
    }

    /* ---------------------------------------------------------------- panel */

    /** 右侧栏里的放大镜：固定一格，跟着当前取样点重绘。 */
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
        context.fillStyle = 'rgba(127,127,127,0.22)'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(
          image.source,
          point.x - half, point.y - half, span, span,
          0, 0, canvas.width, canvas.height,
        )
        const cell = canvas.width / span
        context.strokeStyle = 'rgba(255,255,255,0.12)'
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
        context.strokeStyle = 'rgba(0,0,0,0.75)'
        context.lineWidth = 2
        context.strokeRect(half * cell + 0.5, half * cell + 0.5, cell - 1, cell - 1)
        context.strokeStyle = '#fff'
        context.lineWidth = 1
        context.strokeRect(half * cell + 1, half * cell + 1, cell - 2, cell - 2)
      }, [image, point])
      return h('canvas', { ref, className: 'dshcp-mag', width: 120, height: 120 })
    }

    function Stage({ state, onPickFile, onClear }) {
      const image = state.image
      const [ghost, setGhost] = React.useState(null)
      const imageRef = React.useRef(null)
      const dragRef = React.useRef(null)
      const handlers = React.useRef({ move: null, up: null })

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
        const drag = dragRef.current
        if (drag !== null) {
          const start = drag.start
          if (Math.abs(point.x - start.x) > 1 || Math.abs(point.y - start.y) > 1) drag.moved = true
          if (drag.moved) {
            setGhost({
              left: Math.min(start.x, point.x), top: Math.min(start.y, point.y),
              width: Math.abs(point.x - start.x) + 1, height: Math.abs(point.y - start.y) + 1,
            })
          }
          return
        }
        patch({ hover: { x: point.x, y: point.y, color: pixelAt(image, point.x, point.y) } })
      }

      const onDown = (event) => {
        if (image === null) return
        const point = toPixel(event)
        if (point === null) return
        event.preventDefault()
        dragRef.current = { start: point, moved: false }
        setGhost(null)
      }

      const onUp = (event) => {
        if (image === null) return
        const point = toPixel(event)
        if (point === null) return
        const drag = dragRef.current
        dragRef.current = null
        setGhost(null)
        if (drag === null) return

        if (drag.moved) {
          const rect = {
            x: Math.min(drag.start.x, point.x),
            y: Math.min(drag.start.y, point.y),
            width: Math.abs(point.x - drag.start.x) + 1,
            height: Math.abs(point.y - drag.start.y) + 1,
          }
          if (rect.width < 2 || rect.height < 2) {
            patch({ message: TEXT.regionTooSmall })
            return
          }
          const stats = regionStats(image, rect)
          if (stats === null) {
            patch({ message: TEXT.regionTooSmall })
            return
          }
          const lockedRegion = { kind: 'region', ...rect, color: stats.mean, stats }
          patch({
            locked: lockedRegion,
            hover: null,
            palette: computePalette(image, lockedRegion),
            paletteScope: `${TEXT.paletteScopeRegion} ${rect.width}×${rect.height}`,
            message: null,
          })
          return
        }

        const lockedPoint = { kind: 'point', x: point.x, y: point.y, color: pixelAt(image, point.x, point.y) }
        patch({
          locked: lockedPoint,
          hover: null,
          palette: computePalette(image, lockedPoint),
          paletteScope: TEXT.paletteScopePoint,
          message: null,
        })
      }

      const onLeave = () => {
        if (dragRef.current !== null) return
        // 离开图片就撤掉实时预览，于是又显示回锁定那个点的值。
        patch({ hover: null })
      }

      React.useEffect(() => {
        const onWindowMove = (event) => {
          if (dragRef.current !== null) handlers.current.move?.(event)
        }
        const onWindowUp = (event) => {
          if (dragRef.current !== null) handlers.current.up?.(event)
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

      const lockedRect = state.locked !== null && state.locked.kind === 'region' ? state.locked : null
      const lockedPoint = state.locked !== null && state.locked.kind === 'point' ? state.locked : null
      const shownRect = ghost !== null ? { ...ghost, locked: false } : lockedRect === null ? null : { ...lockedRect, locked: true }

      return h('div', {
        className: 'dshcp-stage',
        onPointerDown: (event) => {
          if (event.target !== event.currentTarget) return
          if (state.locked === null) return
          patch({
            locked: null,
            hover: null,
            palette: image === null ? [] : computePalette(image, null),
            paletteScope: TEXT.paletteScopeAll,
            message: null,
          })
        },
      },
        image === null
          ? h('div', {
              className: 'dshcp-empty',
              role: 'button',
              title: TEXT.clickPick,
              onMouseDown: keepFocus,
              onClick: () => onPickFile?.(),
            },
              h(IconPipette, { size: 22 }),
              h('b', null, TEXT.emptyTitle),
              h('span', null, state.dragging ? TEXT.dropHint : TEXT.emptyBody),
            )
          : [
              h('div', { key: 'frame', className: 'dshcp-frame' },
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
                shownRect === null ? null : h('div', {
                  key: 'ghost',
                  className: 'dshcp-ghost',
                  'data-locked': shownRect.locked ? 'true' : 'false',
                  style: {
                    left: `${(shownRect.left / image.width) * 100}%`,
                    top: `${(shownRect.top / image.height) * 100}%`,
                    width: `${(shownRect.width / image.width) * 100}%`,
                    height: `${(shownRect.height / image.height) * 100}%`,
                  },
                }),
                lockedPoint === null ? null : h('div', {
                  key: 'pin',
                  className: 'dshcp-pin',
                  style: {
                    left: `${((lockedPoint.x + 0.5) / image.width) * 100}%`,
                    top: `${((lockedPoint.y + 0.5) / image.height) * 100}%`,
                  },
                }),
              ),
              h('div', { key: 'tools', className: 'dshcp-stage-tools' },
                h('button', {
                  type: 'button',
                  className: 'dshcp-stage-tool',
                  title: TEXT.changeImage,
                  'aria-label': TEXT.changeImage,
                  onMouseDown: keepFocus,
                  onClick: () => onPickFile?.(),
                }, h(IconImage)),
                h('button', {
                  type: 'button',
                  className: 'dshcp-stage-tool',
                  title: TEXT.reset,
                  'aria-label': TEXT.reset,
                  onMouseDown: keepFocus,
                  onClick: () => onClear?.(),
                }, h(IconTrash)),
              ),
            ],
      )
    }

    function Side({ state }) {
      const locked = state.locked
      const hovered = state.hover
      const shown = hovered !== null ? hovered : locked
      const color = shown === null ? null : shown.color
      const values = color === null
        ? null
        : {
            hex: toHex(color.r, color.g, color.b),
            rgb: toRgb(color.r, color.g, color.b, color.a),
            hsl: hslText(color.r, color.g, color.b),
          }

      // 只有「当前看到的就是这个区域」时，才报它的尺寸和色差。
      const isRegion = hovered === null && locked !== null && locked.kind === 'region'
      const position = shown === null ? null : { x: shown.x, y: shown.y }
      const magnifyAt = isRegion
        ? { x: locked.x + Math.floor(locked.width / 2), y: locked.y + Math.floor(locked.height / 2) }
        : position
      // 只有锁定状态变化时才重播动画；鼠标滑过时数值照常实时更新，不会闪。
      const lockKey = locked === null
        ? 'none'
        : locked.kind === 'region'
          ? `r-${locked.x}-${locked.y}-${locked.width}-${locked.height}`
          : `p-${locked.x}-${locked.y}`
      const onLockedPoint = locked !== null
        && (hovered === null || (locked.kind === 'point' && hovered.x === locked.x && hovered.y === locked.y))
      const tag = onLockedPoint
        ? h('span', { className: 'dshcp-tag', 'data-kind': 'locked' }, TEXT.lockedTag)
        : hovered !== null
          ? h('span', { className: 'dshcp-tag', 'data-kind': 'preview' }, TEXT.previewTag)
          : null

      return h('div', { className: 'dshcp-side' },
        h(CopyValue, {
          value: locked === null || values === null ? '' : values.hex,
          className: 'dshcp-swatch-row',
        },
          h('div', { className: 'dshcp-swatch' },
            h('div', {
              className: 'dshcp-swatch-fill',
              style: { background: values === null ? 'transparent' : values.hex },
            }),
          ),
          h('div', { style: { minWidth: 0 } },
            h('div', { className: 'dshcp-hex' },
              values === null ? h('small', null, TEXT.noPickYet) : values.hex,
            ),
            h('div', { className: 'dshcp-muted', style: { display: 'flex', alignItems: 'center', gap: 6 } },
              tag,
              values === null ? null : h('span', null, isRegion ? TEXT.average : TEXT.position),
            ),
          ),
        ),
        h('div', { className: 'dshcp-values' },
          h(CopyValue, {
            value: locked === null || values === null ? '' : values.rgb,
            className: 'dshcp-vrow',
          },
            h('span', { className: 'dshcp-label' }, 'RGB'),
            h('span', { className: values === null ? 'dshcp-value dshcp-blank' : 'dshcp-value' }, values === null ? '—' : values.rgb),
          ),
          h(CopyValue, {
            value: locked === null || values === null ? '' : values.hsl,
            className: 'dshcp-vrow',
          },
            h('span', { className: 'dshcp-label' }, 'HSL'),
            h('span', { className: values === null ? 'dshcp-value dshcp-blank' : 'dshcp-value' }, values === null ? '—' : values.hsl),
          ),
          h('div', { className: 'dshcp-vrow', 'data-plain': 'true' },
            h('span', { className: 'dshcp-label' }, TEXT.position),
            h('span', { className: position === null ? 'dshcp-value dshcp-blank' : 'dshcp-value' }, position === null ? '—' : `${position.x}, ${position.y}`),
          ),
          h('div', { className: 'dshcp-vrow', 'data-plain': 'true' },
            h('span', { className: 'dshcp-label' }, TEXT.region),
            h('span', { className: isRegion ? 'dshcp-value' : 'dshcp-value dshcp-blank' }, isRegion ? `${locked.width}×${locked.height} · Δ${locked.stats.spread}` : '—'),
          ),
        ),
        h(Magnifier, { image: state.image, point: magnifyAt }),
        h('div', { className: 'dshcp-palette' },
                state.palette.map((entry, index) => h('button', {
                  key: `${state.paletteScope}-${entry.hex}-${index}`,
                  type: 'button',
                  className: 'dshcp-chip',
                  style: { '--i': index },
                  title: `${entry.hex} · ${toRgb(entry.r, entry.g, entry.b)} · ${(entry.share * 100).toFixed(1)}%`,
                  onMouseDown: keepFocus,
                  onClick: () => { void copyText(entry.hex) },
                },
                  h('i', { style: { background: entry.hex } }),
                  entry.hex,
                )),
        ),
      )
    }

    function Panel() {
      const state = useStore()
      const inputRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const [mounted, setMounted] = React.useState(state.open)
      const [agentEnabled, setAgentEnabled] = React.useState(true)
      const [agentBusy, setAgentBusy] = React.useState(false)
      const [agentError, setAgentError] = React.useState(null)

      React.useEffect(() => {
        if (!state.open) return undefined
        let alive = true
        fetch('/api/color-picker/state', { cache: 'no-store' })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('bad status'))))
          .then((body) => {
            if (!alive) return
            if (body !== null && body.ok === true && typeof body.agentEnabled === 'boolean') {
              setAgentEnabled(body.agentEnabled)
              setAgentError(null)
            } else {
              setAgentError(TEXT.agentUnavailable)
            }
          })
          .catch(() => {
            if (alive) setAgentError(TEXT.agentUnavailable)
          })
        return () => { alive = false }
      }, [state.open])

      const toggleAgent = async () => {
        if (agentBusy) return
        setAgentBusy(true)
        try {
          const response = await fetch('/api/color-picker/state', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ agentEnabled: !agentEnabled }),
          })
          const body = await response.json().catch(() => null)
          if (!response.ok || body === null || body.ok !== true || typeof body.agentEnabled !== 'boolean') {
            throw new Error('bad response')
          }
          setAgentEnabled(body.agentEnabled)
          setAgentError(null)
        } catch {
          setAgentError(TEXT.agentUnavailable)
        } finally {
          setAgentBusy(false)
        }
      }

      React.useEffect(() => {
        if (state.open) {
          setMounted(true)
          return undefined
        }
        const timer = window.setTimeout(() => setMounted(false), 170)
        return () => window.clearTimeout(timer)
      }, [state.open])

      React.useEffect(() => {
        if (!state.open) return undefined

        const isFileDrag = (event) => {
          const types = event.dataTransfer?.types
          if (!types) return false
          for (const type of types) if (type === 'Files') return true
          return false
        }

        const insidePanel = (event) => {
          const element = panelRef.current
          if (element === null) return false
          const rect = element.getBoundingClientRect()
          return event.clientX >= rect.left && event.clientX <= rect.right
            && event.clientY >= rect.top && event.clientY <= rect.bottom
        }

        // 只有当指针在面板上时，文件拖拽才归取色器；落在别处照旧交给
        // 聊天框，两边都不会坏。
        const onDragOver = (event) => {
          if (!isFileDrag(event)) return
          if (!insidePanel(event)) {
            if (store.dragging) patch({ dragging: false })
            return
          }
          event.preventDefault()
          event.stopPropagation()
          if (!store.dragging) patch({ dragging: true })
        }
        const onDragEnter = (event) => {
          if (!isFileDrag(event)) return
          if (!insidePanel(event)) return
          event.preventDefault()
          event.stopPropagation()
          if (!store.dragging) patch({ dragging: true })
        }
        const onDragLeave = (event) => {
          if (!isFileDrag(event)) return
          if (event.relatedTarget === null) patch({ dragging: false })
        }
        const onDrop = (event) => {
          if (!isFileDrag(event)) return
          if (!insidePanel(event)) {
            if (store.dragging) patch({ dragging: false })
            return
          }
          event.preventDefault()
          event.stopPropagation()
          patch({ dragging: false })
          const file = event.dataTransfer?.files?.[0]
          if (file && /^image\//.test(file.type)) {
            readImageFile(file, setImage, (error) => patch({ error: error.message }))
          }
        }
        // 面板开着时，粘贴的图片进面板；纯文本完全不拦，聊天框照常可用。
        const onPaste = (event) => {
          const items = event.clipboardData?.items
          if (!items) return
          for (const item of items) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
              const file = item.getAsFile()
              if (file !== null) {
                event.preventDefault()
                event.stopPropagation()
                readImageFile(file, setImage, (error) => patch({ error: error.message }))
              }
              return
            }
          }
        }
        const onKey = (event) => {
          if (event.key === 'Escape') patch({ open: false })
        }
        // 点面板、输入框、或者插件自己的按钮之外的任何地方，就把面板收起来
        const onOutside = (event) => {
          const panel = panelRef.current
          if (panel !== null && panel.contains(event.target)) return
          const target = event.target
          if (typeof target?.closest === 'function'
            && target.closest('[data-color-picker]') !== null) return
          patch({ open: false })
        }

        window.addEventListener('dragover', onDragOver, true)
        window.addEventListener('dragenter', onDragEnter, true)
        window.addEventListener('dragleave', onDragLeave, true)
        window.addEventListener('drop', onDrop, true)
        window.addEventListener('paste', onPaste, true)
        document.addEventListener('keydown', onKey)
        document.addEventListener('pointerdown', onOutside, true)
        return () => {
          window.removeEventListener('dragover', onDragOver, true)
          window.removeEventListener('dragenter', onDragEnter, true)
          window.removeEventListener('dragleave', onDragLeave, true)
          window.removeEventListener('drop', onDrop, true)
          window.removeEventListener('paste', onPaste, true)
          document.removeEventListener('keydown', onKey)
          document.removeEventListener('pointerdown', onOutside, true)
          patch({ dragging: false })
        }
      }, [state.open])

      if (!mounted) return null

      return h('div', { className: 'dshcp-float' },
        h('div', {
          className: 'dshcp-panel',
          ref: panelRef,
          'data-open': state.open ? 'true' : 'false',
          'data-dragging': state.dragging ? 'true' : 'false',
        },
        h('div', { className: 'dshcp-head' },
          h(IconPipette, { size: 15 }),
          h('span', { className: 'dshcp-head-title' }, TEXT.title),
          h('span', { className: 'dshcp-head-hint' }, state.dragging ? TEXT.dragHint : state.image === null ? TEXT.hint : TEXT.hintActive),
          h('button', {
            type: 'button', className: 'dshcp-agent', role: 'switch',
            'aria-checked': agentEnabled ? 'true' : 'false',
            'aria-label': TEXT.agentLabel,
            'data-on': agentEnabled ? 'true' : 'false',
            disabled: agentBusy,
            title: agentError !== null ? agentError : agentEnabled ? TEXT.agentOn : TEXT.agentOff,
            onMouseDown: keepFocus,
            onClick: () => { void toggleAgent() },
          },
            h('span', null, TEXT.agentLabel),
            h('span', { className: 'dshcp-switch-track' },
              h('span', { className: 'dshcp-switch-knob' }),
            ),
          ),
          h('button', {
            type: 'button', className: 'dshcp-icon-btn', 'aria-label': TEXT.close, title: TEXT.close,
            onMouseDown: keepFocus,
            onClick: () => patch({ open: false }),
          }, h(IconClose)),
        ),
        state.dragging ? h('div', { className: 'dshcp-dropmask' }, TEXT.dropHint) : null,
        h('div', { className: 'dshcp-body' },
          h(Stage, { state, onPickFile: () => inputRef.current?.click(), onClear: () => setImage(null) }),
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
              if (file) readImageFile(file, setImage, (error) => patch({ error: error.message }))
              event.target.value = ''
            },
          }),
        ),
        ),
      )
    }

    /* -------------------------------------------------------------- register */

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          // 热更新时把上一版注入的样式表清掉，否则旧规则可能盖住新的
          const stale = document.querySelectorAll?.('style[data-dsh-plugin="dsh-color-picker"]') ?? []
          for (const element of stale) element.remove()
          const element = document.createElement('style')
          element.setAttribute('data-dsh-plugin', 'dsh-color-picker')
          element.textContent = CSS
          document.head.appendChild(element)
          return () => element.remove()
        }, 'color-picker styles')

        ctx.effect(() => {
          const onClick = (event) => {
            if (bypassStudioClick) return
            const target = event.target?.closest?.('button.ddp-ctog') ?? null
            if (target === null || event.button !== 0) return
            // 空间够时设计台按钮保持原行为：一次点击直接切换设计台开关。
            if (!store.collapsed) return
            event.preventDefault()
            event.stopPropagation()
            event.stopImmediatePropagation()
            if (store.menu !== null && store.menu.button === target) patch({ menu: null })
            else openMenuFor(target, true)
          }
          document.addEventListener('click', onClick, true)
          return () => document.removeEventListener('click', onClick, true)
        }, 'color-picker: design studio menu')
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'color-picker-tools',
          order: 40,
          label: TEXT.open,
        }, ToolbarTools))
        ctx.slots.inject('conversation.input.overlay', () => {
          const disposePanel = ctx.slots.register({
            name: 'conversation.input.overlay',
            id: 'color-picker-panel',
            order: 20,
            label: TEXT.title,
          }, Panel)
          const disposeHost = ctx.slots.register({
            name: 'conversation.input.overlay',
            id: 'color-picker-overlay-host',
            order: 21,
            label: TEXT.title,
          }, OverlayHost)
          return () => {
            disposePanel()
            disposeHost()
          }
        })
      },
    }
  },
})
