# DSH 取色器 / Color picker

从截图里读**真实像素颜色**的 DeepSeek Harness 插件。给模型一双不会看走眼的眼睛：不是「这大概是浅蓝」，而是 `#C1EBFF`。

> 这个项目以中文为主：文档、代码注释、提交信息都是中文。英文只出现在两处——给模型读的工具描述与报错，以及给机器读的标识符。

![取色面板：图片、HEX/RGB/HSL、放大镜、区域与主色工具](docs/preview.png)

> A DeepSeek Harness plugin that reads real pixel colors out of screenshots — for both the model (`pick_color` tool) and you (an eyedropper popup above the composer, opened from the design studio button's menu when that plugin is installed). Works on macOS, Windows, and Linux; supports DeepSeek Harness `^0.2.3-alpha.2 || ^0.3.0-rc.2`.

## 为什么

模型看截图给色是**估**的：浅蓝答成 `#B8E0F0`、深底上的字差出二十个色阶都很正常。做 UI 还原、对设计稿、核品牌色时，这点偏差就是"不像"的来源。

这个插件把「看」换成「读」。

## 两个入口

| | 入口 | 谁用 |
| --- | --- | --- |
| 面板 | 输入框工具栏两颗吸管按钮；空间不够时自动收进「设计台」按钮的上拉菜单 | 你：拖入 / 粘贴剪贴板截图，鼠标取色，区域平均，主色板，一键复制；菜单里打开取色面板或吸取屏幕颜色 |
| 工具 | `pick_color` | 模型：按坐标或区域读取精确 HEX / RGB / HSL，读不到就取当前对话最新的截图 |

## 安装

插件以本地 bundle 目录的形式安装：

1. **Plugins** → **Add plugin** → 选择本目录（含 `package.json` 与 `cordis.patch.yml`）；
2. 启用 `取色器`；
3. 新开一个对话，输入框工具栏出现两颗取色按钮；空间够时「设计台」按钮保持原样，一次点击直接切换设计台。横向空间放不下时两颗取色按钮自动收进「设计台」按钮的上拉菜单，按钮右侧出现箭头，菜单里包含设计台开关和两个取色入口。没有装设计台插件时，收起状态下显示一个兜底的「取色器菜单」按钮。

也可以直接从 GitHub 安装：`dsh plugin add <仓库地址>`。支持 macOS、Windows、Linux，DeepSeek Harness 兼容范围为 `^0.2.3-alpha.2 || ^0.3.0-rc.2`（写在 `package.json` 的 `engines.dsh` 里）。

也可以用 `plugin_manager` 的 `install_bundle`，`target` 指向本目录。

## 面板用法

- **拖入 / 粘贴剪贴板 / 选择图片** —— 图片只在本机读取，不上传。面板只监听 Esc 收起，聊天框的 ⌘V / Ctrl+V 照常可用。
- **上拉菜单**：空间够时两颗取色按钮直接显示在工具栏，「设计台」按钮没有箭头，点击直接切换设计台开关；空间不够时两颗按钮收进菜单，「设计台」按钮右侧出现箭头，点开后可以切换设计台，或选择「打开取色器面板」「吸取屏幕上的颜色」。
- **像素模式**：移动读色，放大镜放大 15×15 像素并标出命中格；点击锁定。
- **区域模式**：拖一个矩形，松开得到平均色、中位色和色差 `spread`。
- **主色**：锁定点得到该像素的颜色，锁定区域得到该区域的主色；没有锁定时是整张图的主色。每次锁定、解锁都会自动刷新。
- **悬浮窗**：面板挂在 `conversation.input.overlay` 槽位上，贴着输入框卡片顶部上方弹出（弹窗形式），打开时不会挤压对话和排版。
- **Agent 开关**：标题栏右侧的「Agent 可调用」开关控制模型能否调用 `pick_color`。关闭后工具和对应的提示词都会撤下，设置保存在 `$DSH_HOME/plugin-data/dsh-color-picker/state.json`（默认 `~/.dsh`，Windows 为 `%USERPROFILE%\.dsh`）。
- 复制 HEX / RGB / HSL，或「复制给模型」生成一句带坐标的描述。
- 有图时右上角浮着「换图」和「清空」，底部不再占一行按钮。

## 工具用法

```jsonc
// 精确取一个点
{ "image": "/tmp/shot.png", "points": [{ "x": 120, "y": 64 }] }

// 区域平均（拿不准像素位置时用相对坐标）
{ "image": "/tmp/shot.png", "mode": "region", "coords": "relative",
  "region": { "x": 0.12, "y": 0.05, "width": 0.2, "height": 0.04 } }

// 整图主色
{ "mode": "palette", "count": 8 }        // 省略 image 时读最近上传的截图

// 8×8 网格色图，先定位再精确取点
{ "image": "/tmp/shot.png", "mode": "grid", "columns": 8, "rows": 8 }
```

返回示例：

```
Image 1206×892 PNG (latest uploaded image, 12s ago)
/Users/…/.dsh/attachments/v1/objects/4d/4d9f…
Point (120, 64): #C1EBFF · rgb(193, 235, 255) · hsl(199.4, 100%, 87.8%)
Region 200×48 at (80, 40): mean #C1EBFF · median #C1EBFF · spread 0/255 · 9600 px
Dominant colors:
  1. #C1EBFF  62.4%  rgb(193, 235, 255)
  2. #FFFFFF  31.8%  rgb(255, 255, 255)
```

## 实现

- **`lib/png.js`** —— 零依赖 PNG 解码器：调色板、灰度、RGB、Alpha、16 位、Adam7 隔行都支持，`node:zlib` 解压后按 PNG 规范反滤波。
- **`lib/image.js`** —— 统一解码入口。PNG 走内置解码器；JPEG / WebP / GIF 使用宿主自带的 `sharp`（自动探测 macOS、Windows、Linux 桌面版的 `app.asar` 与 `app` 目录，也会从 `node_modules` 解析），macOS 另有 `sips` 兜底。
- **`lib/color.js`** —— 色彩换算与统计。区域均值忽略全透明像素，主色用 5-bit 分桶投票后取桶内均值。
- **`index.js`** —— 注册 `pick_color`；相对路径按会话工作目录解析；不带路径时按修改时间找附件仓库里最新的图片；提供 `/api/color-picker/state` 给面板同步 Agent 开关。
- **`lib/state.js`** —— 持久化 `agentEnabled`，默认开启。
- **`client.js`** —— 面板与集成的上拉菜单。面板注册在 `conversation.input.overlay` 悬浮层；工具栏按钮根据实际测量出的组件宽度动态显隐，放不下时收进挂在「设计台」按钮上的上拉菜单（菜单贴合按钮正上方）；Canvas 读像素，`image-rendering: pixelated` 放大镜，主题只用 `--dsw-alias-*` token。

解码正确性用宿主的 `sharp` 做过逐字节对照：PNG / JPEG / WebP 三张真实截图，RGBA 字节差异为 0。

## 限制

- 16 位 PNG 降到 8 位读取。
- 半透明像素不参与区域平均（避免透明背景把颜色拉黑）。
- 面板不列历史截图，只处理当前拖入 / 粘贴的图。
- JPEG / WebP / GIF 依赖宿主自带的 `sharp`（桌面版三端都带）；macOS 上还可用系统 `sips` 兜底。
- macOS 已在本机验证；Windows、Linux 使用同一套路径探测与平台无关的 API，未在这两个系统做实机验证。

## 开发

```bash
npm run check      # 在模拟宿主里执行 client 并逐个渲染组件
node --check index.js
```

没有构建步骤：`client.js` 直接以 `window.__ModuleLoader__` 工厂形式加载，React 由宿主提供。

## License

本项目采用 [Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International (CC BY-NC-ND 4.0)](https://creativecommons.org/licenses/by-nc-nd/4.0/) 许可：

- **署名（BY）**：使用或分享时须保留作者署名及来源链接。
- **非商业性使用（NC）**：不得将本项目用于商业盈利目的。
- **禁止演绎（ND）**：不得修改、改编本项目后再进行分享或发布。

完整条款见仓库内 [LICENSE](LICENSE) 或 [官方许可文本](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode)。
